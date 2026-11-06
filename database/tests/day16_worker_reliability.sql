-- Run as postgres after migration 013. Synthetic rows and role grant roll back.
BEGIN;
GRANT accesslyn_verification_worker TO CURRENT_USER WITH SET TRUE;
INSERT INTO auth.users(id,email) VALUES
 ('d1600000-0000-4000-8000-000000000001','day16-member@example.invalid'),
 ('d1600000-0000-4000-8000-000000000002','day16-admin@example.invalid');
UPDATE public.profiles SET role='admin' WHERE id='d1600000-0000-4000-8000-000000000002';
INSERT INTO public.facilities(id,name,category,latitude,longitude,status) VALUES
 ('d1600000-0000-4000-8000-000000000003','Day 16 fixture','clinic',1,1,'verified');
INSERT INTO public.accessibility_reports(id,facility_id,user_id,feature_type,description,status)
VALUES ('d1600000-0000-4000-8000-000000000004','d1600000-0000-4000-8000-000000000003',
 'd1600000-0000-4000-8000-000000000001','wheelchair_ramp','Synthetic fixture','pending');
INSERT INTO public.verification_jobs(id,report_id,input_fingerprint,status,available_at)
VALUES ('d1600000-0000-4000-8000-000000000005','d1600000-0000-4000-8000-000000000004',repeat('a',64),'dead_letter',now());
SELECT set_config('request.jwt.claim.sub','d1600000-0000-4000-8000-000000000001',true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 BEGIN PERFORM public.verification_operations(24,120); RAISE EXCEPTION 'Member saw metrics';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.verification_heartbeat(gen_random_uuid(),'idle',NULL); RAISE EXCEPTION 'Member sent heartbeat';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;

SET LOCAL ROLE service_role;
DO $$ DECLARE receipt jsonb; BEGIN
 receipt := public.retry_verification_job('d1600000-0000-4000-8000-000000000005',
  'd1600000-0000-4000-8000-000000000002',repeat('b',64),'Synthetic retry');
 IF receipt->>'status' IS DISTINCT FROM 'queued' THEN RAISE EXCEPTION 'Recovery failed'; END IF;
 BEGIN
  PERFORM public.retry_verification_job('d1600000-0000-4000-8000-000000000005',
   'd1600000-0000-4000-8000-000000000002',repeat('b',64),'Synthetic retry again');
  RAISE EXCEPTION 'Duplicate recovery accepted';
 EXCEPTION WHEN SQLSTATE 'PT429' OR SQLSTATE 'PT409' THEN NULL; END;
END $$;
RESET ROLE;

SET LOCAL ROLE accesslyn_verification_worker;
DO $$ DECLARE w uuid := gen_random_uuid(); j uuid; t uuid; claim jsonb; evidence jsonb;
BEGIN
 IF NOT public.verification_heartbeat(w,'idle',NULL) THEN RAISE EXCEPTION 'Heartbeat failed'; END IF;
 claim := public.claim_verification_job(w);
 j := (claim->>'id')::uuid;
 t := (claim->>'claim_token')::uuid;
 IF claim->>'input_fingerprint' IS DISTINCT FROM repeat('b',64) OR
    NOT public.verification_heartbeat(w,'busy',j) THEN RAISE EXCEPTION 'Recovery claim failed'; END IF;
 IF public.settle_verification_job_owned(gen_random_uuid(),j,t,NULL,NULL,'timeout') THEN
  RAISE EXCEPTION 'Wrong instance accepted'; END IF;
 IF public.settle_verification_job_owned(w,j,gen_random_uuid(),NULL,NULL,'timeout') THEN
  RAISE EXCEPTION 'Wrong token accepted'; END IF;
 evidence := public.verification_claim_evidence(j,t);
 IF NOT public.settle_verification_job_owned(w,j,t,
    jsonb_build_object('input_fingerprint',repeat('b',64),'outcome','insufficient_evidence'),evidence,NULL) THEN
  RAISE EXCEPTION 'Correct claim did not settle'; END IF;
 IF NOT public.verification_heartbeat(w,'stopping',NULL) OR public.verification_heartbeat(w,'idle',NULL) THEN
  RAISE EXCEPTION 'Stopped instance restarted'; END IF;
END $$;
RESET ROLE;

SELECT set_config('request.jwt.claim.sub','d1600000-0000-4000-8000-000000000002',true);
SET LOCAL ROLE authenticated;
DO $$ DECLARE counts jsonb; BEGIN
 counts := public.verification_operations(24,120);
 IF (counts->>'completed')::integer < 1 THEN RAISE EXCEPTION 'Completed job missing from metrics'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.audit_logs WHERE entity_id='d1600000-0000-4000-8000-000000000005'
     AND action='verification_admin_retry' AND details->>'reason'='Synthetic retry') THEN
  RAISE EXCEPTION 'Recovery audit missing'; END IF;
 BEGIN UPDATE public.audit_logs SET details='{}'; RAISE EXCEPTION 'Admin edited history';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;

DO $$ BEGIN
 IF (SELECT status FROM public.accessibility_reports WHERE id='d1600000-0000-4000-8000-000000000004') <> 'pending'
 OR EXISTS (SELECT 1 FROM public.accessibility_features WHERE facility_id='d1600000-0000-4000-8000-000000000003')
 OR EXISTS (SELECT 1 FROM public.accessibility_ratings WHERE facility_id='d1600000-0000-4000-8000-000000000003')
 OR NOT EXISTS (SELECT 1 FROM public.verification_jobs
   WHERE retry_of_job_id='d1600000-0000-4000-8000-000000000005' AND status='completed') THEN
  RAISE EXCEPTION 'Recovery did not complete independently of source data';
 END IF;
END $$;
ROLLBACK;
SELECT 'Day 16 reliability regression passed' AS result;
