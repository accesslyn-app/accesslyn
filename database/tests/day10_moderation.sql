-- Run as postgres after migration 008. All fixtures and the failure trigger roll back.
BEGIN;
INSERT INTO auth.users(id, email) VALUES
 ('d1000000-0000-4000-8000-000000000001','day10-member@example.invalid'),
 ('d1000000-0000-4000-8000-000000000002','day10-admin@example.invalid');
UPDATE public.profiles SET role='admin' WHERE id='d1000000-0000-4000-8000-000000000002';
INSERT INTO public.facilities(id,name,category,latitude,longitude,status)
VALUES ('d1000000-0000-4000-8000-000000000003','Day 10 fixture','clinic',1,1,'verified');
INSERT INTO public.accessibility_reports(id,facility_id,user_id,feature_type,description)
SELECT id, 'd1000000-0000-4000-8000-000000000003', 'd1000000-0000-4000-8000-000000000001',
 'wheelchair_ramp','Synthetic SQL fixture'
FROM (VALUES ('d1000000-0000-4000-8000-000000000004'::uuid),
 ('d1000000-0000-4000-8000-000000000005'::uuid),
 ('d1000000-0000-4000-8000-000000000006'::uuid)) AS fixtures(id);

CREATE FUNCTION pg_temp.day10_fail_audit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.entity_id = 'd1000000-0000-4000-8000-000000000006' THEN
  RAISE EXCEPTION 'Synthetic audit failure' USING ERRCODE = 'P0010';
 END IF;
 RETURN NEW;
END
$$;
CREATE TRIGGER day10_fail_audit BEFORE INSERT ON public.audit_logs
FOR EACH ROW EXECUTE FUNCTION pg_temp.day10_fail_audit();

SELECT set_config('request.jwt.claim.sub','d1000000-0000-4000-8000-000000000001',true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 BEGIN
  PERFORM public.decide_accessibility_report('d1000000-0000-4000-8000-000000000004','approve','Forbidden');
  RAISE EXCEPTION 'Normal user decided a report';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 BEGIN
  PERFORM public.moderation_summary();
  RAISE EXCEPTION 'Normal user retrieved admin counts';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;
RESET ROLE;

SELECT set_config('request.jwt.claim.sub','d1000000-0000-4000-8000-000000000002',true);
SET LOCAL ROLE authenticated;
DO $$
DECLARE audit_count integer;
BEGIN
 BEGIN
  UPDATE public.accessibility_reports SET status='verified'
   WHERE id='d1000000-0000-4000-8000-000000000004';
  RAISE EXCEPTION 'Direct update bypassed review';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 IF (SELECT status FROM public.decide_accessibility_report(
     'd1000000-0000-4000-8000-000000000004','approve','Review fixture')) <> 'verified' THEN
  RAISE EXCEPTION 'Approval failed';
 END IF;
 IF (SELECT status FROM public.decide_accessibility_report(
     'd1000000-0000-4000-8000-000000000005','reject','Insufficient fixture evidence')) <> 'rejected' THEN
  RAISE EXCEPTION 'Rejection failed';
 END IF;
 BEGIN
  PERFORM public.decide_accessibility_report('d1000000-0000-4000-8000-000000000004','reject','Stale decision');
  RAISE EXCEPTION 'A decided report accepted another decision';
 EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL;
 END;
 BEGIN
  PERFORM public.decide_accessibility_report('d1000000-0000-4000-8000-000000000006','approve','Audit rollback fixture');
  RAISE EXCEPTION 'Audit failure was not propagated';
 EXCEPTION WHEN SQLSTATE 'P0010' THEN NULL;
 END;
 IF (SELECT status FROM public.accessibility_reports WHERE id='d1000000-0000-4000-8000-000000000006') <> 'pending' THEN
  RAISE EXCEPTION 'Decision did not roll back with audit failure';
 END IF;
 SELECT count(*) INTO audit_count FROM public.audit_logs
 WHERE entity_id='d1000000-0000-4000-8000-000000000004' AND action='status_changed'
 AND actor_id='d1000000-0000-4000-8000-000000000002'
 AND details @> '{"previous_status":"pending","new_status":"verified","review_note":"Review fixture"}';
 IF audit_count <> 1 THEN RAISE EXCEPTION 'Audit entry absent or duplicated'; END IF;
 IF EXISTS (SELECT 1 FROM public.accessibility_features WHERE facility_id='d1000000-0000-4000-8000-000000000003')
 OR EXISTS (SELECT 1 FROM public.accessibility_ratings WHERE facility_id='d1000000-0000-4000-8000-000000000003') THEN
  RAISE EXCEPTION 'Decision published facility data';
 END IF;
 IF (SELECT verified_reports FROM public.moderation_summary()) < 1 THEN
  RAISE EXCEPTION 'Admin dashboard did not count the approval';
 END IF;
END
$$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub','d1000000-0000-4000-8000-000000000001',true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 IF (SELECT status FROM public.accessibility_reports WHERE id='d1000000-0000-4000-8000-000000000004') <> 'verified' THEN
  RAISE EXCEPTION 'Owner cannot see the updated status';
 END IF;
 IF EXISTS (SELECT 1 FROM public.audit_logs WHERE entity_id='d1000000-0000-4000-8000-000000000004') THEN
  RAISE EXCEPTION 'Internal moderation note exposed to owner';
 END IF;
END $$;
RESET ROLE;
ROLLBACK;
SELECT 'Day 10 moderation, audit and rollback checks passed' AS result;
