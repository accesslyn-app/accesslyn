-- Run only in an isolated database with a migration-owner session. Changes roll back.
BEGIN;
INSERT INTO auth.users(id,email) VALUES
 ('d2500025-0000-4000-8000-000000000001','day25-investigator@example.invalid'),
 ('d2500025-0000-4000-8000-000000000002','day25-reviewer@example.invalid'),
 ('d2500025-0000-4000-8000-000000000003','day25-member@example.invalid');
UPDATE public.profiles SET role='admin' WHERE id IN (
 'd2500025-0000-4000-8000-000000000001','d2500025-0000-4000-8000-000000000002'
);
INSERT INTO public.facilities(id,name,description,category,address,latitude,longitude,status) VALUES
 ('d2500025-0000-4000-8000-000000000004','Day25 synthetic clinic','Synthetic','clinic','Synthetic 12 Street',40.18,44.51,'verified'),
 ('d2500025-0000-4000-8000-000000000005','Day25 synthetic clinic','Synthetic','clinic','Synthetic 12 Street',40.18,44.51,'pending');

-- Inject a reconciliation audit failure after the directory RPC returns.
CREATE FUNCTION pg_temp.reject_day25_application_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.event_type='apply' AND current_setting('accesslyn.day25_fail_audit',true)='on' THEN
  RAISE EXCEPTION 'Synthetic audit failure' USING ERRCODE='P2502';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER day25_fail_audit BEFORE INSERT ON public.facility_reconciliation_events
 FOR EACH ROW EXECUTE FUNCTION pg_temp.reject_day25_application_event();

DO $$
DECLARE
 investigator uuid := 'd2500025-0000-4000-8000-000000000001';
 reviewer uuid := 'd2500025-0000-4000-8000-000000000002';
 member_id uuid := 'd2500025-0000-4000-8000-000000000003';
 facility_id uuid := 'd2500025-0000-4000-8000-000000000004';
 candidate_id uuid := 'd2500025-0000-4000-8000-000000000005';
 run_id uuid;
 finding_id uuid;
 distinct_finding uuid;
 v_case uuid;
 distinct_case uuid;
 proposal_id uuid;
 first_proposal uuid;
 source jsonb;
 evaluation jsonb;
 applied jsonb;
 before_scores jsonb;
 before_reviews jsonb;
 before_publication jsonb;
 before_reports jsonb;
BEGIN
 SELECT jsonb_agg(to_jsonb(s) ORDER BY s.id) INTO before_scores FROM public.accessibility_score_snapshots s;
 SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id) INTO before_reviews FROM public.scoring_review_evidence e;
 SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id) INTO before_reports FROM public.accessibility_reports r;
 SELECT jsonb_agg(to_jsonb(f) ORDER BY f.id) INTO before_publication FROM public.accessibility_features f;
 source:=private.facility_quality_source();
 INSERT INTO public.facility_quality_runs(policy_version,input_fingerprint,source_fingerprint,request_id,status,evaluated_count,finding_count,created_by)
  VALUES('facility-quality-1.0.0',repeat('2',64),source->>'fingerprint',gen_random_uuid(),'completed',2,2,investigator)
  RETURNING id INTO run_id;
 INSERT INTO public.facility_quality_findings(run_id,facility_id,candidate_facility_id,rule_code,severity,facility_version,candidate_version,source_fingerprint,explanation)
  VALUES(run_id,facility_id,candidate_id,'EXACT_DUPLICATE','high',1,1,source->>'fingerprint','{}') RETURNING id INTO finding_id;
 INSERT INTO public.facility_quality_findings(run_id,facility_id,candidate_facility_id,rule_code,severity,facility_version,candidate_version,source_fingerprint,explanation)
  VALUES(run_id,facility_id,candidate_id,'POSSIBLE_DUPLICATE','medium',1,1,source->>'fingerprint','{}') RETURNING id INTO distinct_finding;
 BEGIN
  PERFORM public.facility_reconciliation_action(member_id,'create',finding_id,'{"expected_version":1,"priority":"P1"}');
  RAISE EXCEPTION 'Member mutation allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.facility_reconciliation_action(investigator,'create',gen_random_uuid(),'{"expected_version":1,"priority":"P1"}');
  RAISE EXCEPTION 'Unknown finding accepted';
 EXCEPTION WHEN SQLSTATE 'PT404' THEN NULL; END;
 v_case:=(public.facility_reconciliation_action(investigator,'create',finding_id,'{"expected_version":1,"priority":"P1"}')->>'id')::uuid;
 BEGIN
  PERFORM public.facility_reconciliation_action(investigator,'create',finding_id,'{"expected_version":1,"priority":"P1"}');
  RAISE EXCEPTION 'Duplicate active case allowed';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 distinct_case:=(public.facility_reconciliation_action(investigator,'create',distinct_finding,'{"expected_version":1,"priority":"P2"}')->>'id')::uuid;
 PERFORM public.facility_reconciliation_action(investigator,'assignment',distinct_case,jsonb_build_object('expected_version',1,'assigned_to',investigator));
 PERFORM public.facility_reconciliation_action(investigator,'evidence',distinct_case,'{"expected_version":2,"evidence_type":"manual_inspection","reference":"Inspection D25","description":"Separate entrances and operators."}');
 PERFORM public.facility_reconciliation_action(investigator,'close-distinct',distinct_case,'{"expected_version":3,"reason":"Independently operated facilities"}');
 IF (SELECT count(*) FROM public.facilities WHERE id IN(facility_id,candidate_id))<>2 THEN RAISE EXCEPTION 'Facility removed'; END IF;

 PERFORM public.facility_reconciliation_action(investigator,'assignment',v_case,jsonb_build_object('expected_version',1,'assigned_to',investigator));
 BEGIN
  PERFORM public.facility_reconciliation_action(investigator,'propose',v_case,'{"expected_version":2,"reason":"Correct coordinates","changes":{"latitude":41}}');
  RAISE EXCEPTION 'Unsupported correction accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM public.facility_reconciliation_action(investigator,'evidence',v_case,'{"expected_version":2,"evidence_type":"manual_inspection","reference":"Inspection D25","description":"Coordinates checked at entrance."}');
 BEGIN
  PERFORM public.facility_reconciliation_action(investigator,'propose',v_case,'{"expected_version":3,"reason":"Status change","changes":{"status":"rejected"}}');
  RAISE EXCEPTION 'Status correction accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM public.facility_reconciliation_action(investigator,'propose',v_case,'{"expected_version":3,"reason":"Correct coordinates","changes":{"latitude":41}}');
 SELECT id INTO first_proposal FROM public.facility_correction_proposals p WHERE p.case_id=v_case AND p.revision=1;
 BEGIN
  PERFORM public.facility_reconciliation_action(investigator,'apply',first_proposal,'{"expected_version":4,"confirmed":true,"confirmed_public_change":true}');
  RAISE EXCEPTION 'Unapproved correction applied';
 EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL; END;
 BEGIN
  PERFORM public.facility_reconciliation_action(investigator,'decision',first_proposal,'{"expected_version":4,"decision":"approved","reason":"Self review"}');
  RAISE EXCEPTION 'Self approval accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM public.facility_reconciliation_action(reviewer,'decision',first_proposal,'{"expected_version":4,"decision":"needs_revision","reason":"Add verified name"}');
 PERFORM public.facility_reconciliation_action(investigator,'propose',v_case,'{"expected_version":5,"reason":"Correct coordinates and name","changes":{"latitude":41,"name":"Day25 separate synthetic clinic"}}');
 SELECT id INTO proposal_id FROM public.facility_correction_proposals p WHERE p.case_id=v_case AND p.revision=2;
 PERFORM public.facility_reconciliation_action(reviewer,'decision',proposal_id,'{"expected_version":6,"decision":"approved","reason":"Checked evidence and values"}');
 IF (SELECT management_version FROM public.facilities WHERE id=facility_id)<>1 THEN RAISE EXCEPTION 'Review changed facility'; END IF;

 IF (public.facility_reconciliation_action(reviewer,'apply',proposal_id,'{"expected_version":7,"confirmed":true}')->>'error')::integer IS DISTINCT FROM 422 THEN
  RAISE EXCEPTION 'Missing public confirmation accepted';
 END IF;
 -- A competing edit is visible to the RPC, then rolled back with this test savepoint.
 BEGIN
  UPDATE public.facilities SET name='Concurrent change' WHERE id=facility_id;
  BEGIN
   PERFORM public.facility_reconciliation_action(reviewer,'apply',proposal_id,'{"expected_version":7,"confirmed":true,"confirmed_public_change":true}');
   RAISE EXCEPTION 'Stale application accepted';
  EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL; END;
  RAISE EXCEPTION 'Undo concurrent change' USING ERRCODE='P2501';
 EXCEPTION WHEN SQLSTATE 'P2501' THEN NULL; END;

 PERFORM set_config('accesslyn.day25_fail_audit','on',true);
 BEGIN
  PERFORM public.facility_reconciliation_action(reviewer,'apply',proposal_id,'{"expected_version":7,"confirmed":true,"confirmed_public_change":true}');
  RAISE EXCEPTION 'Expected synthetic audit failure';
 EXCEPTION WHEN SQLSTATE 'P2502' THEN NULL; END;
 PERFORM set_config('accesslyn.day25_fail_audit','off',true);
 IF (SELECT management_version FROM public.facilities WHERE id=facility_id)<>1
  OR EXISTS(SELECT 1 FROM public.audit_logs WHERE entity_id=facility_id AND action='facility_directory_updated')
  OR (SELECT status FROM public.facility_reconciliation_cases WHERE id=v_case)<>'approved' THEN
  RAISE EXCEPTION 'Audit failure committed a partial correction';
 END IF;

 applied:=public.facility_reconciliation_action(reviewer,'apply',proposal_id,'{"expected_version":7,"confirmed":true,"confirmed_public_change":true}');
 IF applied IS DISTINCT FROM public.facility_reconciliation_action(reviewer,'apply',proposal_id,'{"expected_version":7,"confirmed":true,"confirmed_public_change":true}') THEN
  RAISE EXCEPTION 'Application retry changed result';
 END IF;
 IF (SELECT management_version FROM public.facilities WHERE id=facility_id)<>2
  OR applied->'before'->>'status'<>'verified' OR applied->'after'->>'status'<>'verified'
  OR (applied->'after'->>'latitude')::double precision<>41 THEN
  RAISE EXCEPTION 'Directory correction outcome incorrect';
 END IF;
 IF (SELECT count(*) FROM public.audit_logs WHERE entity_id=facility_id AND action='facility_directory_updated')<>1 THEN
  RAISE EXCEPTION 'Directory audit was not written exactly once';
 END IF;
 source:=private.facility_quality_source();
 evaluation:=jsonb_build_object('policy_version','facility-quality-1.0.0','source_fingerprint',source->>'fingerprint',
  'input_fingerprint',repeat('3',64),'request_id',gen_random_uuid(),
  'evaluated_count',jsonb_array_length(source->'facilities'),'findings','[]'::jsonb);
 PERFORM public.facility_reconciliation_action(reviewer,'verify',v_case,
  jsonb_build_object('expected_version',8,'reason','Verified corrected record','evaluation',evaluation));
 IF (SELECT status FROM public.facility_quality_findings WHERE id=finding_id)<>'superseded'
  OR (SELECT status FROM public.facility_reconciliation_cases WHERE id=v_case)<>'verified' THEN
  RAISE EXCEPTION 'Re-evaluation or verification missing';
 END IF;
 IF before_scores IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(s) ORDER BY s.id) FROM public.accessibility_score_snapshots s)
  OR before_reviews IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id) FROM public.scoring_review_evidence e)
  OR before_reports IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id) FROM public.accessibility_reports r)
  OR before_publication IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(f) ORDER BY f.id) FROM public.accessibility_features f) THEN
  RAISE EXCEPTION 'Historical scoring, reports, review evidence or publication changed';
 END IF;
END $$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','d2500025-0000-4000-8000-000000000003',true);
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.facility_reconciliation_cases)
  OR EXISTS(SELECT 1 FROM public.facility_correction_proposals)
  OR EXISTS(SELECT 1 FROM public.facility_reconciliation_events)
  OR EXISTS(SELECT 1 FROM public.facility_reconciliation_evidence)
  OR EXISTS(SELECT 1 FROM public.facility_reconciliation_decisions) THEN
  RAISE EXCEPTION 'Member could read admin history';
 END IF;
 IF EXISTS(SELECT 1 FROM public.facilities WHERE id='d2500025-0000-4000-8000-000000000005') THEN RAISE EXCEPTION 'Hidden facility leaked'; END IF;
 BEGIN
  PERFORM public.facility_reconciliation_metrics();
  RAISE EXCEPTION 'Member metrics allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','d2500025-0000-4000-8000-000000000001',true);
DO $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.facility_reconciliation_cases WHERE status='verified') THEN
  RAISE EXCEPTION 'Administrator cannot read cases';
 END IF;
 BEGIN
  UPDATE public.facility_reconciliation_decisions SET reason='Rewrite';
  RAISE EXCEPTION 'Decision history mutable';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.facility_reconciliation_action(gen_random_uuid(),'create',gen_random_uuid(),'{}');
  RAISE EXCEPTION 'Client can call service action';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET LOCAL ROLE service_role;
DO $$
BEGIN
 BEGIN
  UPDATE public.facilities SET name='Direct bypass';
  RAISE EXCEPTION 'Direct facility mutation allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  DELETE FROM public.facility_reconciliation_events;
  RAISE EXCEPTION 'Audit history mutable';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
ROLLBACK;
SELECT 'Day 25 reconciliation lifecycle and security checks passed' AS result;
