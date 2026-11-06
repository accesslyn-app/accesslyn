-- Run as postgres after migration 009. Everything in this fixture rolls back.
BEGIN;
INSERT INTO auth.users(id,email) VALUES
 ('d1100000-0000-4000-8000-000000000001','day11-member@example.invalid'),
 ('d1100000-0000-4000-8000-000000000002','day11-admin@example.invalid');
UPDATE public.profiles SET role='admin' WHERE id='d1100000-0000-4000-8000-000000000002';
INSERT INTO public.facilities(id,name,category,latitude,longitude,status) VALUES
 ('d1100000-0000-4000-8000-000000000003','Day 11 fixture','clinic',1,1,'verified');
INSERT INTO public.accessibility_features(facility_id,feature_type,is_available,details)
VALUES ('d1100000-0000-4000-8000-000000000003','wheelchair_ramp',false,'{"width_cm":90}');
INSERT INTO public.accessibility_reports(id,facility_id,user_id,feature_type,description,is_available,measurements,status)
SELECT id,'d1100000-0000-4000-8000-000000000003','d1100000-0000-4000-8000-000000000001',
 'wheelchair_ramp','Synthetic fixture',true,'{"width_cm":120,"slope_percent":8,"height_cm":90}',status
FROM (VALUES
 ('d1100000-0000-4000-8000-000000000004'::uuid,'verified'),
 ('d1100000-0000-4000-8000-000000000005'::uuid,'verified'),
 ('d1100000-0000-4000-8000-000000000006'::uuid,'verified'),
 ('d1100000-0000-4000-8000-000000000007'::uuid,'pending'),
 ('d1100000-0000-4000-8000-000000000008'::uuid,'rejected')
) AS fixtures(id,status);

CREATE FUNCTION pg_temp.day11_fail_audit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.entity_id='d1100000-0000-4000-8000-000000000006' THEN
  RAISE EXCEPTION 'Synthetic audit failure' USING ERRCODE='P0011';
 END IF;
 RETURN NEW;
END
$$;
CREATE TRIGGER day11_fail_audit BEFORE INSERT ON public.audit_logs
FOR EACH ROW EXECUTE FUNCTION pg_temp.day11_fail_audit();

SELECT set_config('request.jwt.claim.sub','d1100000-0000-4000-8000-000000000001',true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 BEGIN
  PERFORM public.publication_candidates();
  RAISE EXCEPTION 'Ordinary user obtained publication queue';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 BEGIN
  PERFORM public.accessibility_publication('d1100000-0000-4000-8000-000000000004');
  RAISE EXCEPTION 'Ordinary user obtained publication preview';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;
RESET ROLE;

SELECT set_config('request.jwt.claim.sub','d1100000-0000-4000-8000-000000000002',true);
SET LOCAL ROLE authenticated;
DO $$
DECLARE
 source_id uuid := 'd1100000-0000-4000-8000-000000000004';
 dismiss_id uuid := 'd1100000-0000-4000-8000-000000000005';
 fail_id uuid := 'd1100000-0000-4000-8000-000000000006';
 preview jsonb;
 stale_version text;
 current_feature public.accessibility_features%ROWTYPE;
BEGIN
 IF NOT (public.publication_candidates(100,0)->'data' @> jsonb_build_array(jsonb_build_object('report_id',source_id))) THEN
  RAISE EXCEPTION 'Eligible candidate missing';
 END IF;
 BEGIN
  UPDATE public.accessibility_features SET is_available=true
   WHERE facility_id='d1100000-0000-4000-8000-000000000003';
  RAISE EXCEPTION 'Direct feature update bypassed publication';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 FOR i IN 7..8 LOOP
  BEGIN
   PERFORM public.accessibility_publication(('d1100000-0000-4000-8000-00000000000' || i)::uuid);
   RAISE EXCEPTION 'Ineligible moderation status accepted';
  EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL;
  END;
 END LOOP;

 preview := public.accessibility_publication(source_id);
 IF preview->'current'->'measurements' <> '{"width_cm":90}' OR
    preview->'proposed'->'measurements' <> '{"slope_percent":8,"width_cm":120}' THEN
  RAISE EXCEPTION 'Preview values or allowlist incorrect: %',preview;
 END IF;
 stale_version := public.accessibility_publication(fail_id)->>'version';
 BEGIN
  PERFORM public.accessibility_publication(source_id,'publish',preview->>'version','Invalid field',false,ARRAY['height_cm']);
  RAISE EXCEPTION 'An unsupported measurement was accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL;
 END;
 PERFORM public.accessibility_publication(source_id,'publish',preview->>'version','Publish only slope',false,ARRAY['slope_percent']);
 SELECT * INTO current_feature FROM public.accessibility_features
 WHERE facility_id='d1100000-0000-4000-8000-000000000003';
 IF current_feature.is_available OR current_feature.details <> '{"width_cm":90,"slope_percent":8}'
 OR current_feature.published_fields <> ARRAY['slope_percent'] OR current_feature.published_at IS NULL THEN
  RAISE EXCEPTION 'Publication changed unselected fields';
 END IF;
 IF (SELECT count(*) FROM public.audit_logs WHERE entity_id=source_id AND action='feature_published'
   AND actor_id='d1100000-0000-4000-8000-000000000002'
   AND details @> '{"previous_values":{"measurements":{"width_cm":90}},"published_values":{"measurements":{"slope_percent":8}}}') <> 1 THEN
  RAISE EXCEPTION 'Publication audit is missing or duplicated';
 END IF;
 BEGIN
  PERFORM public.accessibility_publication(fail_id,'publish',stale_version,'Stale competing report',true);
  RAISE EXCEPTION 'Stale publication succeeded';
 EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL;
 END;
 BEGIN
  PERFORM public.accessibility_publication(fail_id,'publish',public.accessibility_publication(fail_id)->>'version','Fail audit',true);
  RAISE EXCEPTION 'Audit failure was not propagated';
 EXCEPTION WHEN SQLSTATE 'P0011' THEN NULL;
 END;
 IF (SELECT is_available FROM public.accessibility_features WHERE id=current_feature.id) THEN
  RAISE EXCEPTION 'Audit failure did not roll back the feature update';
 END IF;
 PERFORM public.accessibility_publication(dismiss_id,'dismiss',NULL,'Insufficient evidence');
 IF (SELECT details FROM public.accessibility_features WHERE id=current_feature.id) <> current_feature.details
 OR (SELECT is_available FROM public.accessibility_features WHERE id=current_feature.id) IS DISTINCT FROM current_feature.is_available THEN
  RAISE EXCEPTION 'Dismissal changed public data';
 END IF;
 BEGIN
  PERFORM public.accessibility_publication(dismiss_id,'publish',NULL,'Attempt to reopen',true);
  RAISE EXCEPTION 'Dismissed report was published';
 EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL;
 END;
 BEGIN
  PERFORM public.accessibility_publication(source_id,'publish',NULL,'Duplicate publication',true);
  RAISE EXCEPTION 'Duplicate publication was accepted';
 EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL;
 END;
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.accessibility_features
  WHERE facility_id='d1100000-0000-4000-8000-000000000003' AND published_fields=ARRAY['slope_percent']) THEN
  RAISE EXCEPTION 'Published facility feature is not visible';
 END IF;
 BEGIN
  PERFORM * FROM public.audit_logs;
  RAISE EXCEPTION 'Private provenance was exposed';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;
RESET ROLE;
ROLLBACK;
SELECT 'Day 11 publication, privacy and rollback checks passed' AS result;
