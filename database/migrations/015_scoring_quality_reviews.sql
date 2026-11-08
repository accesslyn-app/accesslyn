BEGIN;
CREATE TABLE public.scoring_review_batches (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 200),
 protocol_version text NOT NULL CHECK(protocol_version='review-1.0.0'),
 scoring_model_version text NOT NULL CHECK(scoring_model_version='demo-1.0.0'),
 selection_seed text NOT NULL, selection_manifest jsonb NOT NULL,
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','in_review','finalized','cancelled')),
 created_by uuid NOT NULL REFERENCES public.profiles(id), created_at timestamptz NOT NULL DEFAULT now(),
 finalized_at timestamptz
);
CREATE TABLE public.scoring_review_items (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), batch_id uuid NOT NULL REFERENCES public.scoring_review_batches(id),
 score_snapshot_id uuid NOT NULL REFERENCES public.accessibility_score_snapshots(id),
 stratum_codes text[] NOT NULL, source_kind text NOT NULL CHECK(source_kind IN ('synthetic','authorized_facility')),
 assigned_reviewer_id uuid REFERENCES public.profiles(id),
 UNIQUE(batch_id,score_snapshot_id)
);
CREATE TABLE public.scoring_review_feedback (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), review_item_id uuid NOT NULL REFERENCES public.scoring_review_items(id),
 reviewer_id uuid NOT NULL REFERENCES public.profiles(id), revision integer NOT NULL CHECK(revision>0),
 correctness text NOT NULL CHECK(correctness IN ('correct','incorrect','uncertain')),
 explanation_quality text NOT NULL CHECK(explanation_quality IN ('clear','needs_improvement','unclear')),
 coverage_assessment text NOT NULL CHECK(coverage_assessment IN ('appropriate','inappropriate','uncertain')),
 issue_codes text[] NOT NULL, comment text NOT NULL CHECK(length(comment)<=2000),
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(review_item_id,revision)
);
CREATE TABLE public.scoring_review_evidence (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), batch_id uuid NOT NULL UNIQUE REFERENCES public.scoring_review_batches(id),
 evidence_version text NOT NULL CHECK(evidence_version='review-evidence-1.0.0'),
 manifest jsonb NOT NULL, canonical_manifest text NOT NULL, manifest_sha256 text NOT NULL CHECK(manifest_sha256 ~ '^[a-f0-9]{64}$'),
 finalized_by uuid NOT NULL REFERENCES public.profiles(id), finalized_at timestamptz NOT NULL,
 CHECK(manifest=canonical_manifest::jsonb),
 CHECK(manifest_sha256=encode(sha256(convert_to(canonical_manifest,'UTF8')),'hex'))
);
CREATE INDEX review_batch_order ON public.scoring_review_batches(created_at DESC,id DESC);
CREATE INDEX review_items_batch ON public.scoring_review_items(batch_id,id);
CREATE INDEX review_feedback_history ON public.scoring_review_feedback(review_item_id,revision DESC);
ALTER TABLE public.scoring_review_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scoring_review_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scoring_review_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scoring_review_evidence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.scoring_review_batches,public.scoring_review_items,public.scoring_review_feedback,public.scoring_review_evidence
 FROM PUBLIC,anon,authenticated,service_role,accesslyn_verification_worker;
GRANT SELECT ON public.scoring_review_batches,public.scoring_review_items,public.scoring_review_feedback,public.scoring_review_evidence TO authenticated;
CREATE POLICY review_batches_admin ON public.scoring_review_batches FOR SELECT TO authenticated USING((SELECT private.is_admin()));
CREATE POLICY review_items_assigned ON public.scoring_review_items FOR SELECT TO authenticated USING(
 (SELECT private.is_admin()) AND (assigned_reviewer_id=(SELECT auth.uid()) OR EXISTS(
 SELECT 1 FROM public.scoring_review_batches b WHERE b.id=batch_id AND b.created_by=(SELECT auth.uid()))));
CREATE POLICY review_feedback_assigned ON public.scoring_review_feedback FOR SELECT TO authenticated USING(
 (SELECT private.is_admin()) AND EXISTS(SELECT 1 FROM public.scoring_review_items i WHERE i.id=review_item_id));
CREATE POLICY review_evidence_admin ON public.scoring_review_evidence FOR SELECT TO authenticated USING((SELECT private.is_admin()));

CREATE FUNCTION private.scoring_review_summary(p_batch uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH latest AS (
 SELECT DISTINCT ON (f.review_item_id) f.* FROM public.scoring_review_feedback f
 JOIN public.scoring_review_items i ON i.id=f.review_item_id WHERE i.batch_id=p_batch
 ORDER BY f.review_item_id,f.revision DESC
 ), counts AS (
 SELECT count(*)::integer AS reviewed,
 count(*) FILTER(WHERE correctness='correct')::integer AS correct,
 count(*) FILTER(WHERE correctness='incorrect')::integer AS incorrect,
 count(*) FILTER(WHERE correctness='uncertain')::integer AS uncertain,
 count(*) FILTER(WHERE explanation_quality<>'clear')::integer AS explanation_issues,
 count(*) FILTER(WHERE coverage_assessment='inappropriate')::integer AS coverage_issues,
 count(*) FILTER(WHERE coverage_assessment='uncertain')::integer AS coverage_uncertain,
 count(*) FILTER(WHERE correctness='incorrect' OR coverage_assessment='inappropriate' OR explanation_quality='unclear'
 OR issue_codes && ARRAY['FORMULA_MISMATCH','COVERAGE_MISMATCH','INCORRECT_APPLICABILITY','MISLEADING_EXPLANATION','UI_DISPLAY_MISMATCH'])::integer AS blocking
 FROM latest
 ), assigned AS (SELECT count(*)::integer AS total,count(assigned_reviewer_id)::integer AS assigned FROM public.scoring_review_items WHERE batch_id=p_batch)
 SELECT jsonb_build_object('total',total,'assigned',assigned,'reviewed',reviewed,'correct',correct,'incorrect',incorrect,
 'uncertain',uncertain,'explanation_issues',explanation_issues,'coverage_issues',coverage_issues,'coverage_uncertain',coverage_uncertain,
 'blocking',blocking,'completion_rate',round(100.0*reviewed/nullif(assigned,0),2),
 'correctness_agreement',round(100.0*correct/nullif(correct+incorrect,0),2),
 'explanation_issue_rate',round(100.0*explanation_issues/nullif(reviewed,0),2),
 'coverage_issue_rate',round(100.0*coverage_issues/nullif(reviewed,0),2),
 'can_finalize',total>0 AND total=assigned AND total=reviewed AND blocking=0)
 FROM counts CROSS JOIN assigned;
$$;
REVOKE ALL ON FUNCTION private.scoring_review_summary(uuid) FROM PUBLIC,anon,authenticated,service_role,accesslyn_verification_worker;
CREATE FUNCTION public.scoring_review_summary(p_batch uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT private.is_admin() THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.scoring_review_batches WHERE id=p_batch) THEN RAISE EXCEPTION 'Batch not found' USING ERRCODE='PT404'; END IF;
 RETURN private.scoring_review_summary(p_batch);
END; $$;
REVOKE ALL ON FUNCTION public.scoring_review_summary(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.scoring_review_summary(uuid) TO authenticated;

CREATE FUNCTION public.scoring_review_action(p_actor uuid,p_action text,p_batch uuid,p_item uuid,p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE b public.scoring_review_batches; i public.scoring_review_items; f public.scoring_review_feedback;
 entry jsonb; sid uuid; revision integer; reviewer uuid; codes text[]; summary jsonb; manifest jsonb; canonical text;
 final_time timestamptz; evidence public.scoring_review_evidence; selected_ids uuid[];
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_actor AND role='admin') THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 IF p_action='create' THEN
  IF p_payload->>'protocol_version' IS DISTINCT FROM 'review-1.0.0' OR p_payload->>'scoring_model_version' IS DISTINCT FROM 'demo-1.0.0'
  OR coalesce(length(trim(p_payload->>'title')),0) NOT BETWEEN 1 AND 200
  OR coalesce(length(p_payload->>'selection_seed'),0) NOT BETWEEN 1 AND 100
  OR jsonb_typeof(p_payload->'items') IS DISTINCT FROM 'array' OR jsonb_array_length(p_payload->'items') NOT BETWEEN 1 AND 20 THEN
   RAISE EXCEPTION 'Invalid batch' USING ERRCODE='22023'; END IF;
  SELECT array_agg((e->>'score_snapshot_id')::uuid) INTO selected_ids FROM jsonb_array_elements(p_payload->'items') e;
  IF cardinality(selected_ids)<>(SELECT count(DISTINCT v) FROM unnest(selected_ids) v) THEN RAISE EXCEPTION 'Duplicate snapshot' USING ERRCODE='22023'; END IF;
  IF EXISTS(SELECT 1 FROM unnest(selected_ids) v WHERE NOT EXISTS(SELECT 1 FROM public.accessibility_score_snapshots s WHERE s.id=v AND s.scoring_model_version='demo-1.0.0')) THEN
   RAISE EXCEPTION 'Unknown score snapshot' USING ERRCODE='PT404'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('review-create:'||p_actor::text,0));
  IF EXISTS(SELECT 1 FROM public.scoring_review_batches WHERE created_by=p_actor AND created_at>clock_timestamp()-interval '3 seconds') THEN
   RAISE EXCEPTION 'Wait before creating another batch' USING ERRCODE='PT429'; END IF;
  INSERT INTO public.scoring_review_batches(title,protocol_version,scoring_model_version,selection_seed,selection_manifest,created_by)
  VALUES(trim(p_payload->>'title'),'review-1.0.0','demo-1.0.0',p_payload->>'selection_seed',p_payload->'selection_manifest',p_actor) RETURNING * INTO b;
  FOR entry IN SELECT * FROM jsonb_array_elements(p_payload->'items') LOOP
   INSERT INTO public.scoring_review_items(batch_id,score_snapshot_id,stratum_codes,source_kind)
   VALUES(b.id,(entry->>'score_snapshot_id')::uuid,ARRAY(SELECT jsonb_array_elements_text(entry->'stratum_codes')),entry->>'source_kind');
  END LOOP;
 ELSE
  IF p_item IS NOT NULL THEN
   SELECT * INTO i FROM public.scoring_review_items WHERE id=p_item;
   IF NOT FOUND THEN RAISE EXCEPTION 'Item not found' USING ERRCODE='PT404'; END IF;
   p_batch:=i.batch_id;
  END IF;
  SELECT * INTO b FROM public.scoring_review_batches WHERE id=p_batch FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Batch not found' USING ERRCODE='PT404'; END IF;
  -- Batch lock serializes assignment, feedback revisions and finalization.
  IF p_item IS NOT NULL THEN SELECT * INTO i FROM public.scoring_review_items WHERE id=p_item; END IF;
  IF b.status IN ('finalized','cancelled') THEN RAISE EXCEPTION 'Finalized review is immutable' USING ERRCODE='PT409'; END IF;
  IF p_action<>'feedback' AND b.created_by<>p_actor THEN RAISE EXCEPTION 'Batch owner required' USING ERRCODE='42501'; END IF;
  IF p_action='assign' THEN
   IF b.status<>'draft' THEN RAISE EXCEPTION 'Assign reviewers while draft' USING ERRCODE='PT409'; END IF;
   reviewer:=(p_payload->>'reviewer_id')::uuid;
   IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=reviewer AND role='admin') THEN RAISE EXCEPTION 'Administrator reviewer required' USING ERRCODE='22023'; END IF;
   UPDATE public.scoring_review_items SET assigned_reviewer_id=reviewer WHERE id=i.id RETURNING * INTO i;
  ELSIF p_action='cancel' THEN
   UPDATE public.scoring_review_batches SET status='cancelled' WHERE id=b.id RETURNING * INTO b;
  ELSIF p_action='start' THEN
   IF b.status<>'draft' OR EXISTS(SELECT 1 FROM public.scoring_review_items WHERE batch_id=b.id AND assigned_reviewer_id IS NULL) THEN
    RAISE EXCEPTION 'Assign every item before starting' USING ERRCODE='PT409'; END IF;
   UPDATE public.scoring_review_batches SET status='in_review' WHERE id=b.id RETURNING * INTO b;
  ELSIF p_action='feedback' THEN
   IF i.assigned_reviewer_id IS DISTINCT FROM p_actor THEN RAISE EXCEPTION 'Assigned reviewer required' USING ERRCODE='42501'; END IF;
   IF b.status<>'in_review' THEN RAISE EXCEPTION 'Batch is not in review' USING ERRCODE='PT409'; END IF;
   SELECT coalesce(max(fb.revision),0) INTO revision FROM public.scoring_review_feedback fb WHERE fb.review_item_id=i.id;
   IF (p_payload->>'expected_revision')::integer IS DISTINCT FROM revision THEN RAISE EXCEPTION 'Feedback revision changed' USING ERRCODE='PT409'; END IF;
   codes:=ARRAY(SELECT jsonb_array_elements_text(p_payload->'issue_codes'));
   IF codes <@ ARRAY['FORMULA_MISMATCH','COVERAGE_MISMATCH','MISSING_EXPLANATION','MISLEADING_EXPLANATION','INCORRECT_APPLICABILITY','STALE_SNAPSHOT','PROVENANCE_MISSING','UNSUPPORTED_RULE_HANDLING','INVALID_INPUT_HANDLING','UI_DISPLAY_MISMATCH','OTHER'] IS NOT TRUE
   OR (('OTHER'=ANY(codes) OR p_payload->>'correctness'='incorrect') AND length(trim(coalesce(p_payload->>'comment','')))=0) THEN
    RAISE EXCEPTION 'Comment or valid issue codes required' USING ERRCODE='22023'; END IF;
   PERFORM pg_advisory_xact_lock(hashtextextended('review-feedback:'||p_actor::text,0));
   IF EXISTS(SELECT 1 FROM public.scoring_review_feedback WHERE reviewer_id=p_actor AND created_at>clock_timestamp()-interval '1 second') THEN
    RAISE EXCEPTION 'Wait before submitting feedback again' USING ERRCODE='PT429'; END IF;
   INSERT INTO public.scoring_review_feedback(review_item_id,reviewer_id,revision,correctness,explanation_quality,coverage_assessment,issue_codes,comment)
   VALUES(i.id,p_actor,revision+1,p_payload->>'correctness',p_payload->>'explanation_quality',p_payload->>'coverage_assessment',codes,trim(coalesce(p_payload->>'comment',''))) RETURNING * INTO f;
  ELSIF p_action='finalize' THEN
   summary:=private.scoring_review_summary(b.id);
   IF b.status<>'in_review' OR NOT (summary->>'can_finalize')::boolean THEN RAISE EXCEPTION 'Reviews incomplete or blocking issues remain' USING ERRCODE='PT409'; END IF;
   PERFORM pg_advisory_xact_lock(hashtextextended('review-finalize:'||p_actor::text,0));
   IF EXISTS(SELECT 1 FROM public.scoring_review_evidence WHERE finalized_by=p_actor AND finalized_at>clock_timestamp()-interval '1 second') THEN
    RAISE EXCEPTION 'Wait before finalizing again' USING ERRCODE='PT429'; END IF;
   final_time:=clock_timestamp();
   SELECT jsonb_build_object('evidence_version','review-evidence-1.0.0','batch_id',b.id,'protocol_version',b.protocol_version,
    'scoring_model_version',b.scoring_model_version,'selection_seed',b.selection_seed,'selection_manifest',b.selection_manifest,
    'finalized_by',p_actor,'finalized_at',to_char(final_time AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'metrics',summary,'limitations',jsonb_build_array('Internal demonstration only; not legal certification.','Single assigned reviewer per item; no independent inter-rater agreement.','Synthetic cases do not establish real-world accessibility accuracy.'),
    'items',jsonb_agg(jsonb_build_object('item_id',ri.id,'stratum_codes',ri.stratum_codes,'source_kind',ri.source_kind,
      'snapshot_id',s.id,'input_fingerprint',s.input_fingerprint,'result',s.result,'published_input',s.input_snapshot,
      'stale_at_finalization',s.source_version IS DISTINCT FROM private.scoring_evidence(s.facility_id)->>'source_version',
      'feedback',to_jsonb(latest)) ORDER BY ri.id))
   INTO manifest FROM public.scoring_review_items ri JOIN public.accessibility_score_snapshots s ON s.id=ri.score_snapshot_id
   JOIN LATERAL(SELECT * FROM public.scoring_review_feedback fb WHERE fb.review_item_id=ri.id ORDER BY fb.revision DESC LIMIT 1) latest ON true
   WHERE ri.batch_id=b.id;
   canonical:=manifest::text;
   INSERT INTO public.scoring_review_evidence(batch_id,evidence_version,manifest,canonical_manifest,manifest_sha256,finalized_by,finalized_at)
   VALUES(b.id,'review-evidence-1.0.0',manifest,canonical,encode(sha256(convert_to(canonical,'UTF8')),'hex'),p_actor,final_time) RETURNING * INTO evidence;
   UPDATE public.scoring_review_batches SET status='finalized',finalized_at=final_time WHERE id=b.id RETURNING * INTO b;
  ELSE RAISE EXCEPTION 'Unknown review action' USING ERRCODE='22023'; END IF;
 END IF;
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,details)
 VALUES(p_actor,'scoring_review_'||p_action,'scoring_review_batches',b.id,jsonb_strip_nulls(jsonb_build_object('item_id',i.id,'feedback_id',f.id,'reviewer_id',reviewer,'evidence_id',evidence.id)));
 RETURN jsonb_build_object('batch_id',b.id,'item_id',i.id,'feedback_id',f.id,'revision',f.revision,'evidence_id',evidence.id);
END; $$;
REVOKE ALL ON FUNCTION public.scoring_review_action(uuid,text,uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role,accesslyn_verification_worker;
GRANT EXECUTE ON FUNCTION public.scoring_review_action(uuid,text,uuid,uuid,jsonb) TO service_role;
CREATE FUNCTION public.scoring_review_candidates() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE rows jsonb;
BEGIN
 IF NOT private.is_admin() THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(population) ORDER BY population.id),'[]'::jsonb) INTO rows FROM (
 SELECT s.id,s.facility_id,s.calculated_at,s.result,
 s.source_version IS DISTINCT FROM private.scoring_evidence(s.facility_id)->>'source_version' AS stale,
 EXISTS(SELECT 1 FROM public.accessibility_score_snapshots newer WHERE newer.facility_id=s.facility_id
 AND (newer.calculated_at,newer.id)>(s.calculated_at,s.id)) AS historical
 FROM public.accessibility_score_snapshots s JOIN public.facilities f ON f.id=s.facility_id
 WHERE s.scoring_model_version='demo-1.0.0' AND f.status='verified' ORDER BY s.id LIMIT 200
 ) population;
 RETURN rows;
END; $$;
REVOKE ALL ON FUNCTION public.scoring_review_candidates() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.scoring_review_candidates() TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
