-- Run after migration 014 as postgres. Synthetic fixtures roll back.
BEGIN;
INSERT INTO auth.users(id,email) VALUES
 ('d1800000-0000-4000-8000-000000000001','day18-member@example.invalid'),
 ('d1800000-0000-4000-8000-000000000002','day18-admin@example.invalid');
UPDATE public.profiles SET role='admin' WHERE id='d1800000-0000-4000-8000-000000000002';
INSERT INTO public.facilities(id,name,category,latitude,longitude,status) VALUES
 ('d1800000-0000-4000-8000-000000000003','Day 18 fixture','clinic',1,1,'verified');
INSERT INTO public.accessibility_features(id,facility_id,feature_type,is_available,details,published_at,published_fields)
VALUES ('d1800000-0000-4000-8000-000000000004','d1800000-0000-4000-8000-000000000003',
 'wheelchair_ramp',true,'{"width_cm":100,"slope_percent":12}',now(),ARRAY['width_cm']);
INSERT INTO public.accessibility_features(facility_id,feature_type,is_available,details)
VALUES ('d1800000-0000-4000-8000-000000000003','accessible_entrance',true,'{"door_width_cm":100}');

SELECT set_config('request.jwt.claim.sub','d1800000-0000-4000-8000-000000000001',true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM public.accessibility_score_snapshots) THEN RAISE EXCEPTION 'Member read scores'; END IF;
 BEGIN
  PERFORM public.scoring_evidence('d1800000-0000-4000-8000-000000000003');
  RAISE EXCEPTION 'Member read scoring evidence';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;

SELECT set_config('request.jwt.claim.sub','d1800000-0000-4000-8000-000000000002',true);
SET LOCAL ROLE authenticated;
DO $$ DECLARE evidence jsonb; BEGIN
 evidence := public.scoring_evidence('d1800000-0000-4000-8000-000000000003');
 IF jsonb_array_length(evidence->'evidence'->'features')<>1
    OR evidence->'evidence'->'features'->0->'measurements' IS DISTINCT FROM '{"width_cm":100}'::jsonb
    OR evidence->'evidence'->'features'->0->'is_available' IS DISTINCT FROM 'null'::jsonb THEN
  RAISE EXCEPTION 'Unpublished data entered scoring evidence';
 END IF;
 IF EXISTS (SELECT 1 FROM public.accessibility_score_snapshots
    WHERE facility_id='d1800000-0000-4000-8000-000000000003') THEN RAISE EXCEPTION 'Preview wrote data'; END IF;
 BEGIN
  PERFORM public.save_accessibility_score(NULL,NULL,NULL,NULL);
  RAISE EXCEPTION 'Admin client obtained trusted write';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;

-- Use postgres to call the private evidence helper solely inside this rollback fixture.
CREATE TEMP TABLE day18_source AS SELECT public.scoring_evidence('d1800000-0000-4000-8000-000000000003') AS value;
GRANT SELECT ON day18_source TO service_role;
SET LOCAL ROLE service_role;
DO $$
DECLARE facility uuid := 'd1800000-0000-4000-8000-000000000003';
 admin uuid := 'd1800000-0000-4000-8000-000000000002'; source text; result jsonb; first_save jsonb; second_save jsonb;
BEGIN
 SELECT value->>'source_version' INTO source FROM pg_temp.day18_source;
 result := jsonb_build_object('facility_id',facility,'scoring_model_version','demo-1.0.0',
    'input_fingerprint',repeat('a',64),'status','insufficient_coverage','score',NULL,'coverage',0);
 first_save := public.save_accessibility_score(facility,admin,source,result);
 second_save := public.save_accessibility_score(facility,admin,source,result);
 IF first_save->'score_id' IS DISTINCT FROM second_save->'score_id'
    OR second_save->'reused' IS DISTINCT FROM 'true'::jsonb THEN
  RAISE EXCEPTION 'Identical snapshot was not reused';
 END IF;
 BEGIN
  PERFORM public.save_accessibility_score(facility,admin,'stale',result);
  RAISE EXCEPTION 'Stale score saved';
 EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL; END;
 BEGIN
  PERFORM public.save_accessibility_score(facility,admin,source,
      result || jsonb_build_object('input_fingerprint',repeat('b',64)));
  RAISE EXCEPTION 'Save rate limit missing';
 EXCEPTION WHEN SQLSTATE 'PT429' THEN NULL; END;
END $$;
RESET ROLE;

SET LOCAL ROLE authenticated;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.accessibility_score_snapshots
    WHERE facility_id='d1800000-0000-4000-8000-000000000003')<>1 THEN
  RAISE EXCEPTION 'Admin score history missing';
 END IF;
 BEGIN UPDATE public.accessibility_score_snapshots SET result='{}'; RAISE EXCEPTION 'History edited';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM public.accessibility_ratings WHERE facility_id='d1800000-0000-4000-8000-000000000003')
 OR (SELECT details FROM public.accessibility_features WHERE id='d1800000-0000-4000-8000-000000000004') IS DISTINCT FROM '{"width_cm":100,"slope_percent":12}'::jsonb
 OR EXISTS (SELECT 1 FROM public.accessibility_reports WHERE facility_id='d1800000-0000-4000-8000-000000000003')
 OR (SELECT count(*) FROM public.audit_logs WHERE action='accessibility_score_saved' AND actor_id='d1800000-0000-4000-8000-000000000002')<>1 THEN
  RAISE EXCEPTION 'Scoring mutated public data or audit was not atomic';
 END IF;
END $$;
-- Day 19: immutable legacy results, selected-field changes, client writes.
DO $$ DECLARE original jsonb; old_source text; changed jsonb; BEGIN
 SELECT result,source_version INTO original,old_source FROM public.accessibility_score_snapshots
 WHERE facility_id='d1800000-0000-4000-8000-000000000003';
 UPDATE public.accessibility_features SET details=details || '{"width_cm":101}'::jsonb
 WHERE id='d1800000-0000-4000-8000-000000000004';
 changed := private.scoring_evidence('d1800000-0000-4000-8000-000000000003');
 IF old_source = changed->>'source_version' THEN RAISE EXCEPTION 'Published change did not invalidate source'; END IF;
 IF original IS DISTINCT FROM (SELECT result FROM public.accessibility_score_snapshots
 WHERE facility_id='d1800000-0000-4000-8000-000000000003') THEN RAISE EXCEPTION 'History was rewritten'; END IF;
 IF original ? 'explanation' THEN RAISE EXCEPTION 'Legacy fixture should not require explanation'; END IF;
 IF changed::text ~ '(signed_url|confidence|description|report_images)' THEN RAISE EXCEPTION 'Private evidence in scoring'; END IF;
END $$;
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 BEGIN
  DELETE FROM public.accessibility_score_snapshots;
  RAISE EXCEPTION 'Client deleted history';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  INSERT INTO public.accessibility_score_snapshots SELECT * FROM public.accessibility_score_snapshots LIMIT 1;
  RAISE EXCEPTION 'Client inserted score';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
ROLLBACK;
SELECT 'Day 19 scoring history and privacy regressions passed' AS result;
