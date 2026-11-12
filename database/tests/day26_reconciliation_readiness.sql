-- Isolated rollback-only escalation, access, and readiness report regression.
BEGIN;
INSERT INTO auth.users(id,email) VALUES
 ('d2600026-0000-4000-8000-000000000001','day26-admin@example.invalid'),
 ('d2600026-0000-4000-8000-000000000002','day26-member@example.invalid'),
 ('d2600026-0000-4000-8000-000000000003','day26-second-admin@example.invalid');
UPDATE public.profiles SET role='admin' WHERE id IN ('d2600026-0000-4000-8000-000000000001','d2600026-0000-4000-8000-000000000003');
INSERT INTO public.facilities(id,name,description,category,address,latitude,longitude,status) VALUES
 ('d2600026-0000-4000-8000-000000000004','Day26 synthetic clinic','Synthetic','clinic','Synthetic 12 Street',40.18,44.51,'pending');
INSERT INTO public.facility_quality_runs(id,policy_version,input_fingerprint,source_fingerprint,request_id,status,evaluated_count,finding_count,created_by)
 VALUES('d2600026-0000-4000-8000-000000000005','facility-quality-1.0.0',repeat('4',64),repeat('5',64),gen_random_uuid(),'completed',1,1,'d2600026-0000-4000-8000-000000000001');
INSERT INTO public.facility_quality_findings(id,run_id,facility_id,rule_code,severity,facility_version,source_fingerprint,explanation)
 VALUES('d2600026-0000-4000-8000-000000000006','d2600026-0000-4000-8000-000000000005','d2600026-0000-4000-8000-000000000004','INCOMPLETE_METADATA','low',1,repeat('5',64),'{}');
INSERT INTO public.facility_reconciliation_cases(id,source_finding_id,facility_id,source_facility_version,status,priority,created_by,created_at)
 VALUES
 ('d2600026-0000-4000-8000-000000000007','d2600026-0000-4000-8000-000000000006','d2600026-0000-4000-8000-000000000004',1,'open','P0','d2600026-0000-4000-8000-000000000001',now()-interval '12 hours'),
 ('d2600026-0000-4000-8000-000000000008','d2600026-0000-4000-8000-000000000006','d2600026-0000-4000-8000-000000000004',1,'closed_distinct','P0','d2600026-0000-4000-8000-000000000001',now()-interval '20 days');

DO $$
DECLARE
 actor uuid:='d2600026-0000-4000-8000-000000000001';
 other_actor uuid:='d2600026-0000-4000-8000-000000000003';
 case_key uuid:='d2600026-0000-4000-8000-000000000007';
 escalation_id uuid;
 before_case jsonb;
 before_data jsonb;
 next_data jsonb;
 manifest jsonb;
 stored jsonb;
 receipt jsonb;
BEGIN
 SELECT to_jsonb(c) INTO before_case FROM public.facility_reconciliation_cases c WHERE id=case_key;
 before_data:=private.reconciliation_readiness_source();
 PERFORM public.reconciliation_readiness_action(actor,'evaluate','{}');
 IF NOT EXISTS(SELECT 1 FROM public.facility_reconciliation_escalation_events WHERE case_id=case_key AND level='critical'
  AND threshold_at=(before_case->>'created_at')::timestamptz+interval '12 hours') THEN
  RAISE EXCEPTION 'D26-10 critical event missing';
 END IF;
 IF (SELECT count(*) FROM public.facility_reconciliation_escalation_events WHERE case_id=case_key)<>2
  OR EXISTS(SELECT 1 FROM public.facility_reconciliation_escalation_events WHERE case_id='d2600026-0000-4000-8000-000000000008') THEN
  RAISE EXCEPTION 'Incorrect threshold levels or terminal exclusion';
 END IF;
 IF public.reconciliation_readiness_action(actor,'evaluate','{}')->>'created'<>'0' THEN
  RAISE EXCEPTION 'D26-11 repeated evaluation inserted a duplicate';
 END IF;
 SELECT id INTO escalation_id FROM public.facility_reconciliation_escalation_events WHERE case_id=case_key AND level='critical';
 receipt:=public.reconciliation_readiness_action(actor,'acknowledge',jsonb_build_object('event_id',escalation_id,'reason','Reviewed test event'));
 IF receipt IS DISTINCT FROM public.reconciliation_readiness_action(actor,'acknowledge',jsonb_build_object('event_id',escalation_id,'reason','Reviewed test event')) THEN
  RAISE EXCEPTION 'Acknowledgment retry changed history';
 END IF;
 BEGIN
  PERFORM public.reconciliation_readiness_action(other_actor,'acknowledge',jsonb_build_object('event_id',escalation_id,'reason','Second reviewer'));
  RAISE EXCEPTION 'Acknowledgment replaced';
 EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL; END;

 next_data:=private.reconciliation_readiness_source();
 IF before_data->'integration' IS DISTINCT FROM next_data->'integration'
  OR before_case IS DISTINCT FROM (SELECT to_jsonb(c) FROM public.facility_reconciliation_cases c WHERE id=case_key) THEN
  RAISE EXCEPTION 'Analytics modified workflow sources';
 END IF;
 manifest:=jsonb_build_object('policy_version','demonstration-readiness-1.1.0','input_fingerprint',repeat('6',64),
  'source_fingerprint',before_data->>'fingerprint','deployment_allowed',false,'public_scoring_allowed',false,'status','blocked','provenance','{}'::jsonb);
 BEGIN
  PERFORM public.reconciliation_readiness_action(actor,'report',jsonb_build_object('canonical_manifest',manifest::text));
  RAISE EXCEPTION 'Stale report was saved';
 EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL; END;
 manifest:=manifest||jsonb_build_object('source_fingerprint',next_data->>'fingerprint');
 stored:=public.reconciliation_readiness_action(actor,'report',jsonb_build_object('canonical_manifest',manifest::text));
 IF stored->>'manifest_sha256' IS DISTINCT FROM encode(sha256(convert_to(manifest::text,'UTF8')),'hex')
  OR stored IS DISTINCT FROM public.reconciliation_readiness_action(actor,'report',jsonb_build_object('canonical_manifest',manifest::text)) THEN
  RAISE EXCEPTION 'Readiness manifest hash or idempotency mismatch';
 END IF;
END $$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','d2600026-0000-4000-8000-000000000002',true);
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.facility_reconciliation_escalation_events)
  OR EXISTS(SELECT 1 FROM public.facility_reconciliation_escalation_acknowledgments)
  OR EXISTS(SELECT 1 FROM public.demonstration_readiness_reports WHERE policy_version='demonstration-readiness-1.1.0') THEN
  RAISE EXCEPTION 'Member read admin history';
 END IF;
 BEGIN
  PERFORM public.reconciliation_readiness_source();
  RAISE EXCEPTION 'Member read analytics';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','d2600026-0000-4000-8000-000000000001',true);
DO $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.facility_reconciliation_escalation_acknowledgments) THEN
  RAISE EXCEPTION 'Administrator cannot read acknowledgment';
 END IF;
 BEGIN
  UPDATE public.facility_reconciliation_escalation_events SET level='warning';
  RAISE EXCEPTION 'Administrator rewrote escalation history';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  DELETE FROM public.demonstration_readiness_reports;
  RAISE EXCEPTION 'Administrator deleted readiness history';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
ROLLBACK;
SELECT 'Day 26 escalation, readiness, and security checks passed' AS result;
