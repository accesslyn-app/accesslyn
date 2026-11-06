-- Run as postgres after migration 012. All fixtures roll back.
BEGIN;
-- PostgreSQL 16 role creators receive ADMIN, which does not imply SET.
GRANT accesslyn_verification_worker TO CURRENT_USER WITH SET TRUE;
INSERT INTO auth.users(id,email) VALUES
 ('d1500000-0000-4000-8000-000000000001','day15-member@example.invalid'),
 ('d1500000-0000-4000-8000-000000000002','day15-admin@example.invalid');
UPDATE public.profiles SET role='admin' WHERE id='d1500000-0000-4000-8000-000000000002';
INSERT INTO public.facilities(id,name,category,latitude,longitude,status) VALUES
 ('d1500000-0000-4000-8000-000000000003','Day 15 fixture','clinic',1,1,'verified');
INSERT INTO public.accessibility_reports(id,facility_id,user_id,feature_type,description,status)
VALUES
 ('d1500000-0000-4000-8000-000000000004','d1500000-0000-4000-8000-000000000003',
  'd1500000-0000-4000-8000-000000000001','wheelchair_ramp','Synthetic pending fixture','pending'),
 ('d1500000-0000-4000-8000-000000000005','d1500000-0000-4000-8000-000000000003',
  'd1500000-0000-4000-8000-000000000001','wheelchair_ramp','Synthetic rejected fixture','rejected');

SET LOCAL ROLE service_role;
DO $$ DECLARE added integer; BEGIN
 added := public.enqueue_verification_jobs('d1500000-0000-4000-8000-000000000002',
   jsonb_build_array(
     jsonb_build_object('report_id','d1500000-0000-4000-8000-000000000004','fingerprint',repeat('a',64)),
     jsonb_build_object('report_id','d1500000-0000-4000-8000-000000000004','fingerprint',repeat('a',64)),
     jsonb_build_object('report_id','d1500000-0000-4000-8000-000000000005','fingerprint',repeat('a',64))));
 IF added <> 1 THEN RAISE EXCEPTION 'Duplicate or rejected report accepted'; END IF;
 BEGIN
  PERFORM public.enqueue_verification_jobs('d1500000-0000-4000-8000-000000000002','[]');
  RAISE EXCEPTION 'Batch rate limit missing';
 EXCEPTION WHEN SQLSTATE 'PT429' THEN NULL; END;
END $$;
RESET ROLE;

SELECT set_config('request.jwt.claim.sub','d1500000-0000-4000-8000-000000000001',true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 IF EXISTS (SELECT id FROM public.verification_jobs) THEN RAISE EXCEPTION 'Member read jobs'; END IF;
 BEGIN
  PERFORM public.claim_verification_job(gen_random_uuid());
  RAISE EXCEPTION 'Member claimed job';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;

SET LOCAL ROLE accesslyn_verification_worker;
DO $$ DECLARE claimed jsonb; evidence jsonb; job uuid; token uuid; w uuid := gen_random_uuid(); BEGIN
 BEGIN
  PERFORM id FROM public.report_images LIMIT 1;
  RAISE EXCEPTION 'Worker read photos directly';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 claimed := public.claim_verification_job(w);
 job := (claimed->>'id')::uuid;
 token := (claimed->>'claim_token')::uuid;
 evidence := public.verification_claim_evidence(job,token);
 IF evidence->>'report_id' IS DISTINCT FROM 'd1500000-0000-4000-8000-000000000004' THEN
  RAISE EXCEPTION 'Wrong evidence';
 END IF;
 IF to_regprocedure('public.settle_verification_job_owned(uuid,uuid,uuid,jsonb,jsonb,text)') IS NOT NULL THEN
 IF public.settle_verification_job_owned(w,job,gen_random_uuid(),NULL,NULL,'timeout') THEN
  RAISE EXCEPTION 'Wrong token settled job';
 END IF;
 IF NOT public.settle_verification_job_owned(w,job,token,
     jsonb_build_object('input_fingerprint',repeat('a',64),'outcome','insufficient_evidence'),evidence,NULL) THEN
  RAISE EXCEPTION 'Valid claim did not complete';
 END IF;
 ELSE
 IF public.settle_verification_job(job,gen_random_uuid(),NULL,NULL,'timeout') THEN
  RAISE EXCEPTION 'Wrong token settled job';
 END IF;
 IF NOT public.settle_verification_job(job,token,
     jsonb_build_object('input_fingerprint',repeat('a',64),'outcome','insufficient_evidence'),evidence,NULL) THEN
  RAISE EXCEPTION 'Valid claim did not complete';
 END IF;
 END IF;
END $$;
RESET ROLE;

INSERT INTO public.verification_jobs(report_id,input_fingerprint,status,attempt_count,leased_until,claim_token)
VALUES ('d1500000-0000-4000-8000-000000000004',repeat('b',64),'running',1,now()-interval '1 second',gen_random_uuid()),
       ('d1500000-0000-4000-8000-000000000004',repeat('c',64),'running',3,now()-interval '1 second',gen_random_uuid());
SET LOCAL ROLE accesslyn_verification_worker;
SELECT public.claim_verification_job(gen_random_uuid()) IS NULL AS no_available_job;
RESET ROLE;
DO $$ BEGIN
 IF NOT EXISTS (SELECT id FROM public.verification_jobs WHERE input_fingerprint=repeat('b',64)
    AND status='queued' AND available_at=now()+interval '10 seconds' AND claim_token IS NULL)
 OR NOT EXISTS (SELECT id FROM public.verification_jobs WHERE input_fingerprint=repeat('c',64)
    AND status='dead_letter' AND error_code='lease_expired' AND claim_token IS NULL) THEN
  RAISE EXCEPTION 'Expired leases were not recovered safely';
 END IF;
END $$;

DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.verification_jobs j JOIN public.verification_assessments a
    ON a.id=j.assessment_id AND a.report_id=j.report_id WHERE j.status='completed'
    AND j.report_id='d1500000-0000-4000-8000-000000000004')
 OR (SELECT status FROM public.accessibility_reports WHERE id='d1500000-0000-4000-8000-000000000004') <> 'pending'
 OR EXISTS (SELECT 1 FROM public.accessibility_features WHERE facility_id='d1500000-0000-4000-8000-000000000003')
 OR EXISTS (SELECT 1 FROM public.accessibility_ratings WHERE facility_id='d1500000-0000-4000-8000-000000000003') THEN
  RAISE EXCEPTION 'Job did not complete independently of source data';
 END IF;
END $$;
ROLLBACK;
SELECT 'Day 15 worker regression passed' AS result;
