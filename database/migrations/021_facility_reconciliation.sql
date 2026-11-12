BEGIN;

CREATE TABLE public.facility_reconciliation_cases (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 source_finding_id uuid NOT NULL REFERENCES public.facility_quality_findings(id),
 facility_id uuid NOT NULL REFERENCES public.facilities(id),
 candidate_facility_id uuid REFERENCES public.facilities(id),
 source_facility_version integer NOT NULL,
 source_candidate_version integer,
 status text NOT NULL DEFAULT 'open' CHECK(status IN (
  'open','investigating','proposed','needs_revision','approved','applied','verified','closed_distinct','rejected'
 )),
 priority text NOT NULL CHECK(priority IN ('P0','P1','P2','P3')),
 assigned_to uuid REFERENCES public.profiles(id),
 version integer NOT NULL DEFAULT 1,
 created_by uuid NOT NULL REFERENCES public.profiles(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX reconciliation_active_source ON public.facility_reconciliation_cases(source_finding_id)
 WHERE status NOT IN ('verified','closed_distinct','rejected');
CREATE INDEX reconciliation_queue ON public.facility_reconciliation_cases(status,priority,updated_at DESC,id);

CREATE TABLE public.facility_correction_proposals (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 case_id uuid NOT NULL REFERENCES public.facility_reconciliation_cases(id),
 revision integer NOT NULL CHECK(revision>0),
 proposed_by uuid NOT NULL REFERENCES public.profiles(id),
 proposed_changes jsonb NOT NULL,
 before_snapshot jsonb NOT NULL,
 reason text NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 1000),
 expected_facility_version integer NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(case_id,revision)
);

CREATE TABLE public.facility_reconciliation_evidence (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 case_id uuid NOT NULL REFERENCES public.facility_reconciliation_cases(id),
 evidence_type text NOT NULL CHECK(evidence_type IN (
  'facility_observation','verified_reference','manual_inspection','test_result','documentation'
 )),
 reference text NOT NULL CHECK(reference ~ '^[A-Za-z0-9][A-Za-z0-9 ._:-]{0,199}$'),
 description text NOT NULL CHECK(length(trim(description)) BETWEEN 1 AND 1000),
 content_sha256 text NOT NULL CHECK(content_sha256 ~ '^[a-f0-9]{64}$'),
 submitted_by uuid NOT NULL REFERENCES public.profiles(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reconciliation_evidence_case ON public.facility_reconciliation_evidence(case_id,created_at,id);

CREATE TABLE public.facility_reconciliation_decisions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 proposal_id uuid NOT NULL UNIQUE REFERENCES public.facility_correction_proposals(id),
 reviewer_id uuid NOT NULL REFERENCES public.profiles(id),
 decision text NOT NULL CHECK(decision IN ('approved','rejected','needs_revision')),
 reason text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.facility_reconciliation_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 case_id uuid NOT NULL REFERENCES public.facility_reconciliation_cases(id),
 actor_id uuid NOT NULL REFERENCES public.profiles(id),
 event_type text NOT NULL,
 previous_status text,
 new_status text NOT NULL,
 operation_id uuid UNIQUE,
 details jsonb NOT NULL DEFAULT '{}',
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reconciliation_event_case ON public.facility_reconciliation_events(case_id,created_at,id);

ALTER TABLE public.facility_reconciliation_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.facility_correction_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.facility_reconciliation_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.facility_reconciliation_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.facility_reconciliation_events ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE relation text;
BEGIN
 FOREACH relation IN ARRAY ARRAY['facility_reconciliation_cases','facility_correction_proposals',
  'facility_reconciliation_evidence','facility_reconciliation_decisions','facility_reconciliation_events']
 LOOP
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated,service_role,accesslyn_verification_worker',relation);
  EXECUTE format('GRANT SELECT ON public.%I TO authenticated',relation);
  EXECUTE format('CREATE POLICY reconciliation_admin_read ON public.%I FOR SELECT TO authenticated USING ((SELECT private.is_admin()))',relation);
 END LOOP;
END $$;

CREATE FUNCTION public.facility_reconciliation_action(p_actor uuid,p_action text,p_id uuid,p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 item public.facility_reconciliation_cases;
 finding public.facility_quality_findings;
 facility public.facilities;
 candidate_version integer;
 proposal public.facility_correction_proposals;
 evidence public.facility_reconciliation_evidence;
 prior public.facility_reconciliation_events;
 previous_status text;
 next_status text;
 note text := trim(p_payload->>'reason');
 detail jsonb := '{}';
 remaining_count integer;
 facility_snapshot jsonb;
 changes jsonb;
 outcome jsonb;
 operation uuid;
 assignee uuid;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_actor AND role='admin') THEN
  RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501';
 END IF;

 IF p_action='create' THEN
  LOCK TABLE public.facilities IN SHARE MODE;
  SELECT * INTO finding FROM public.facility_quality_findings WHERE id=p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Finding not found' USING ERRCODE='PT404'; END IF;
  IF finding.status NOT IN ('open','acknowledged')
   OR finding.version IS DISTINCT FROM (p_payload->>'expected_version')::integer
   OR NOT EXISTS(SELECT 1 FROM public.facilities WHERE id=finding.facility_id AND management_version=finding.facility_version)
   OR (finding.candidate_facility_id IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM public.facilities WHERE id=finding.candidate_facility_id AND management_version=finding.candidate_version
   )) THEN
   RAISE EXCEPTION 'Refresh the quality finding' USING ERRCODE='PT409';
  END IF;
  INSERT INTO public.facility_reconciliation_cases(
   source_finding_id,facility_id,candidate_facility_id,source_facility_version,source_candidate_version,priority,created_by
  ) VALUES(finding.id,finding.facility_id,finding.candidate_facility_id,finding.facility_version,
   finding.candidate_version,p_payload->>'priority',p_actor) RETURNING * INTO item;
  INSERT INTO public.facility_reconciliation_events(case_id,actor_id,event_type,new_status)
   VALUES(item.id,p_actor,'create','open');
  RETURN to_jsonb(item);
 END IF;

 IF p_action IN ('decision','apply') THEN
  SELECT * INTO proposal FROM public.facility_correction_proposals WHERE id=p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Proposal not found' USING ERRCODE='PT404'; END IF;
  p_id:=proposal.case_id;
 END IF;
 -- Match the quality evaluator's lock order before taking row locks.
 IF p_action IN ('propose','decision','verify','close-distinct') THEN
  LOCK TABLE public.facilities IN SHARE MODE;
 ELSIF p_action='apply' THEN
  LOCK TABLE public.facilities IN ROW EXCLUSIVE MODE;
 END IF;
 SELECT * INTO item FROM public.facility_reconciliation_cases WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Case not found' USING ERRCODE='PT404'; END IF;

 IF p_action='apply' THEN
  operation:=proposal.id;
  SELECT * INTO prior FROM public.facility_reconciliation_events WHERE operation_id=operation;
  IF FOUND THEN RETURN prior.details; END IF;
 END IF;
 IF item.version IS DISTINCT FROM (p_payload->>'expected_version')::integer THEN
  RAISE EXCEPTION 'Case changed' USING ERRCODE='PT409';
 END IF;
 previous_status:=item.status;
 next_status:=item.status;

 IF p_action IN ('propose','decision','apply','verify','close-distinct') THEN
  PERFORM id FROM public.facilities WHERE id IN (item.facility_id,item.candidate_facility_id)
   ORDER BY id FOR NO KEY UPDATE;
  SELECT * INTO facility FROM public.facilities WHERE id=item.facility_id;
  SELECT management_version INTO candidate_version FROM public.facilities
   WHERE id=item.candidate_facility_id FOR SHARE;
  IF candidate_version IS DISTINCT FROM item.source_candidate_version OR
   (p_action<>'verify' AND facility.management_version<>item.source_facility_version) THEN
   RAISE EXCEPTION 'Source facility changed' USING ERRCODE='PT409';
  END IF;
  facility_snapshot:=to_jsonb(facility)-'location'-'management_request_id';
 END IF;

 IF p_action='assignment' AND item.status IN ('open','investigating','needs_revision') THEN
  assignee:=(p_payload->>'assigned_to')::uuid;
  IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=assignee AND role='admin') THEN
   RAISE EXCEPTION 'Assign an administrator' USING ERRCODE='22023';
  END IF;
  item.assigned_to:=assignee;
  IF item.status='open' THEN next_status:='investigating'; END IF;
  detail:=jsonb_build_object('assigned_to',assignee);

 ELSIF p_action='evidence' AND item.status IN ('investigating','needs_revision') THEN
  INSERT INTO public.facility_reconciliation_evidence(case_id,evidence_type,reference,description,content_sha256,submitted_by)
   VALUES(item.id,p_payload->>'evidence_type',p_payload->>'reference',trim(p_payload->>'description'),
    encode(extensions.digest(convert_to(jsonb_build_array(p_payload->>'evidence_type',p_payload->>'reference',
     trim(p_payload->>'description'))::text,'UTF8'),'sha256'),'hex'),p_actor)
   RETURNING * INTO evidence;
  detail:=jsonb_build_object('evidence_id',evidence.id);

 ELSIF p_action='propose' AND item.status IN ('investigating','needs_revision') AND item.assigned_to=p_actor THEN
  changes:=p_payload->'changes';
  IF jsonb_typeof(changes) IS DISTINCT FROM 'object' OR changes='{}' OR
   changes-ARRAY['name','address','description','category','latitude','longitude']<>'{}' OR
   coalesce(length(note),0) NOT BETWEEN 1 AND 1000 OR
   NOT EXISTS(SELECT 1 FROM jsonb_each(changes) v WHERE facility_snapshot->v.key IS DISTINCT FROM v.value) THEN
   RAISE EXCEPTION 'Invalid correction' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.facility_reconciliation_evidence WHERE case_id=item.id) THEN
   RAISE EXCEPTION 'Supporting evidence required' USING ERRCODE='22023';
  END IF;
  INSERT INTO public.facility_correction_proposals(case_id,revision,proposed_by,proposed_changes,before_snapshot,reason,expected_facility_version)
   SELECT item.id,coalesce(max(revision),0)+1,p_actor,changes,facility_snapshot,note,facility.management_version
   FROM public.facility_correction_proposals WHERE case_id=item.id RETURNING * INTO proposal;
  detail:=jsonb_build_object('proposal_id',proposal.id,'revision',proposal.revision,'evidence_ids',
   (SELECT jsonb_agg(id ORDER BY created_at,id) FROM public.facility_reconciliation_evidence WHERE case_id=item.id));
  next_status:='proposed';

 ELSIF p_action='decision' AND item.status='proposed' THEN
  IF proposal.proposed_by=p_actor THEN
   RAISE EXCEPTION 'Independent reviewer required' USING ERRCODE='42501';
  END IF;
  IF proposal.revision<>(SELECT max(revision) FROM public.facility_correction_proposals WHERE case_id=item.id) THEN
   RAISE EXCEPTION 'Proposal revision changed' USING ERRCODE='PT409';
  END IF;
  next_status:=p_payload->>'decision';
  IF next_status NOT IN ('approved','rejected','needs_revision') OR coalesce(length(note),0) NOT BETWEEN 1 AND 1000 THEN
   RAISE EXCEPTION 'Decision and reason required' USING ERRCODE='22023';
  END IF;
  INSERT INTO public.facility_reconciliation_decisions(proposal_id,reviewer_id,decision,reason)
   VALUES(proposal.id,p_actor,next_status,note);
  detail:=jsonb_build_object('proposal_id',proposal.id,'reason',note);

 ELSIF p_action='apply' AND item.status='approved' THEN
  IF NOT EXISTS(SELECT 1 FROM public.facility_reconciliation_decisions WHERE proposal_id=proposal.id AND decision='approved')
   OR proposal.expected_facility_version<>facility.management_version THEN
   RAISE EXCEPTION 'Current approved proposal required' USING ERRCODE='PT409';
  END IF;
  IF p_payload->'confirmed' IS DISTINCT FROM 'true'::jsonb THEN
   RAISE EXCEPTION 'Confirm application' USING ERRCODE='22023';
  END IF;
  INSERT INTO public.facility_reconciliation_events(case_id,actor_id,event_type,previous_status,new_status,details)
   VALUES(item.id,p_actor,'apply_attempt',item.status,item.status,jsonb_build_object('proposal_id',proposal.id));
  BEGIN
   outcome:=public.manage_facility(p_actor,item.facility_id,facility_snapshot||proposal.proposed_changes||
    jsonb_build_object('expected_version',proposal.expected_facility_version,'reason',proposal.reason,
     'confirmed_public_change',coalesce(p_payload->'confirmed_public_change','false'::jsonb)));
   IF (outcome-ARRAY['management_version','updated_at']-ARRAY(
      SELECT jsonb_object_keys(proposal.proposed_changes)
     )) IS DISTINCT FROM (facility_snapshot-ARRAY['management_version','updated_at']-ARRAY(
      SELECT jsonb_object_keys(proposal.proposed_changes)
     )) THEN
    RAISE EXCEPTION 'Directory change exceeds proposal' USING ERRCODE='22023';
   END IF;
  EXCEPTION WHEN SQLSTATE 'PT409' OR invalid_parameter_value OR check_violation THEN
   detail:=jsonb_build_object('error',CASE WHEN SQLSTATE='PT409' THEN 409 ELSE 422 END);
   INSERT INTO public.facility_reconciliation_events(case_id,actor_id,event_type,previous_status,new_status,details)
    VALUES(item.id,p_actor,'apply_failed',item.status,item.status,detail||jsonb_build_object('proposal_id',proposal.id));
   RETURN detail;
  END;
  detail:=jsonb_build_object('proposal_id',proposal.id,'operation_id',operation,
   'before',proposal.before_snapshot,'after',outcome);
  next_status:='applied';

 ELSIF p_action='verify' AND item.status='applied' THEN
  SELECT * INTO prior FROM public.facility_reconciliation_events WHERE case_id=item.id AND event_type='apply';
  IF facility_snapshot IS DISTINCT FROM prior.details->'after' OR facility.status IS DISTINCT FROM prior.details->'before'->>'status' THEN
   RAISE EXCEPTION 'Applied directory record changed' USING ERRCODE='PT409';
  END IF;
  IF coalesce(length(note),0) NOT BETWEEN 1 AND 1000 THEN
   RAISE EXCEPTION 'Verification reason required' USING ERRCODE='22023';
  END IF;
  SELECT * INTO finding FROM public.facility_quality_findings WHERE id=item.source_finding_id;
  -- The existing quality action checks the complete directory fingerprint inside this transaction.
  IF finding.status='superseded' THEN
   outcome:=public.facility_quality_action(p_actor,'run',NULL,p_payload->'evaluation');
   outcome:=jsonb_build_object('run_id',outcome->'run'->'id','finding_id',finding.id);
  ELSE
   outcome:=public.facility_quality_action(p_actor,'reevaluate',finding.id,p_payload->'evaluation'||
    jsonb_build_object('expected_version',finding.version,'reason',note));
  END IF;
  SELECT count(*) INTO remaining_count FROM public.facility_quality_findings
   WHERE run_id=(outcome->>'run_id')::uuid
   AND (facility_id IN (item.facility_id,item.candidate_facility_id)
    OR candidate_facility_id IN (item.facility_id,item.candidate_facility_id));
  detail:=outcome||jsonb_build_object('reason',note,'after',facility_snapshot,'remaining_findings',remaining_count);
  next_status:='verified';

 ELSIF p_action='close-distinct' AND item.status='investigating' AND item.candidate_facility_id IS NOT NULL THEN
  IF coalesce(length(note),0) NOT BETWEEN 1 AND 1000 OR
   NOT EXISTS(SELECT 1 FROM public.facility_reconciliation_evidence WHERE case_id=item.id) THEN
   RAISE EXCEPTION 'Evidence and closure reason required' USING ERRCODE='22023';
  END IF;
  detail:=jsonb_build_object('reason',note);
  next_status:='closed_distinct';
 ELSE
  RAISE EXCEPTION 'Action unavailable for this case' USING ERRCODE='PT409';
 END IF;

 UPDATE public.facility_reconciliation_cases SET status=next_status,version=version+1,
  assigned_to=item.assigned_to,updated_at=now() WHERE id=item.id RETURNING * INTO item;
 INSERT INTO public.facility_reconciliation_events(case_id,actor_id,event_type,previous_status,new_status,operation_id,details)
  VALUES(item.id,p_actor,p_action,previous_status,next_status,operation,detail);
 IF p_action='apply' THEN RETURN detail; END IF;
 RETURN to_jsonb(item);
END;
$$;

REVOKE ALL ON FUNCTION public.facility_reconciliation_action(uuid,text,uuid,jsonb)
 FROM PUBLIC,anon,authenticated,service_role,accesslyn_verification_worker;
GRANT EXECUTE ON FUNCTION public.facility_reconciliation_action(uuid,text,uuid,jsonb) TO service_role;

CREATE FUNCTION public.facility_reconciliation_metrics() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT private.is_admin() THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object(
  'by_status',coalesce((SELECT jsonb_object_agg(status,total) FROM (
   SELECT status,count(*) AS total FROM public.facility_reconciliation_cases GROUP BY status
  ) counts),'{}'),
  'by_priority',coalesce((SELECT jsonb_object_agg(priority,total) FROM (
   SELECT priority,count(*) AS total FROM public.facility_reconciliation_cases GROUP BY priority
  ) counts),'{}')
 );
END;
$$;
REVOKE ALL ON FUNCTION public.facility_reconciliation_metrics() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.facility_reconciliation_metrics() TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
