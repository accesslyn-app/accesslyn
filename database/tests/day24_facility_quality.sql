-- Synthetic bounded quality run, no real data changes persist.
BEGIN;
INSERT INTO auth.users(id,email) VALUES('d2400024-0000-4000-8000-000000000001','day24-admin@example.invalid'),('d2400024-0000-4000-8000-000000000002','day24-member@example.invalid');
UPDATE public.profiles SET role='admin' WHERE id='d2400024-0000-4000-8000-000000000001';
INSERT INTO public.facilities(id,name,description,category,address,latitude,longitude,status) VALUES
('d2400024-0000-4000-8000-000000000003','Day24 synthetic clinic','Synthetic','clinic','Synthetic 12 Street',40.18,44.51,'pending'),
('d2400024-0000-4000-8000-000000000004','Day24 synthetic clinic','Synthetic','clinic','Synthetic 12 Street',40.18,44.51,'pending');
CREATE TEMP TABLE day24_refs(run_id uuid,finding_id uuid,facilities jsonb,score_count bigint,review_count bigint);
INSERT INTO day24_refs(facilities,score_count,review_count) SELECT private.facility_quality_source()->'facilities',(SELECT count(*) FROM public.accessibility_score_snapshots),(SELECT count(*) FROM public.scoring_review_evidence);
GRANT SELECT,UPDATE ON day24_refs TO service_role;
SET LOCAL ROLE service_role;
DO $$ DECLARE a uuid:='d2400024-0000-4000-8000-000000000001'; s jsonb;p jsonb;r jsonb;rid uuid;fid uuid;BEGIN
 -- Private source deliberately inaccessible to service caller; source snapshot supplied by test owner below.
 SELECT jsonb_build_object('facilities',facilities) INTO s FROM pg_temp.day24_refs;
 -- Fingerprint matches exact SQL source encoding.
 p:=jsonb_build_object('policy_version','facility-quality-1.0.0','source_fingerprint',encode(extensions.digest(convert_to((s->'facilities')::text,'UTF8'),'sha256'),'hex'),'input_fingerprint',repeat('a',64),'request_id','d2400024-0000-4000-8000-000000000005','evaluated_count',jsonb_array_length(s->'facilities'),'findings',jsonb_build_array(jsonb_build_object('facility_id','d2400024-0000-4000-8000-000000000003','candidate_facility_id','d2400024-0000-4000-8000-000000000004','rule_code','EXACT_DUPLICATE','severity','high','facility_version',1,'candidate_version',1,'explanation',jsonb_build_object('reason','Synthetic exact pair'))));
 r:=public.facility_quality_action(a,'run',NULL,p);rid:=(r->'run'->>'id')::uuid;
 IF r->>'created'<>'true' THEN RAISE EXCEPTION 'Run not created';END IF;
 r:=public.facility_quality_action(a,'run',NULL,p);
 IF r->>'created'<>'false' OR (r->'run'->>'id')::uuid<>rid THEN RAISE EXCEPTION 'Retry not stable';END IF;
 -- No direct table SELECT for service_role: obtain finding ID after role reset.
 UPDATE pg_temp.day24_refs SET run_id=rid;
 BEGIN PERFORM public.facility_quality_action(a,'run',NULL,p||jsonb_build_object('source_fingerprint',repeat('0',64)));RAISE EXCEPTION 'Stale accepted';EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL;END;
 BEGIN PERFORM public.facility_quality_action('d2400024-0000-4000-8000-000000000002','run',NULL,p);RAISE EXCEPTION 'Member accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN UPDATE public.facilities SET name='Bypass';RAISE EXCEPTION 'Direct DML allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
UPDATE day24_refs SET finding_id=(SELECT id FROM public.facility_quality_findings WHERE run_id=day24_refs.run_id LIMIT 1);
SET LOCAL ROLE service_role;
DO $$ DECLARE a uuid:='d2400024-0000-4000-8000-000000000001';f uuid;BEGIN
 SELECT finding_id INTO f FROM pg_temp.day24_refs;
 PERFORM public.facility_quality_action(a,'acknowledge',f,'{"expected_version":1,"reason":"Synthetic acknowledgment"}');
 PERFORM public.facility_quality_action(a,'dismiss',f,'{"expected_version":2,"reason":"Synthetic campus departments","confirmed":true}');
 BEGIN PERFORM public.facility_quality_action(a,'dismiss',f,'{"expected_version":2,"reason":"Concurrent stale decision","confirmed":true}');RAISE EXCEPTION 'Stale dismissal accepted';EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL;END;
END $$;
RESET ROLE;
DO $$ DECLARE f uuid;p jsonb;s jsonb;BEGIN
 SELECT finding_id INTO f FROM day24_refs;
 IF (SELECT status FROM public.facility_quality_findings WHERE id=f)<>'dismissed' THEN RAISE EXCEPTION 'Dismissal missing';END IF;
 IF (SELECT facilities FROM day24_refs) IS DISTINCT FROM (private.facility_quality_source()->'facilities') THEN RAISE EXCEPTION 'Quality changed directory';END IF;
 -- Explicit authorized correction uses Day23 RPC, not quality workflow.
 PERFORM public.manage_facility('d2400024-0000-4000-8000-000000000001','d2400024-0000-4000-8000-000000000004','{"name":"Day24 separate department","description":"Synthetic","category":"clinic","address":"Synthetic 12 Street","latitude":41,"longitude":45,"status":"pending","reason":"Synthetic correction","expected_version":1}');
 BEGIN PERFORM public.facility_quality_action('d2400024-0000-4000-8000-000000000001','acknowledge',f,'{"expected_version":3,"reason":"Stale facility review"}');RAISE EXCEPTION 'Changed facility decision accepted';EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL;END;
 s:=private.facility_quality_source();
 p:=jsonb_build_object('policy_version','facility-quality-1.0.0','source_fingerprint',s->>'fingerprint','input_fingerprint',repeat('b',64),'request_id','d2400024-0000-4000-8000-000000000006','evaluated_count',jsonb_array_length(s->'facilities'),'findings','[]'::jsonb,'expected_version',3,'reason','Synthetic re-evaluation after correction');
 PERFORM public.facility_quality_action('d2400024-0000-4000-8000-000000000001','reevaluate',f,p);
 IF (SELECT status FROM public.facility_quality_findings WHERE id=f)<>'superseded' THEN RAISE EXCEPTION 'Supersession missing';END IF;
 IF (SELECT count(*) FROM public.facility_quality_events WHERE finding_id=f)<>4 THEN RAISE EXCEPTION 'History missing';END IF;
 IF (SELECT score_count FROM day24_refs)<>(SELECT count(*) FROM public.accessibility_score_snapshots) OR (SELECT review_count FROM day24_refs)<>(SELECT count(*) FROM public.scoring_review_evidence) THEN RAISE EXCEPTION 'Immutable evidence changed';END IF;
 BEGIN INSERT INTO public.facility_quality_findings(run_id,facility_id,candidate_facility_id,rule_code,severity,facility_version,candidate_version,source_fingerprint,explanation) SELECT run_id,'d2400024-0000-4000-8000-000000000004','d2400024-0000-4000-8000-000000000003','POSSIBLE_DUPLICATE','medium',2,1,repeat('a',64),'{}' FROM day24_refs;RAISE EXCEPTION 'Reversed pair allowed';EXCEPTION WHEN check_violation THEN NULL;END;
END $$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','d2400024-0000-4000-8000-000000000002',true);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.facility_quality_runs) OR EXISTS(SELECT 1 FROM public.facility_quality_findings) OR EXISTS(SELECT 1 FROM public.facility_quality_events) THEN RAISE EXCEPTION 'Quality data leaked';END IF;
 IF EXISTS(SELECT 1 FROM public.facilities WHERE name LIKE 'Day24%') THEN RAISE EXCEPTION 'Hidden facility leaked';END IF;
 BEGIN PERFORM public.facility_quality_source();RAISE EXCEPTION 'Member source allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN DELETE FROM public.facility_quality_events;RAISE EXCEPTION 'History mutable';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
ROLLBACK;
SELECT 'Day24 quality lifecycle and security checks passed' AS result;
