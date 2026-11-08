BEGIN;
CREATE TABLE public.remediation_cases (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), source_batch_id uuid NOT NULL REFERENCES public.scoring_review_batches(id),
 source_review_item_id uuid NOT NULL REFERENCES public.scoring_review_items(id), source_feedback_id uuid NOT NULL REFERENCES public.scoring_review_feedback(id),
 source_issue_code text NOT NULL, source_evidence_id uuid NOT NULL REFERENCES public.scoring_review_evidence(id),
 title text NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 200), description text NOT NULL CHECK(length(trim(description)) BETWEEN 1 AND 2000),
 severity text NOT NULL CHECK(severity IN ('critical','high','medium','low')), priority text NOT NULL CHECK(priority IN ('p0','p1','p2','p3')),
 status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','assigned','in_progress','ready_for_validation','resolved','reopened','dismissed')),
 owner_id uuid REFERENCES public.profiles(id), created_by uuid NOT NULL REFERENCES public.profiles(id), version integer NOT NULL DEFAULT 1 CHECK(version>=1),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(source_feedback_id,source_issue_code)
);
CREATE TABLE public.remediation_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), case_id uuid NOT NULL REFERENCES public.remediation_cases(id), actor_id uuid NOT NULL REFERENCES public.profiles(id),
 event_type text NOT NULL, previous_status text, new_status text NOT NULL, details jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.remediation_evidence (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), case_id uuid NOT NULL REFERENCES public.remediation_cases(id), submitted_by uuid NOT NULL REFERENCES public.profiles(id),
 evidence_type text NOT NULL CHECK(evidence_type IN ('test_result','commit_reference','pull_request','documentation','manual_verification')),
 reference text NOT NULL CHECK(length(reference) BETWEEN 1 AND 300), description text NOT NULL CHECK(length(trim(description)) BETWEEN 1 AND 2000),
 content_sha256 text NOT NULL CHECK(content_sha256 ~ '^[a-f0-9]{64}$'), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.remediation_resolution_attempts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), case_id uuid NOT NULL REFERENCES public.remediation_cases(id), resolution_version integer NOT NULL CHECK(resolution_version>0),
 submitted_by uuid NOT NULL REFERENCES public.profiles(id), evidence_ids uuid[] NOT NULL CHECK(cardinality(evidence_ids)>0),
 resolution_summary text NOT NULL CHECK(length(trim(resolution_summary)) BETWEEN 1 AND 2000), created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(case_id,resolution_version)
);
CREATE TABLE public.remediation_validations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), case_id uuid NOT NULL REFERENCES public.remediation_cases(id),
 attempt_id uuid NOT NULL UNIQUE REFERENCES public.remediation_resolution_attempts(id), reviewer_id uuid NOT NULL REFERENCES public.profiles(id),
 decision text NOT NULL CHECK(decision IN ('accepted','rejected')), reason text NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 2000),
 resolution_version integer NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX remediation_work_queue ON public.remediation_cases(status,priority,owner_id,created_at DESC,id DESC);
CREATE INDEX remediation_source ON public.remediation_cases(source_review_item_id);
CREATE INDEX remediation_event_history ON public.remediation_events(case_id,created_at,id);
CREATE INDEX remediation_evidence_history ON public.remediation_evidence(case_id,created_at,id);
CREATE INDEX remediation_attempt_history ON public.remediation_resolution_attempts(case_id,resolution_version);
CREATE INDEX remediation_validation_history ON public.remediation_validations(case_id,resolution_version);
ALTER TABLE public.remediation_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.remediation_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.remediation_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.remediation_resolution_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.remediation_validations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.remediation_cases,public.remediation_events,public.remediation_evidence,public.remediation_resolution_attempts,public.remediation_validations
 FROM PUBLIC,anon,authenticated,service_role,accesslyn_verification_worker;
GRANT SELECT ON public.remediation_cases,public.remediation_events,public.remediation_evidence,public.remediation_resolution_attempts,public.remediation_validations TO authenticated;
CREATE POLICY remediation_admin_cases ON public.remediation_cases FOR SELECT TO authenticated USING((SELECT private.is_admin()));
CREATE POLICY remediation_admin_events ON public.remediation_events FOR SELECT TO authenticated USING((SELECT private.is_admin()));
CREATE POLICY remediation_admin_evidence ON public.remediation_evidence FOR SELECT TO authenticated USING((SELECT private.is_admin()));
CREATE POLICY remediation_admin_attempts ON public.remediation_resolution_attempts FOR SELECT TO authenticated USING((SELECT private.is_admin()));
CREATE POLICY remediation_admin_validations ON public.remediation_validations FOR SELECT TO authenticated USING((SELECT private.is_admin()));

CREATE FUNCTION public.remediation_action(p_actor uuid,p_action text,p_case uuid,p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c public.remediation_cases; before_status text; fb public.scoring_review_feedback; item public.scoring_review_items; source public.scoring_review_evidence;
 owner uuid; attempt public.remediation_resolution_attempts; evidence public.remediation_evidence; validation public.remediation_validations;
 event_details jsonb:='{}'; selected uuid[]; digest text; next_attempt integer; duplicate_count integer;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_actor AND role='admin') THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 IF p_action='create' THEN
  SELECT * INTO fb FROM public.scoring_review_feedback WHERE id=(p_payload->>'source_feedback_id')::uuid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Feedback not found' USING ERRCODE='PT404'; END IF;
  SELECT * INTO item FROM public.scoring_review_items WHERE id=fb.review_item_id;
  SELECT * INTO source FROM public.scoring_review_evidence WHERE batch_id=item.batch_id;
  IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM public.scoring_review_batches WHERE id=item.batch_id AND status='finalized')
   OR NOT (p_payload->>'source_issue_code'=ANY(fb.issue_codes))
   OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(source.manifest->'items') e WHERE e->>'item_id'=item.id::text AND e->'feedback'->>'id'=fb.id::text) THEN
   RAISE EXCEPTION 'Issue must match frozen feedback in finalized evidence' USING ERRCODE='PT409'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('remediation-source:'||fb.id::text||':'||(p_payload->>'source_issue_code'),0));
  IF EXISTS(SELECT 1 FROM public.remediation_cases WHERE source_feedback_id=fb.id AND source_issue_code=p_payload->>'source_issue_code') THEN RAISE EXCEPTION 'Case already exists' USING ERRCODE='PT409'; END IF;
  INSERT INTO public.remediation_cases(source_batch_id,source_review_item_id,source_feedback_id,source_issue_code,source_evidence_id,title,description,severity,priority,created_by)
  VALUES(item.batch_id,item.id,fb.id,p_payload->>'source_issue_code',source.id,trim(p_payload->>'title'),trim(p_payload->>'description'),p_payload->>'severity',p_payload->>'priority',p_actor) RETURNING * INTO c;
  event_details:=jsonb_build_object('source_feedback_id',fb.id,'source_issue_code',c.source_issue_code,'source_manifest_sha256',source.manifest_sha256);
 ELSE
  SELECT * INTO c FROM public.remediation_cases WHERE id=p_case FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Remediation not found' USING ERRCODE='PT404'; END IF;
  before_status:=c.status;
  IF (p_payload->>'expected_version')::integer IS DISTINCT FROM c.version THEN RAISE EXCEPTION 'Case version changed' USING ERRCODE='PT409'; END IF;
  IF c.status IN ('resolved','dismissed') THEN RAISE EXCEPTION 'Terminal case is immutable' USING ERRCODE='PT409'; END IF;
  IF p_action='assign' THEN
   IF c.status NOT IN ('open','assigned') THEN RAISE EXCEPTION 'Assign before work starts' USING ERRCODE='PT409'; END IF;
   owner:=(p_payload->>'owner_id')::uuid;
   IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=owner AND role='admin') THEN RAISE EXCEPTION 'Administrator owner required' USING ERRCODE='22023'; END IF;
   UPDATE public.remediation_cases SET owner_id=owner,status='assigned' WHERE id=c.id;
   event_details:=jsonb_build_object('previous_owner_id',c.owner_id,'owner_id',owner);
  ELSIF p_action='priority' THEN
   IF coalesce(length(trim(p_payload->>'reason')),0)=0 THEN RAISE EXCEPTION 'Priority reason required' USING ERRCODE='22023'; END IF;
   UPDATE public.remediation_cases SET priority=p_payload->>'priority' WHERE id=c.id;
   event_details:=jsonb_build_object('previous_priority',c.priority,'priority',p_payload->>'priority','reason',p_payload->>'reason');
  ELSIF p_action IN ('start','evidence','submit') THEN
   IF c.owner_id IS DISTINCT FROM p_actor THEN RAISE EXCEPTION 'Assigned owner required' USING ERRCODE='42501'; END IF;
   IF p_action='start' THEN
    IF c.status NOT IN ('assigned','reopened') THEN RAISE EXCEPTION 'Cannot start from current state' USING ERRCODE='PT409'; END IF;
    UPDATE public.remediation_cases SET status='in_progress' WHERE id=c.id;
   ELSIF p_action='evidence' THEN
    IF c.status<>'in_progress' THEN RAISE EXCEPTION 'Start work before adding evidence' USING ERRCODE='PT409'; END IF;
    -- References are repository identifiers, never URLs or private-file paths.
    IF p_payload->>'reference' !~ '^(commit:[a-f0-9]{40}|pr:[1-9][0-9]{0,7}|doc:docs/[A-Za-z0-9_/-]+[.]md|test:[A-Za-z0-9_./:-]{1,200}|manual:[A-Za-z0-9_-]{1,100})$'
       OR p_payload->>'reference' LIKE '%..%'
       OR split_part(p_payload->>'reference',':',1) IS DISTINCT FROM (CASE p_payload->>'evidence_type'
        WHEN 'test_result' THEN 'test' WHEN 'commit_reference' THEN 'commit' WHEN 'pull_request' THEN 'pr'
        WHEN 'documentation' THEN 'doc' WHEN 'manual_verification' THEN 'manual' END) THEN RAISE EXCEPTION 'Unsupported evidence reference' USING ERRCODE='22023'; END IF;
    digest:=encode(sha256(convert_to(jsonb_build_object('type',p_payload->>'evidence_type','reference',p_payload->>'reference','description',trim(p_payload->>'description'))::text,'UTF8')),'hex');
    INSERT INTO public.remediation_evidence(case_id,submitted_by,evidence_type,reference,description,content_sha256)
    VALUES(c.id,p_actor,p_payload->>'evidence_type',p_payload->>'reference',trim(p_payload->>'description'),digest) RETURNING * INTO evidence;
    event_details:=jsonb_build_object('evidence_id',evidence.id,'content_sha256',digest);
   ELSE
    IF c.status<>'in_progress' THEN RAISE EXCEPTION 'Cannot submit from current state' USING ERRCODE='PT409'; END IF;
    selected:=ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(p_payload->'evidence_ids'));
    SELECT count(DISTINCT v) INTO duplicate_count FROM unnest(selected) v;
    IF cardinality(selected) NOT BETWEEN 1 AND 20 OR duplicate_count<>cardinality(selected)
      OR EXISTS(SELECT 1 FROM unnest(selected) v WHERE NOT EXISTS(SELECT 1 FROM public.remediation_evidence e WHERE e.id=v AND e.case_id=c.id)) THEN
     RAISE EXCEPTION 'Valid case evidence required' USING ERRCODE='22023'; END IF;
    SELECT coalesce(max(resolution_version),0)+1 INTO next_attempt FROM public.remediation_resolution_attempts WHERE case_id=c.id;
    INSERT INTO public.remediation_resolution_attempts(case_id,resolution_version,submitted_by,evidence_ids,resolution_summary)
    VALUES(c.id,next_attempt,p_actor,selected,trim(p_payload->>'resolution_summary')) RETURNING * INTO attempt;
    UPDATE public.remediation_cases SET status='ready_for_validation' WHERE id=c.id;
    event_details:=jsonb_build_object('attempt_id',attempt.id,'resolution_version',next_attempt,'evidence_ids',selected);
   END IF;
  ELSIF p_action='validate' THEN
   IF c.status<>'ready_for_validation' THEN RAISE EXCEPTION 'Resolution is not ready' USING ERRCODE='PT409'; END IF;
   SELECT * INTO attempt FROM public.remediation_resolution_attempts WHERE case_id=c.id ORDER BY resolution_version DESC LIMIT 1;
   IF p_actor=c.owner_id OR p_actor=attempt.submitted_by THEN RAISE EXCEPTION 'Independent validator required' USING ERRCODE='42501'; END IF;
   IF (p_payload->>'resolution_version')::integer IS DISTINCT FROM attempt.resolution_version THEN RAISE EXCEPTION 'Resolution attempt changed' USING ERRCODE='PT409'; END IF;
   INSERT INTO public.remediation_validations(case_id,attempt_id,reviewer_id,decision,reason,resolution_version)
   VALUES(c.id,attempt.id,p_actor,p_payload->>'decision',trim(p_payload->>'reason'),attempt.resolution_version) RETURNING * INTO validation;
   UPDATE public.remediation_cases SET status=CASE WHEN validation.decision='accepted' THEN 'resolved' ELSE 'reopened' END WHERE id=c.id;
   event_details:=jsonb_build_object('validation_id',validation.id,'attempt_id',attempt.id,'resolution_version',attempt.resolution_version,'decision',validation.decision);
  ELSIF p_action='dismiss' THEN
   IF c.status NOT IN ('open','assigned') OR coalesce(length(trim(p_payload->>'reason')),0)=0 THEN RAISE EXCEPTION 'Dismissal needs reason and unstarted case' USING ERRCODE='PT409'; END IF;
   UPDATE public.remediation_cases SET status='dismissed' WHERE id=c.id;
   event_details:=jsonb_build_object('reason',trim(p_payload->>'reason'));
  ELSE RAISE EXCEPTION 'Unknown remediation action' USING ERRCODE='22023'; END IF;
  UPDATE public.remediation_cases SET version=version+1,updated_at=clock_timestamp() WHERE id=c.id RETURNING * INTO c;
 END IF;
 INSERT INTO public.remediation_events(case_id,actor_id,event_type,previous_status,new_status,details)
 VALUES(c.id,p_actor,p_action,before_status,c.status,event_details);
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,details)
 VALUES(p_actor,'remediation_'||p_action,'remediation_cases',c.id,jsonb_build_object('version',c.version,'status',c.status));
 RETURN jsonb_build_object('case_id',c.id,'version',c.version,'status',c.status,'evidence_id',evidence.id,'resolution_version',attempt.resolution_version);
END; $$;
REVOKE ALL ON FUNCTION public.remediation_action(uuid,text,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role,accesslyn_verification_worker;
GRANT EXECUTE ON FUNCTION public.remediation_action(uuid,text,uuid,jsonb) TO service_role;
CREATE FUNCTION public.remediation_metrics() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE output jsonb; BEGIN
 IF NOT private.is_admin() THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 WITH counts AS(SELECT count(*) AS total,count(*) FILTER(WHERE status='resolved') AS resolved,count(*) FILTER(WHERE status='dismissed') AS dismissed FROM public.remediation_cases),
 attempts AS(SELECT count(DISTINCT case_id) AS submitted FROM public.remediation_resolution_attempts),
 decisions AS(SELECT count(*) AS decided,count(*) FILTER(WHERE decision='accepted') AS accepted,count(DISTINCT case_id) FILTER(WHERE decision='rejected') AS reopened FROM public.remediation_validations)
 SELECT jsonb_build_object('total',total,'dismissed',dismissed,
 'status_counts',(SELECT coalesce(jsonb_object_agg(status,n),'{}') FROM(SELECT status,count(*) n FROM public.remediation_cases GROUP BY status) s),
 'priority_counts',(SELECT coalesce(jsonb_object_agg(priority,n),'{}') FROM(SELECT priority,count(*) n FROM public.remediation_cases GROUP BY priority) p),
 'resolution',jsonb_build_object('numerator',resolved,'denominator',total-dismissed,'percent',round(100.0*resolved/nullif(total-dismissed,0),2)),
 'reopen',jsonb_build_object('numerator',reopened,'denominator',submitted,'percent',round(100.0*reopened/nullif(submitted,0),2)),
 'validation_acceptance',jsonb_build_object('numerator',accepted,'denominator',decided,'percent',round(100.0*accepted/nullif(decided,0),2))) INTO output
 FROM counts CROSS JOIN attempts CROSS JOIN decisions;
 RETURN output;
END; $$;
REVOKE ALL ON FUNCTION public.remediation_metrics() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.remediation_metrics() TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
