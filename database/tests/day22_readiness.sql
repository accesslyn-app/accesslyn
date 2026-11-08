-- Synthetic fixtures only. Run as postgres after migration 015; everything rolls back.
BEGIN;
INSERT INTO auth.users(id,email) VALUES
 ('d2000020-0000-4000-8000-000000000001','day20-owner@example.invalid'),
 ('d2000020-0000-4000-8000-000000000002','day20-other@example.invalid'),
 ('d2000020-0000-4000-8000-000000000003','day20-member@example.invalid');
UPDATE public.profiles SET role='admin' WHERE id IN ('d2000020-0000-4000-8000-000000000001','d2000020-0000-4000-8000-000000000002');
INSERT INTO public.facilities(id,name,category,latitude,longitude,status)
 VALUES('d2000020-0000-4000-8000-000000000004','Day 20 synthetic facility','clinic',1,1,'verified');
INSERT INTO public.accessibility_score_snapshots(id,facility_id,scoring_model_version,input_fingerprint,source_version,input_snapshot,result)
SELECT sid,'d2000020-0000-4000-8000-000000000004','demo-1.0.0',fp,
 private.scoring_evidence('d2000020-0000-4000-8000-000000000004')->>'source_version',
 private.scoring_evidence('d2000020-0000-4000-8000-000000000004')->'evidence',
 jsonb_build_object('facility_id','d2000020-0000-4000-8000-000000000004','scoring_model_version','demo-1.0.0',
 'input_fingerprint',fp,'status','insufficient_coverage','score',NULL,'coverage',0)
FROM(VALUES('d2000020-0000-4000-8000-000000000005'::uuid,repeat('a',64)),('d2000020-0000-4000-8000-000000000006'::uuid,repeat('b',64))) v(sid,fp);
CREATE TEMP TABLE day20_refs(batch uuid,item1 uuid,item2 uuid);
GRANT SELECT,INSERT,UPDATE ON day20_refs TO service_role;
SET LOCAL ROLE service_role;
DO $$ DECLARE actor uuid:='d2000020-0000-4000-8000-000000000001'; receipt jsonb; payload jsonb; b uuid; a uuid; z uuid; BEGIN
 payload:=jsonb_build_object('title','Synthetic review','protocol_version','review-1.0.0','scoring_model_version','demo-1.0.0',
 'selection_seed','fixture-20','selection_manifest','{"strata":{"REPEATED_CALCULATION":"unavailable"}}'::jsonb,
 'items',jsonb_build_array(jsonb_build_object('score_snapshot_id','d2000020-0000-4000-8000-000000000005','stratum_codes',jsonb_build_array('UNKNOWN'),'source_kind','synthetic'),
 jsonb_build_object('score_snapshot_id','d2000020-0000-4000-8000-000000000006','stratum_codes',jsonb_build_array('HISTORICAL'),'source_kind','synthetic')));
 BEGIN
 PERFORM public.scoring_review_action(actor,'create',NULL,NULL,payload||jsonb_build_object('items',jsonb_build_array(payload->'items'->0,payload->'items'->0)));
 RAISE EXCEPTION 'Duplicate snapshot accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 receipt:=public.scoring_review_action(actor,'create',NULL,NULL,payload);
 b:=(receipt->>'batch_id')::uuid;
 INSERT INTO pg_temp.day20_refs(batch) VALUES(b);
 BEGIN PERFORM public.scoring_review_action(actor,'start',b,NULL,'{}'); RAISE EXCEPTION 'Unassigned batch started'; EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL; END;
END $$;
RESET ROLE;
UPDATE day20_refs SET item1=(SELECT id FROM public.scoring_review_items WHERE batch_id=day20_refs.batch ORDER BY id LIMIT 1),
 item2=(SELECT id FROM public.scoring_review_items WHERE batch_id=day20_refs.batch ORDER BY id DESC LIMIT 1);
SET LOCAL ROLE service_role;
DO $$ DECLARE actor uuid:='d2000020-0000-4000-8000-000000000001'; r record; BEGIN
 SELECT * INTO r FROM pg_temp.day20_refs;
 BEGIN PERFORM public.scoring_review_action('d2000020-0000-4000-8000-000000000002','assign',NULL,r.item1,jsonb_build_object('reviewer_id',actor)); RAISE EXCEPTION 'Other owner assigned'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM public.scoring_review_action(actor,'assign',NULL,r.item1,jsonb_build_object('reviewer_id',actor));
 PERFORM public.scoring_review_action(actor,'assign',NULL,r.item2,jsonb_build_object('reviewer_id',actor));
 PERFORM public.scoring_review_action(actor,'start',r.batch,NULL,'{}');
 BEGIN PERFORM public.scoring_review_action(actor,'finalize',r.batch,NULL,'{}'); RAISE EXCEPTION 'Incomplete review finalized'; EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL; END;
 BEGIN PERFORM public.scoring_review_action('d2000020-0000-4000-8000-000000000002','feedback',NULL,r.item1,'{}'); RAISE EXCEPTION 'Unassigned reviewer wrote'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM public.scoring_review_action(actor,'feedback',NULL,r.item1,'{"expected_revision":0,"correctness":"incorrect","explanation_quality":"clear","coverage_assessment":"appropriate","issue_codes":["FORMULA_MISMATCH"],"comment":"Synthetic blocking issue"}');
 BEGIN PERFORM public.scoring_review_action(actor,'feedback',NULL,r.item1,'{"expected_revision":0}'); RAISE EXCEPTION 'Stale revision accepted'; EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL; END;
END $$;
RESET ROLE;
DO $$ DECLARE s jsonb; BEGIN
 s:=private.scoring_review_summary((SELECT batch FROM day20_refs));
 IF s->>'completion_rate'<>'50.00' OR (s->>'blocking')::integer<>1 OR (s->>'can_finalize')::boolean THEN RAISE EXCEPTION 'Wrong partial metrics: %',s; END IF;
END $$;
-- Move synthetic timestamps only to exercise rate-limited revisions without waiting.
UPDATE public.scoring_review_feedback SET created_at=now()-interval '1 minute' WHERE review_item_id IN(SELECT item1 FROM day20_refs);
SET LOCAL ROLE service_role;
SELECT public.scoring_review_action('d2000020-0000-4000-8000-000000000001','feedback',NULL,(SELECT item1 FROM pg_temp.day20_refs),
 '{"expected_revision":1,"correctness":"correct","explanation_quality":"clear","coverage_assessment":"appropriate","issue_codes":[],"comment":"Synthetic correction"}');
RESET ROLE;
UPDATE public.scoring_review_feedback SET created_at=now()-interval '1 minute' WHERE review_item_id IN(SELECT item1 FROM day20_refs);
SET LOCAL ROLE service_role;
SELECT public.scoring_review_action('d2000020-0000-4000-8000-000000000001','feedback',NULL,(SELECT item2 FROM pg_temp.day20_refs),
 '{"expected_revision":0,"correctness":"uncertain","explanation_quality":"needs_improvement","coverage_assessment":"uncertain","issue_codes":["STALE_SNAPSHOT","PROVENANCE_MISSING"],"comment":"Synthetic historical context"}');
RESET ROLE;
DO $$ DECLARE s jsonb; BEGIN
 s:=private.scoring_review_summary((SELECT batch FROM day20_refs));
 IF (s->>'reviewed')::integer<>2 OR (s->>'correctness_agreement')::numeric<>100 OR (s->>'uncertain')::integer<>1
 OR (s->>'explanation_issue_rate')::numeric<>50 OR (s->>'coverage_issue_rate')::numeric<>0
 OR (s->>'coverage_uncertain')::integer<>1 OR NOT (s->>'can_finalize')::boolean THEN RAISE EXCEPTION 'Wrong final metrics: %',s; END IF;
 IF (SELECT count(*) FROM public.scoring_review_feedback WHERE review_item_id=(SELECT item1 FROM day20_refs))<>2 THEN RAISE EXCEPTION 'Feedback revision overwritten'; END IF;
 IF private.scoring_review_summary(gen_random_uuid())->'completion_rate' IS DISTINCT FROM 'null'::jsonb THEN RAISE EXCEPTION 'Zero denominator not null'; END IF;
END $$;
-- Completed reviews with an unresolved calculation defect cannot finalize.
UPDATE public.scoring_review_feedback SET created_at=now()-interval '1 minute'
 WHERE review_item_id IN(SELECT item1 FROM day20_refs UNION ALL SELECT item2 FROM day20_refs);
SET LOCAL ROLE service_role;
SELECT public.scoring_review_action('d2000020-0000-4000-8000-000000000001','feedback',NULL,(SELECT item1 FROM pg_temp.day20_refs),
 '{"expected_revision":2,"correctness":"incorrect","explanation_quality":"clear","coverage_assessment":"appropriate","issue_codes":["FORMULA_MISMATCH"],"comment":"Synthetic blocking regression"}');
DO $$ BEGIN
 BEGIN PERFORM public.scoring_review_action('d2000020-0000-4000-8000-000000000001','finalize',(SELECT batch FROM pg_temp.day20_refs),NULL,'{}');
 RAISE EXCEPTION 'Blocking issue finalized'; EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL; END;
END $$;
RESET ROLE;
UPDATE public.scoring_review_feedback SET created_at=now()-interval '1 minute'
 WHERE review_item_id IN(SELECT item1 FROM day20_refs);
SET LOCAL ROLE service_role;
SELECT public.scoring_review_action('d2000020-0000-4000-8000-000000000001','feedback',NULL,(SELECT item1 FROM pg_temp.day20_refs),
 '{"expected_revision":3,"correctness":"correct","explanation_quality":"clear","coverage_assessment":"appropriate","issue_codes":[],"comment":"Synthetic issue resolved"}');
RESET ROLE;
-- Inject evidence failure inside a subtransaction and prove no partial finalization.
CREATE FUNCTION pg_temp.day20_fail_evidence() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Synthetic evidence failure' USING ERRCODE='P0020'; END; $$;
CREATE TRIGGER day20_fail_evidence BEFORE INSERT ON public.scoring_review_evidence FOR EACH ROW EXECUTE FUNCTION pg_temp.day20_fail_evidence();
SET LOCAL ROLE service_role;
DO $$ BEGIN
 BEGIN PERFORM public.scoring_review_action('d2000020-0000-4000-8000-000000000001','finalize',(SELECT batch FROM pg_temp.day20_refs),NULL,'{}');
 RAISE EXCEPTION 'Evidence failure ignored'; EXCEPTION WHEN SQLSTATE 'P0020' THEN NULL; END;
END $$;
RESET ROLE;
DROP TRIGGER day20_fail_evidence ON public.scoring_review_evidence;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.scoring_review_evidence WHERE batch_id=(SELECT batch FROM day20_refs))
 OR (SELECT status FROM public.scoring_review_batches WHERE id=(SELECT batch FROM day20_refs))<>'in_review' THEN RAISE EXCEPTION 'Partial finalization'; END IF;
END $$;
SET LOCAL ROLE service_role;
SELECT public.scoring_review_action('d2000020-0000-4000-8000-000000000001','finalize',(SELECT batch FROM pg_temp.day20_refs),NULL,'{}');
DO $$ BEGIN
 BEGIN PERFORM public.scoring_review_action('d2000020-0000-4000-8000-000000000001','finalize',(SELECT batch FROM pg_temp.day20_refs),NULL,'{}'); RAISE EXCEPTION 'Repeated finalization accepted'; EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL; END;
 BEGIN PERFORM public.scoring_review_action('d2000020-0000-4000-8000-000000000001','feedback',NULL,(SELECT item1 FROM pg_temp.day20_refs),'{}'); RAISE EXCEPTION 'Finalized feedback edited'; EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL; END;
END $$;
RESET ROLE;
DO $$ DECLARE e public.scoring_review_evidence; BEGIN
 SELECT * INTO e FROM public.scoring_review_evidence WHERE batch_id=(SELECT batch FROM day20_refs);
 IF e.manifest_sha256<>encode(sha256(convert_to(e.canonical_manifest,'UTF8')),'hex') OR e.manifest<>e.canonical_manifest::jsonb THEN RAISE EXCEPTION 'Manifest digest mismatch'; END IF;
 IF (e.manifest->'items'->0->>'source_kind')<>'synthetic' OR e.manifest::text ~ '(signed_url|report_images|confidence)' THEN RAISE EXCEPTION 'Invalid source provenance'; END IF;
 IF EXISTS(SELECT 1 FROM public.accessibility_features WHERE facility_id='d2000020-0000-4000-8000-000000000004')
 OR EXISTS(SELECT 1 FROM public.accessibility_reports WHERE facility_id='d2000020-0000-4000-8000-000000000004')
 OR EXISTS(SELECT 1 FROM public.accessibility_ratings WHERE facility_id='d2000020-0000-4000-8000-000000000004')
 OR (SELECT count(*) FROM public.accessibility_score_snapshots WHERE facility_id='d2000020-0000-4000-8000-000000000004')<>2 THEN RAISE EXCEPTION 'Review changed source data'; END IF;
END $$;
SET LOCAL ROLE service_role;
DO $$ DECLARE receipt jsonb; bid uuid; BEGIN
 receipt:=public.scoring_review_action('d2000020-0000-4000-8000-000000000002','create',NULL,NULL,
 '{"title":"Cancelled synthetic batch","protocol_version":"review-1.0.0","scoring_model_version":"demo-1.0.0","selection_seed":"cancel-test","selection_manifest":{},"items":[{"score_snapshot_id":"d2000020-0000-4000-8000-000000000005","stratum_codes":["UNKNOWN"],"source_kind":"synthetic"}]}');
 bid:=(receipt->>'batch_id')::uuid;
 PERFORM public.scoring_review_action('d2000020-0000-4000-8000-000000000002','cancel',bid,NULL,'{}');
 BEGIN PERFORM public.scoring_review_action('d2000020-0000-4000-8000-000000000002','finalize',bid,NULL,'{}');
 RAISE EXCEPTION 'Cancelled batch finalized'; EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL; END;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub','d2000020-0000-4000-8000-000000000003',true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.scoring_review_batches) OR EXISTS(SELECT 1 FROM public.scoring_review_evidence) THEN RAISE EXCEPTION 'Member read reviews'; END IF;
 BEGIN PERFORM public.scoring_review_action(NULL,NULL,NULL,NULL,NULL); RAISE EXCEPTION 'Client called privileged write'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub','d2000020-0000-4000-8000-000000000002',true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.scoring_review_items WHERE batch_id IN(SELECT id FROM public.scoring_review_batches WHERE title='Synthetic review')) THEN RAISE EXCEPTION 'Unassigned admin read items'; END IF;
 BEGIN UPDATE public.scoring_review_evidence SET manifest='{}'; RAISE EXCEPTION 'Evidence mutable'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN DELETE FROM public.scoring_review_evidence; RAISE EXCEPTION 'Evidence deletable'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
-- Remediation source is the exact nonblocking feedback frozen by Day 20.
CREATE TEMP TABLE day21_refs(case_id uuid, evidence_id uuid, source_feedback uuid, frozen jsonb, metrics_before jsonb);
GRANT ALL ON day21_refs TO service_role;
INSERT INTO day21_refs(source_feedback,frozen,metrics_before)
 SELECT f.id,e.manifest,public.remediation_metrics() FROM public.scoring_review_feedback f
 JOIN day20_refs r ON f.review_item_id=r.item2
 JOIN public.scoring_review_evidence e ON e.batch_id=r.batch ORDER BY f.revision DESC LIMIT 1;
CREATE FUNCTION pg_temp.day21_fail_event() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW.details->>'reason'='Synthetic rollback' THEN RAISE EXCEPTION 'Synthetic event failure' USING ERRCODE='P0021'; END IF;
 RETURN NEW; END $$;
CREATE TRIGGER day21_fail_event BEFORE INSERT ON public.remediation_events FOR EACH ROW EXECUTE FUNCTION pg_temp.day21_fail_event();
-- An unfinalized batch cannot be used, even if an evidence row is present.
UPDATE public.scoring_review_batches SET status='in_review' WHERE id=(SELECT batch FROM day20_refs);
SET LOCAL ROLE service_role;
DO $$ DECLARE f uuid; BEGIN
 SELECT source_feedback INTO f FROM pg_temp.day21_refs;
 BEGIN PERFORM public.remediation_action('d2000020-0000-4000-8000-000000000001','create',NULL,jsonb_build_object('source_feedback_id',f,'source_issue_code','STALE_SNAPSHOT','title','Synthetic remediation','description','Synthetic issue','severity','medium','priority','p2'));
 RAISE EXCEPTION 'Unfinalized source accepted'; EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL; END;
END $$;
RESET ROLE;
UPDATE public.scoring_review_batches SET status='finalized' WHERE id=(SELECT batch FROM day20_refs);
SET LOCAL ROLE service_role;
DO $$ DECLARE f uuid; c uuid; v integer:=1; result jsonb; e uuid; owner uuid:='d2000020-0000-4000-8000-000000000001'; validator uuid:='d2000020-0000-4000-8000-000000000002'; payload jsonb; BEGIN
 SELECT source_feedback INTO f FROM pg_temp.day21_refs;
 payload:=jsonb_build_object('source_feedback_id',f,'source_issue_code','STALE_SNAPSHOT','title','Synthetic remediation','description','Synthetic issue','severity','medium','priority','p2');
 result:=public.remediation_action(owner,'create',NULL,payload);c:=(result->>'case_id')::uuid;
 UPDATE pg_temp.day21_refs SET case_id=c;
 BEGIN PERFORM public.remediation_action(owner,'priority',c,'{"expected_version":1,"priority":"p1","reason":"Synthetic rollback"}');
 RAISE EXCEPTION 'Event failure did not abort mutation'; EXCEPTION WHEN SQLSTATE 'P0021' THEN NULL; END;

 BEGIN PERFORM public.remediation_action(owner,'create',NULL,payload); RAISE EXCEPTION 'Duplicate source created'; EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL; END;
 BEGIN PERFORM public.remediation_action(owner,'create',NULL,payload||'{"source_issue_code":"OTHER"}'); RAISE EXCEPTION 'Unrelated issue accepted'; EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL; END;
 BEGIN PERFORM public.remediation_action(owner,'start',c,'{"expected_version":1}'); RAISE EXCEPTION 'Unassigned start accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 result:=public.remediation_action(owner,'assign',c,jsonb_build_object('expected_version',v,'owner_id',owner));v:=(result->>'version')::integer;
 BEGIN PERFORM public.remediation_action(owner,'assign',c,jsonb_build_object('expected_version',1,'owner_id',validator)); RAISE EXCEPTION 'Stale assignment accepted'; EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL; END;
 result:=public.remediation_action(owner,'start',c,jsonb_build_object('expected_version',v));v:=(result->>'version')::integer;
 BEGIN PERFORM public.remediation_action(validator,'evidence',c,jsonb_build_object('expected_version',v)); RAISE EXCEPTION 'Nonowner evidence accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.remediation_action(owner,'submit',c,jsonb_build_object('expected_version',v,'evidence_ids','[]'::jsonb,'resolution_summary','No evidence')); RAISE EXCEPTION 'Empty resolution accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 result:=public.remediation_action(owner,'evidence',c,jsonb_build_object('expected_version',v,'evidence_type','test_result','reference','test:day21-synthetic','description','Synthetic test result'));
 v:=(result->>'version')::integer;e:=(result->>'evidence_id')::uuid;
 UPDATE pg_temp.day21_refs SET evidence_id=e;
 result:=public.remediation_action(owner,'submit',c,jsonb_build_object('expected_version',v,'evidence_ids',jsonb_build_array(e),'resolution_summary','Synthetic resolution attempt one'));v:=(result->>'version')::integer;
 BEGIN PERFORM public.remediation_action(owner,'validate',c,jsonb_build_object('expected_version',v,'resolution_version',1,'decision','accepted','reason','Self approval')); RAISE EXCEPTION 'Self-validation accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 result:=public.remediation_action(validator,'validate',c,jsonb_build_object('expected_version',v,'resolution_version',1,'decision','rejected','reason','Synthetic follow-up failed'));v:=(result->>'version')::integer;
 IF result->>'status'<>'reopened' THEN RAISE EXCEPTION 'Rejected case did not reopen'; END IF;
 result:=public.remediation_action(owner,'start',c,jsonb_build_object('expected_version',v));v:=(result->>'version')::integer;
 result:=public.remediation_action(owner,'submit',c,jsonb_build_object('expected_version',v,'evidence_ids',jsonb_build_array(e),'resolution_summary','Synthetic resolution attempt two'));v:=(result->>'version')::integer;
 IF (result->>'resolution_version')::integer<>2 THEN RAISE EXCEPTION 'Attempt overwritten'; END IF;
 BEGIN PERFORM public.remediation_action(validator,'validate',c,jsonb_build_object('expected_version',v,'resolution_version',1,'decision','accepted','reason','Wrong attempt')); RAISE EXCEPTION 'Stale attempt accepted'; EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL; END;
 result:=public.remediation_action(validator,'validate',c,jsonb_build_object('expected_version',v,'resolution_version',2,'decision','accepted','reason','Synthetic independent validation passed'));v:=(result->>'version')::integer;
 IF result->>'status'<>'resolved' THEN RAISE EXCEPTION 'Independent validation failed'; END IF;
 BEGIN PERFORM public.remediation_action(owner,'priority',c,jsonb_build_object('expected_version',v,'priority','p0','reason','Edit terminal')); RAISE EXCEPTION 'Terminal case changed'; EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL; END;
 result:=public.remediation_action(owner,'create',NULL,payload||'{"source_issue_code":"PROVENANCE_MISSING","title":"Dismissal fixture"}');
 c:=(result->>'case_id')::uuid;
 PERFORM public.remediation_action(owner,'dismiss',c,'{"expected_version":1,"reason":"Synthetic duplicate concern"}');
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub','d2000020-0000-4000-8000-000000000001',true);
DO $$ DECLARE m jsonb; original jsonb; BEGIN
 m:=public.remediation_metrics();
 SELECT metrics_before INTO original FROM day21_refs;
 IF (m->>'total')::integer<>(original->>'total')::integer+2
 OR (m->>'dismissed')::integer<>(original->>'dismissed')::integer+1
 OR (m->'resolution'->>'numerator')::integer<>(original->'resolution'->>'numerator')::integer+1
 OR (m->'resolution'->>'denominator')::integer<>(original->'resolution'->>'denominator')::integer+1
 OR (m->'reopen'->>'numerator')::integer<>(original->'reopen'->>'numerator')::integer+1
 OR (m->'reopen'->>'denominator')::integer<>(original->'reopen'->>'denominator')::integer+1
 OR (m->'validation_acceptance'->>'numerator')::integer<>(original->'validation_acceptance'->>'numerator')::integer+1
 OR (m->'validation_acceptance'->>'denominator')::integer<>(original->'validation_acceptance'->>'denominator')::integer+2 THEN RAISE EXCEPTION 'Wrong remediation metrics: %',m; END IF;
 IF (original->>'total')::integer=0 AND ((m->'resolution'->>'percent')::numeric<>100 OR (m->'reopen'->>'percent')::numeric<>100 OR (m->'validation_acceptance'->>'percent')::numeric<>50 OR original->'resolution'->'percent' IS DISTINCT FROM 'null'::jsonb) THEN RAISE EXCEPTION 'Incorrect empty-population metric arithmetic'; END IF;
 -- Metrics include existing user cases, so assert a fixture-only calculation below.
 IF (SELECT count(*) FROM public.remediation_cases WHERE source_feedback_id=(SELECT source_feedback FROM day21_refs))<>2
 OR (SELECT count(*) FROM public.remediation_resolution_attempts WHERE case_id=(SELECT case_id FROM day21_refs))<>2
 OR (SELECT count(*) FROM public.remediation_validations WHERE case_id=(SELECT case_id FROM day21_refs))<>2
 OR (SELECT count(DISTINCT case_id) FROM public.remediation_validations WHERE case_id=(SELECT case_id FROM day21_refs) AND decision='rejected')<>1 THEN RAISE EXCEPTION 'Metrics or attempts double-counted'; END IF;
 IF (SELECT manifest FROM public.scoring_review_evidence WHERE batch_id=(SELECT batch FROM day20_refs)) IS DISTINCT FROM (SELECT frozen FROM day21_refs) THEN RAISE EXCEPTION 'Remediation changed frozen review'; END IF;
 IF (SELECT count(*) FROM public.accessibility_score_snapshots WHERE facility_id='d2000020-0000-4000-8000-000000000004')<>2
 OR EXISTS(SELECT 1 FROM public.accessibility_reports WHERE facility_id='d2000020-0000-4000-8000-000000000004')
 OR EXISTS(SELECT 1 FROM public.accessibility_features WHERE facility_id='d2000020-0000-4000-8000-000000000004') THEN RAISE EXCEPTION 'Remediation changed source data'; END IF;
END $$;
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 BEGIN UPDATE public.remediation_events SET details='{}'; RAISE EXCEPTION 'History edited'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE public.remediation_evidence SET description='tampered'; RAISE EXCEPTION 'Evidence edited'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN DELETE FROM public.remediation_validations; RAISE EXCEPTION 'Validation deleted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.remediation_action(NULL,NULL,NULL,NULL); RAISE EXCEPTION 'Client called privileged action'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub','d2000020-0000-4000-8000-000000000003',true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.remediation_cases) OR EXISTS(SELECT 1 FROM public.remediation_evidence) THEN RAISE EXCEPTION 'Community read remediation'; END IF;
 BEGIN PERFORM public.remediation_metrics(); RAISE EXCEPTION 'Community read metrics'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;


-- Day22 synthetic episode, retained only within this rollback transaction.
RESET ROLE;
UPDATE public.remediation_cases SET status='reopened',priority='p0',created_at=statement_timestamp()-interval '13 hours' WHERE id=(SELECT case_id FROM day21_refs);
CREATE TEMP TABLE day22_before AS SELECT private.readiness_source() AS source;
DO $$ DECLARE actor uuid:='d2000020-0000-4000-8000-000000000001'; c uuid; e uuid; n integer; fp text; manifest jsonb; result jsonb; first_id text; original jsonb; BEGIN
 SELECT case_id INTO c FROM day21_refs;
 SELECT to_jsonb(x) INTO original FROM public.remediation_cases x WHERE id=c;
 PERFORM public.readiness_action(actor,'evaluate','{}');
 SELECT count(*) INTO n FROM public.remediation_escalation_events WHERE case_id=c;
 IF n<>2 THEN RAISE EXCEPTION 'Expected warning and critical, got %',n; END IF;
 PERFORM public.readiness_action(actor,'evaluate','{}');
 IF (SELECT count(*) FROM public.remediation_escalation_events WHERE case_id=c)<>2 THEN RAISE EXCEPTION 'Duplicate evaluation'; END IF;
 SELECT id INTO e FROM public.remediation_escalation_events WHERE case_id=c AND level='critical';
 PERFORM public.readiness_action(actor,'acknowledge',jsonb_build_object('event_id',e,'reason','Synthetic acknowledgment'));
 PERFORM public.readiness_action(actor,'acknowledge',jsonb_build_object('event_id',e,'reason','Repeated acknowledgment'));
 IF (SELECT count(*) FROM public.remediation_escalation_acknowledgments WHERE event_id=e)<>1 THEN RAISE EXCEPTION 'Duplicate acknowledgment'; END IF;
 IF original IS DISTINCT FROM (SELECT to_jsonb(x) FROM public.remediation_cases x WHERE id=c) THEN RAISE EXCEPTION 'Day22 changed case'; END IF;
 fp:=private.readiness_source()->>'fingerprint';
 manifest:=jsonb_build_object('policy_version','readiness-1.0.0','input_fingerprint',repeat('a',64),'source_fingerprint',fp,'status','blocked','deployment_allowed',false,'public_scoring_allowed',false,'blockers',jsonb_build_array('OWNER_ACCEPTANCE_PENDING'));
 result:=public.readiness_action(actor,'snapshot',jsonb_build_object('source_fingerprint',fp,'canonical_manifest',manifest::text));first_id:=result->>'id';
 result:=public.readiness_action(actor,'snapshot',jsonb_build_object('source_fingerprint',fp,'canonical_manifest',manifest::text));
 IF result->>'id'<>first_id THEN RAISE EXCEPTION 'Snapshot not idempotent'; END IF;
 IF encode(extensions.digest(convert_to(result->>'canonical_manifest','UTF8'),'sha256'),'hex')<>result->>'manifest_sha256' THEN RAISE EXCEPTION 'Bad snapshot hash'; END IF;
 BEGIN PERFORM public.readiness_action(actor,'snapshot',jsonb_build_object('source_fingerprint',repeat('0',64),'canonical_manifest',manifest::text));RAISE EXCEPTION 'Stale accepted';EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL; END;
 BEGIN PERFORM public.readiness_action('d2000020-0000-4000-8000-000000000003','evaluate','{}');RAISE EXCEPTION 'Member write accepted';EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF (SELECT source->'review_evidence' FROM day22_before) IS DISTINCT FROM (private.readiness_source()->'review_evidence') THEN RAISE EXCEPTION 'Review evidence changed'; END IF;
END $$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','d2000020-0000-4000-8000-000000000003',true);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.internal_readiness_snapshots) OR EXISTS(SELECT 1 FROM public.remediation_escalation_events) OR EXISTS(SELECT 1 FROM public.remediation_escalation_acknowledgments) THEN RAISE EXCEPTION 'Internal data leaked'; END IF;
 BEGIN PERFORM public.readiness_source();RAISE EXCEPTION 'Member read allowed';EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE public.internal_readiness_snapshots SET manifest='{}';RAISE EXCEPTION 'Snapshot editable';EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN DELETE FROM public.remediation_escalation_events;RAISE EXCEPTION 'Event deletable';EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
ROLLBACK;
SELECT 'Day22 analytics/readiness database regressions passed' AS result;
