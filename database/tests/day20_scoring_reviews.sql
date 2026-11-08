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
 '{"expected_revision":0,"correctness":"uncertain","explanation_quality":"needs_improvement","coverage_assessment":"uncertain","issue_codes":["STALE_SNAPSHOT"],"comment":"Synthetic historical context"}');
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
ROLLBACK;
SELECT 'Day 20 review metrics, revisions, atomic evidence, RLS and isolation passed' AS result;
