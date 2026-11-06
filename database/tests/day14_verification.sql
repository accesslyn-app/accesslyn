-- Run as postgres after migration 011. Synthetic fixtures are rolled back.
BEGIN;
INSERT INTO auth.users(id,email) VALUES
 ('d1400000-0000-4000-8000-000000000001','day14-member@example.invalid'),
 ('d1400000-0000-4000-8000-000000000002','day14-admin@example.invalid');
UPDATE public.profiles SET role='admin' WHERE id='d1400000-0000-4000-8000-000000000002';
INSERT INTO public.facilities(id,name,category,latitude,longitude,status) VALUES
 ('d1400000-0000-4000-8000-000000000003','Day 14 fixture','clinic',1,1,'verified');
INSERT INTO public.accessibility_reports(id,facility_id,user_id,feature_type,description,status,measurements)
VALUES ('d1400000-0000-4000-8000-000000000004','d1400000-0000-4000-8000-000000000003',
 'd1400000-0000-4000-8000-000000000001','wheelchair_ramp','Synthetic fixture','pending','{"width_cm":120}');
INSERT INTO public.accessibility_features(facility_id,feature_type,is_available,details,published_at,published_fields)
VALUES ('d1400000-0000-4000-8000-000000000003','wheelchair_ramp',true,'{"width_cm":100,"slope_percent":7}',
 now(),ARRAY['width_cm']);

SELECT set_config('request.jwt.claim.sub','d1400000-0000-4000-8000-000000000001',true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM public.verification_assessments) THEN RAISE EXCEPTION 'Member read a result'; END IF;
 BEGIN
  PERFORM public.verification_evidence('d1400000-0000-4000-8000-000000000004');
  RAISE EXCEPTION 'Member read evidence';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;

SELECT set_config('request.jwt.claim.sub','d1400000-0000-4000-8000-000000000002',true);
SET LOCAL ROLE authenticated;
DO $$
DECLARE evidence jsonb;
BEGIN
 evidence := public.verification_evidence('d1400000-0000-4000-8000-000000000004');
 IF evidence->'measurements' IS DISTINCT FROM '{"width_cm":120}'::jsonb
    OR evidence->'published'->'measurements' IS DISTINCT FROM '{"width_cm":100}'::jsonb
    OR evidence->'published'->'is_available' IS DISTINCT FROM 'null'::jsonb THEN
    RAISE EXCEPTION 'Wrong report or published fields';
 END IF;
 BEGIN
  PERFORM public.save_verification_assessment(NULL,NULL,NULL,NULL,true);
  RAISE EXCEPTION 'Admin client could call privileged save';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;

SET LOCAL ROLE service_role;
DO $$
DECLARE
 report uuid := 'd1400000-0000-4000-8000-000000000004';
 admin uuid := 'd1400000-0000-4000-8000-000000000002';
 snapshot jsonb := jsonb_build_object('report_id', report);
 result jsonb := jsonb_build_object('input_fingerprint', repeat('a',64),'outcome','conflicting');
 first_save jsonb;
 second_save jsonb;
BEGIN
 first_save := public.save_verification_assessment(report,admin,snapshot,result,true);
 second_save := public.save_verification_assessment(report,admin,snapshot,result,true);
 IF first_save->'id' IS DISTINCT FROM second_save->'id'
    OR second_save->'reused' IS DISTINCT FROM 'true'::jsonb THEN
  RAISE EXCEPTION 'Repeated assessment was not reused';
 END IF;
END $$;
RESET ROLE;

SELECT set_config('request.jwt.claim.sub','d1400000-0000-4000-8000-000000000002',true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.verification_assessments
      WHERE report_id='d1400000-0000-4000-8000-000000000004') <> 1 THEN
  RAISE EXCEPTION 'Unexpected assessment history';
 END IF;
 BEGIN
  UPDATE public.verification_assessments SET result='{}';
  RAISE EXCEPTION 'Admin client could edit history';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;

DO $$ BEGIN
 IF (SELECT status FROM public.accessibility_reports WHERE id='d1400000-0000-4000-8000-000000000004') <> 'pending'
    OR (SELECT details FROM public.accessibility_features WHERE facility_id='d1400000-0000-4000-8000-000000000003')
       IS DISTINCT FROM '{"width_cm":100,"slope_percent":7}'::jsonb
    OR (SELECT count(*) FROM public.audit_logs WHERE action='verification_assessed'
       AND entity_id IN (SELECT id FROM public.verification_assessments
           WHERE report_id='d1400000-0000-4000-8000-000000000004')) <> 2 THEN
  RAISE EXCEPTION 'Assessment affected source data or failed to audit requests';
 END IF;
END $$;
ROLLBACK;
SELECT 'Day 14 verification regression passed' AS result;
