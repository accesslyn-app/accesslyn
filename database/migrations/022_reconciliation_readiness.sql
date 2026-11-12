BEGIN;

CREATE TABLE public.facility_reconciliation_escalation_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 case_id uuid NOT NULL REFERENCES public.facility_reconciliation_cases(id),
 policy_version text NOT NULL CHECK (policy_version='reconciliation-analytics-1.0.0'),
 level text NOT NULL CHECK (level IN ('warning','critical')),
 lifecycle_episode integer NOT NULL DEFAULT 1 CHECK (lifecycle_episode=1),
 threshold_at timestamptz NOT NULL,
 detected_at timestamptz NOT NULL,
 created_by uuid NOT NULL REFERENCES public.profiles(id),
 UNIQUE(case_id,policy_version,level,lifecycle_episode)
);
CREATE INDEX reconciliation_escalation_order ON public.facility_reconciliation_escalation_events(detected_at DESC,id);
CREATE TABLE public.facility_reconciliation_escalation_acknowledgments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 escalation_event_id uuid NOT NULL UNIQUE REFERENCES public.facility_reconciliation_escalation_events(id),
 acknowledged_by uuid NOT NULL REFERENCES public.profiles(id),
 reason text NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 1000),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.facility_reconciliation_escalation_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.facility_reconciliation_escalation_acknowledgments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.facility_reconciliation_escalation_events,public.facility_reconciliation_escalation_acknowledgments
 FROM PUBLIC,anon,authenticated,service_role,accesslyn_verification_worker;
GRANT SELECT ON public.facility_reconciliation_escalation_events,public.facility_reconciliation_escalation_acknowledgments TO authenticated;
CREATE POLICY reconciliation_escalation_admin ON public.facility_reconciliation_escalation_events
 FOR SELECT TO authenticated USING ((SELECT private.is_admin()));
CREATE POLICY reconciliation_ack_admin ON public.facility_reconciliation_escalation_acknowledgments
 FOR SELECT TO authenticated USING ((SELECT private.is_admin()));

CREATE FUNCTION private.reconciliation_threshold_hours(priority text, level text) RETURNS integer
 LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT CASE priority
  WHEN 'P0' THEN CASE level WHEN 'critical' THEN 12 ELSE 4 END
  WHEN 'P1' THEN CASE level WHEN 'critical' THEN 72 ELSE 24 END
  WHEN 'P2' THEN CASE level WHEN 'critical' THEN 168 ELSE 72 END
  WHEN 'P3' THEN CASE level WHEN 'critical' THEN 336 ELSE 168 END
 END
$$;
REVOKE ALL ON FUNCTION private.reconciliation_threshold_hours(text,text) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.reconciliation_analytics_source() RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 IF (SELECT count(*) FROM public.facility_reconciliation_cases)>1000
  OR (SELECT count(*) FROM public.facility_reconciliation_events)>20000 THEN
  RAISE EXCEPTION 'Reconciliation analytics capacity exceeded' USING ERRCODE='22023';
 END IF;
 SELECT jsonb_build_object(
  'cases',coalesce((SELECT jsonb_agg(to_jsonb(c)||
   jsonb_build_object('rule_code',f.rule_code,'facility_name',d.name,'current_version',d.management_version,
    'directory_status',d.status,'warning_hours',private.reconciliation_threshold_hours(c.priority,'warning'),
    'critical_hours',private.reconciliation_threshold_hours(c.priority,'critical')) ORDER BY c.id)
   FROM public.facility_reconciliation_cases c JOIN public.facility_quality_findings f ON f.id=c.source_finding_id
   JOIN public.facilities d ON d.id=c.facility_id),'[]'),
  'proposals',coalesce((SELECT jsonb_agg(to_jsonb(p)-'reason' ORDER BY p.id) FROM public.facility_correction_proposals p),'[]'),
  'decisions',coalesce((SELECT jsonb_agg(jsonb_build_object('proposal_id',d.proposal_id,'decision',d.decision,'reviewer_id',d.reviewer_id) ORDER BY d.id)
   FROM public.facility_reconciliation_decisions d),'[]'),
  'events',coalesce((SELECT jsonb_agg(jsonb_build_object('case_id',e.case_id,'event_type',e.event_type,'created_at',e.created_at,
   'details',CASE WHEN e.event_type IN ('apply','verify') THEN e.details-'reason' ELSE '{}'::jsonb END) ORDER BY e.created_at,e.id)
   FROM public.facility_reconciliation_events e WHERE e.event_type IN ('apply','verify','apply_attempt','apply_failed','close-distinct','decision')),'[]'),
  'directory_audits',coalesce((SELECT jsonb_agg(jsonb_build_object('facility_id',a.entity_id,'before',a.details->'before','after',a.details->'after') ORDER BY a.id)
   FROM public.audit_logs a WHERE a.action='facility_directory_updated' AND EXISTS(
    SELECT 1 FROM public.facility_reconciliation_cases c WHERE c.facility_id=a.entity_id
   )),'[]'),
  'quality_runs',coalesce((SELECT jsonb_agg(r.id ORDER BY r.id) FROM public.facility_quality_runs r WHERE r.status='completed'
   AND EXISTS(SELECT 1 FROM public.facility_reconciliation_events e WHERE e.event_type='verify' AND e.details->>'run_id'=r.id::text)),'[]'),
  'quality_version_conflicts',coalesce((SELECT jsonb_agg(DISTINCT e.case_id ORDER BY e.case_id)
   FROM public.facility_reconciliation_events e JOIN public.facility_reconciliation_cases c ON c.id=e.case_id
   JOIN public.facility_quality_findings f ON f.run_id::text=e.details->>'run_id'
   WHERE e.event_type='verify' AND (
    (f.facility_id=c.facility_id AND f.facility_version IS DISTINCT FROM (e.details->'after'->>'management_version')::integer)
    OR (f.candidate_facility_id=c.facility_id AND f.candidate_version IS DISTINCT FROM (e.details->'after'->>'management_version')::integer)
   )),'[]'),
  'escalations',coalesce((SELECT jsonb_agg(jsonb_build_object('id',e.id,'case_id',e.case_id,'level',e.level,'policy_version',e.policy_version,
   'threshold_at',e.threshold_at,'detected_at',e.detected_at,'acknowledged_at',a.created_at,'acknowledgment_reason',a.reason) ORDER BY e.detected_at DESC,e.id)
   FROM public.facility_reconciliation_escalation_events e
   LEFT JOIN public.facility_reconciliation_escalation_acknowledgments a ON a.escalation_event_id=e.id),'[]')
 ) INTO result;
 RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION private.reconciliation_analytics_source() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.reconciliation_readiness_source() RETURNS jsonb
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT payload||jsonb_build_object('fingerprint',encode(sha256(convert_to(payload::text,'UTF8')),'hex'))
 FROM (SELECT jsonb_build_object('integration',private.integration_source(),'reconciliation',private.reconciliation_analytics_source(),
  'latest_acceptance_run_id',(SELECT id FROM public.integration_acceptance_runs ORDER BY started_at DESC,id DESC LIMIT 1)) payload) s
$$;
REVOKE ALL ON FUNCTION private.reconciliation_readiness_source() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.reconciliation_readiness_source(include_integration boolean DEFAULT false) RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT private.is_admin() THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 IF include_integration THEN RETURN private.reconciliation_readiness_source(); END IF;
 RETURN private.reconciliation_analytics_source();
END;
$$;
REVOKE ALL ON FUNCTION public.reconciliation_readiness_source(boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.reconciliation_readiness_source(boolean) TO authenticated;

ALTER TABLE public.demonstration_readiness_reports DROP CONSTRAINT demonstration_readiness_reports_policy_version_check;
ALTER TABLE public.demonstration_readiness_reports ADD CONSTRAINT demonstration_readiness_reports_policy_version_check
 CHECK (policy_version IN ('demonstration-readiness-1.0.0','demonstration-readiness-1.1.0'));

CREATE FUNCTION public.reconciliation_readiness_action(p_actor uuid,p_action text,p_payload jsonb) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 stamp timestamptz := statement_timestamp();
 event_id uuid;
 note text;
 inserted integer;
 ack public.facility_reconciliation_escalation_acknowledgments;
 doc public.demonstration_readiness_reports;
 raw text;
 value jsonb;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_actor AND role='admin') THEN
  RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501';
 END IF;
 IF p_action='evaluate' THEN
  LOCK TABLE public.facility_reconciliation_cases IN SHARE MODE;
  INSERT INTO public.facility_reconciliation_escalation_events(case_id,policy_version,level,threshold_at,detected_at,created_by)
   SELECT c.id,'reconciliation-analytics-1.0.0',levels.level,
    c.created_at+make_interval(hours=>private.reconciliation_threshold_hours(c.priority,levels.level)),stamp,p_actor
   FROM public.facility_reconciliation_cases c CROSS JOIN (VALUES ('warning'),('critical')) levels(level)
   WHERE c.status NOT IN ('verified','closed_distinct','rejected')
    AND c.created_at+make_interval(hours=>private.reconciliation_threshold_hours(c.priority,levels.level))<=stamp
   ORDER BY c.id,levels.level
   ON CONFLICT(case_id,policy_version,level,lifecycle_episode) DO NOTHING;
  GET DIAGNOSTICS inserted=ROW_COUNT;
  RETURN jsonb_build_object('created',inserted,'evaluated_at',stamp);
 ELSIF p_action='acknowledge' THEN
  event_id:=(p_payload->>'event_id')::uuid;
  note:=trim(p_payload->>'reason');
  IF coalesce(length(note),0) NOT BETWEEN 1 AND 1000 THEN
   RAISE EXCEPTION 'Reason required' USING ERRCODE='22023';
  END IF;
  PERFORM 1 FROM public.facility_reconciliation_escalation_events WHERE id=event_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Escalation not found' USING ERRCODE='PT404'; END IF;
  SELECT * INTO ack FROM public.facility_reconciliation_escalation_acknowledgments WHERE escalation_event_id=event_id;
  IF FOUND THEN
   IF ack.acknowledged_by=p_actor AND ack.reason=note THEN RETURN to_jsonb(ack); END IF;
   RAISE EXCEPTION 'Escalation already acknowledged' USING ERRCODE='PT409';
  END IF;
  INSERT INTO public.facility_reconciliation_escalation_acknowledgments(escalation_event_id,acknowledged_by,reason)
   VALUES(event_id,p_actor,note) RETURNING * INTO ack;
  RETURN to_jsonb(ack);
 ELSIF p_action='report' THEN
  -- Stabilize the complete source at commit time. Lock the directory first, as
  -- quality evaluation and reconciliation also acquire it before related rows.
  LOCK TABLE public.facilities,public.accessibility_features,public.accessibility_reports,
   public.accessibility_score_snapshots,public.scoring_review_batches,public.scoring_review_items,
   public.scoring_review_evidence,public.remediation_cases,public.remediation_events,
   public.remediation_resolution_attempts,public.remediation_validations,public.remediation_escalation_events,
   public.remediation_escalation_acknowledgments,public.internal_readiness_snapshots,public.facility_quality_runs,
   public.facility_quality_findings,public.facility_reconciliation_cases,public.facility_correction_proposals,
   public.facility_reconciliation_decisions,public.facility_reconciliation_events,public.audit_logs,
   public.facility_reconciliation_escalation_events,public.facility_reconciliation_escalation_acknowledgments,
   public.integration_acceptance_runs IN SHARE MODE;
  raw:=p_payload->>'canonical_manifest';
  value:=raw::jsonb;
  IF value->>'source_fingerprint' IS DISTINCT FROM private.reconciliation_readiness_source()->>'fingerprint' THEN
   RAISE EXCEPTION 'Readiness inputs changed' USING ERRCODE='PT409';
  END IF;
  IF value->>'policy_version' IS DISTINCT FROM 'demonstration-readiness-1.1.0' THEN
   RAISE EXCEPTION 'Invalid readiness policy' USING ERRCODE='22023';
  END IF;
  INSERT INTO public.demonstration_readiness_reports(policy_version,acceptance_run_id,input_fingerprint,source_fingerprint,manifest,canonical_manifest,manifest_sha256,created_by)
   VALUES('demonstration-readiness-1.1.0',(value->'provenance'->>'acceptance_run_id')::uuid,value->>'input_fingerprint',value->>'source_fingerprint',value,raw,
    encode(sha256(convert_to(raw,'UTF8')),'hex'),p_actor)
   ON CONFLICT(policy_version,input_fingerprint) DO NOTHING RETURNING * INTO doc;
  IF doc.id IS NULL THEN
   SELECT * INTO doc FROM public.demonstration_readiness_reports
    WHERE policy_version='demonstration-readiness-1.1.0' AND input_fingerprint=value->>'input_fingerprint';
  END IF;
  RETURN to_jsonb(doc);
 END IF;
 RAISE EXCEPTION 'Unknown action' USING ERRCODE='22023';
END;
$$;
REVOKE ALL ON FUNCTION public.reconciliation_readiness_action(uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role,accesslyn_verification_worker;
GRANT EXECUTE ON FUNCTION public.reconciliation_readiness_action(uuid,text,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
