-- Run as postgres after migration 010. Synthetic fixtures are rolled back.
BEGIN;
INSERT INTO auth.users(id,email) VALUES
 ('d1300000-0000-4000-8000-000000000001','day13-member@example.invalid'),
 ('d1300000-0000-4000-8000-000000000002','day13-admin@example.invalid');
UPDATE public.profiles SET role='admin' WHERE id='d1300000-0000-4000-8000-000000000002';
INSERT INTO public.facilities(id,name,category,latitude,longitude,status) VALUES
 ('d1300000-0000-4000-8000-000000000003','Day 13 fixture','clinic',1,1,'verified');
INSERT INTO public.accessibility_reports(id,facility_id,user_id,feature_type,description,status)
VALUES ('d1300000-0000-4000-8000-000000000004','d1300000-0000-4000-8000-000000000003',
 'd1300000-0000-4000-8000-000000000001','wheelchair_ramp','Synthetic fixture','pending');
INSERT INTO public.report_images(id,report_id,storage_path)
VALUES ('d1300000-0000-4000-8000-000000000005','d1300000-0000-4000-8000-000000000004',
 'd1300000-0000-4000-8000-000000000001/d1300000-0000-4000-8000-000000000004/d1300000-0000-4000-8000-000000000005');

SET LOCAL ROLE service_role;
DO $$
DECLARE
 report uuid := 'd1300000-0000-4000-8000-000000000004';
 photo uuid := 'd1300000-0000-4000-8000-000000000005';
 admin uuid := 'd1300000-0000-4000-8000-000000000002';
 job uuid;
BEGIN
 BEGIN
  PERFORM public.enqueue_ai_analysis(report,gen_random_uuid(),admin,'mock','1','test');
  RAISE EXCEPTION 'Unrelated photo accepted';
 EXCEPTION WHEN SQLSTATE 'PT422' THEN NULL;
 END;
 job := public.enqueue_ai_analysis(report,photo,admin,'mock','1','test');
 BEGIN
  PERFORM public.enqueue_ai_analysis(report,photo,admin,'mock','1','test');
  RAISE EXCEPTION 'Duplicate active analysis accepted';
 EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL;
 END;
 IF NOT EXISTS (SELECT 1 FROM public.claim_ai_analysis() AS c WHERE c.id=job AND c.attempt_count=1) THEN
  RAISE EXCEPTION 'Queued job was not claimed';
 END IF;
 UPDATE public.ai_analysis_jobs SET lease_until=now()-interval '1 second' WHERE id=job;
 IF NOT EXISTS (SELECT 1 FROM public.claim_ai_analysis() AS c WHERE c.id=job AND c.attempt_count=2) THEN
  RAISE EXCEPTION 'Expired job was not retried';
 END IF;
 UPDATE public.ai_analysis_jobs SET lease_until=now()-interval '1 second' WHERE id=job;
 PERFORM public.claim_ai_analysis();
 IF NOT EXISTS (SELECT 1 FROM public.ai_analysis_jobs WHERE id=job AND status='failed' AND error_code='worker_timeout') THEN
  RAISE EXCEPTION 'Job exceeded its retry limit';
 END IF;
 job := public.enqueue_ai_analysis(report,photo,admin,'mock','1','test');
 PERFORM public.claim_ai_analysis();
 UPDATE public.ai_analysis_jobs SET status='completed', completed_at=now(), lease_until=NULL WHERE id=job;
END $$;
RESET ROLE;

SELECT set_config('request.jwt.claim.sub','d1300000-0000-4000-8000-000000000001',true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM public.ai_analysis_jobs) THEN RAISE EXCEPTION 'Member read a job'; END IF;
 BEGIN
  PERFORM public.claim_ai_analysis();
  RAISE EXCEPTION 'Member claimed a job';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;
RESET ROLE;

SELECT set_config('request.jwt.claim.sub','d1300000-0000-4000-8000-000000000002',true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.ai_analysis_jobs
     WHERE report_id='d1300000-0000-4000-8000-000000000004') <> 2 THEN
  RAISE EXCEPTION 'Admin history is missing';
 END IF;
 BEGIN
  UPDATE public.ai_analysis_jobs SET findings='[]';
  RAISE EXCEPTION 'Client was allowed to edit findings';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;
RESET ROLE;

DO $$ BEGIN
 IF (SELECT status FROM public.accessibility_reports
     WHERE id='d1300000-0000-4000-8000-000000000004') <> 'pending'
    OR EXISTS (SELECT 1 FROM public.accessibility_features
               WHERE facility_id='d1300000-0000-4000-8000-000000000003')
    OR EXISTS (SELECT 1 FROM public.audit_logs
               WHERE entity_id='d1300000-0000-4000-8000-000000000004'
               AND action IN ('feature_published','publication_dismissed','status_changed')) THEN
  RAISE EXCEPTION 'Analysis changed moderation or publication';
 END IF;
END $$;
ROLLBACK;
SELECT 'Day 13 analysis regression passed' AS result;
