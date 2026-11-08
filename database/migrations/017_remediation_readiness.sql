BEGIN;
CREATE TABLE public.remediation_escalation_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), case_id uuid NOT NULL REFERENCES public.remediation_cases(id),
 policy_version text NOT NULL CHECK(policy_version='remediation-policy-1.0.0'),
 level text NOT NULL CHECK(level IN ('warning','critical')), cycle text NOT NULL,
 threshold_at timestamptz NOT NULL, detected_at timestamptz NOT NULL DEFAULT now(),
 detected_by uuid NOT NULL REFERENCES public.profiles(id), UNIQUE(case_id,policy_version,level,cycle)
);
CREATE TABLE public.remediation_escalation_acknowledgments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_id uuid NOT NULL UNIQUE REFERENCES public.remediation_escalation_events(id),
 actor_id uuid NOT NULL REFERENCES public.profiles(id), reason text NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 1000), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.internal_readiness_snapshots (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), policy_version text NOT NULL CHECK(policy_version='readiness-1.0.0'),
 input_fingerprint text NOT NULL CHECK(input_fingerprint ~ '^[a-f0-9]{64}$'),
 manifest jsonb NOT NULL, canonical_manifest text NOT NULL,
 manifest_sha256 text NOT NULL CHECK(manifest_sha256 ~ '^[a-f0-9]{64}$'),
 created_by uuid NOT NULL REFERENCES public.profiles(id), created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(canonical_manifest::jsonb=manifest),
 CHECK(encode(extensions.digest(convert_to(canonical_manifest,'UTF8'),'sha256'),'hex')=manifest_sha256),
 CHECK(manifest->>'input_fingerprint'=input_fingerprint),
 CHECK(manifest->>'status' IN ('blocked','needs_attention','ready_for_internal_review')),
 CHECK(manifest->'deployment_allowed'='false'::jsonb AND manifest->'public_scoring_allowed'='false'::jsonb),
 UNIQUE(policy_version,input_fingerprint)
);
CREATE INDEX escalation_history ON public.remediation_escalation_events(case_id,detected_at,id);
CREATE INDEX readiness_history ON public.internal_readiness_snapshots(created_at DESC,id);
ALTER TABLE public.remediation_escalation_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.remediation_escalation_acknowledgments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.internal_readiness_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.remediation_escalation_events,public.remediation_escalation_acknowledgments,public.internal_readiness_snapshots FROM PUBLIC,anon,authenticated,service_role,accesslyn_verification_worker;
GRANT SELECT ON public.remediation_escalation_events,public.remediation_escalation_acknowledgments,public.internal_readiness_snapshots TO authenticated;
CREATE POLICY escalation_admin ON public.remediation_escalation_events FOR SELECT TO authenticated USING((SELECT private.is_admin()));
CREATE POLICY acknowledgment_admin ON public.remediation_escalation_acknowledgments FOR SELECT TO authenticated USING((SELECT private.is_admin()));
CREATE POLICY readiness_admin ON public.internal_readiness_snapshots FOR SELECT TO authenticated USING((SELECT private.is_admin()));
CREATE FUNCTION private.readiness_source() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH source AS (SELECT jsonb_build_object(
 'cases',coalesce((SELECT jsonb_agg(to_jsonb(c) ORDER BY id) FROM public.remediation_cases c),'[]'),
 'events',coalesce((SELECT jsonb_agg(to_jsonb(c) ORDER BY id) FROM public.remediation_events c),'[]'),
 'attempts',coalesce((SELECT jsonb_agg(to_jsonb(c) ORDER BY id) FROM public.remediation_resolution_attempts c),'[]'),
 'validations',coalesce((SELECT jsonb_agg(to_jsonb(c) ORDER BY id) FROM public.remediation_validations c),'[]'),
 'review_evidence',coalesce((SELECT jsonb_agg(to_jsonb(c) ORDER BY id) FROM public.scoring_review_evidence c),'[]'),
 'escalations',coalesce((SELECT jsonb_agg(to_jsonb(c) ORDER BY id) FROM public.remediation_escalation_events c),'[]'),
 'acknowledgments',coalesce((SELECT jsonb_agg(to_jsonb(c) ORDER BY id) FROM public.remediation_escalation_acknowledgments c),'[]')) AS value)
 SELECT value||jsonb_build_object('fingerprint',encode(extensions.digest(convert_to(value::text,'UTF8'),'sha256'),'hex')) FROM source;
$$;
REVOKE ALL ON FUNCTION private.readiness_source() FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.readiness_source() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT private.is_admin() THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 RETURN private.readiness_source();
END; $$;
REVOKE ALL ON FUNCTION public.readiness_source() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.readiness_source() TO authenticated;
CREATE FUNCTION public.readiness_action(p_actor uuid,p_action text,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c public.remediation_cases; e public.remediation_escalation_events; s public.internal_readiness_snapshots;
 hours numeric; warning_hours integer; critical_hours integer; cycle_id text; level_name text; threshold_hours integer; event_id uuid; manifest jsonb; raw text; existing uuid;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_actor AND role='admin') THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 -- Lock in the same order for every Day22 writer. No source decisions are modified.
 LOCK TABLE public.remediation_cases,public.remediation_events,public.remediation_resolution_attempts,public.remediation_validations,public.scoring_review_evidence IN SHARE MODE;
 LOCK TABLE public.remediation_escalation_events,public.remediation_escalation_acknowledgments,public.internal_readiness_snapshots IN EXCLUSIVE MODE;
 IF p_action='evaluate' THEN
  FOR c IN SELECT * FROM public.remediation_cases WHERE status NOT IN ('resolved','dismissed') ORDER BY id LOOP
   hours:=greatest(0,extract(epoch FROM (statement_timestamp()-c.created_at))/3600);
   warning_hours:=CASE c.priority WHEN 'p0' THEN 4 WHEN 'p1' THEN 24 WHEN 'p2' THEN 72 ELSE 168 END;
   critical_hours:=CASE c.priority WHEN 'p0' THEN 12 WHEN 'p1' THEN 72 WHEN 'p2' THEN 168 ELSE 336 END;
   SELECT ev.id::text INTO cycle_id FROM public.remediation_events ev WHERE ev.case_id=c.id AND ev.new_status='reopened' AND ev.previous_status IS DISTINCT FROM ev.new_status ORDER BY ev.created_at DESC,ev.id DESC LIMIT 1;
   cycle_id:=coalesce(cycle_id,'initial');
   FOREACH level_name IN ARRAY ARRAY['warning','critical'] LOOP
    threshold_hours:=CASE level_name WHEN 'warning' THEN warning_hours ELSE critical_hours END;
    IF hours>=threshold_hours THEN
     INSERT INTO public.remediation_escalation_events(case_id,policy_version,level,cycle,threshold_at,detected_by)
     VALUES(c.id,'remediation-policy-1.0.0',level_name,cycle_id,c.created_at+make_interval(hours=>threshold_hours),p_actor)
     ON CONFLICT(case_id,policy_version,level,cycle) DO NOTHING RETURNING id INTO event_id;
     IF event_id IS NOT NULL THEN
      INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,details) VALUES(p_actor,'escalation_detected','remediation_escalation_events',event_id,jsonb_build_object('case_id',c.id,'level',level_name));
     END IF;
    END IF;
   END LOOP;
  END LOOP;
  RETURN jsonb_build_object('evaluated',true);
 ELSIF p_action='acknowledge' THEN
  SELECT * INTO e FROM public.remediation_escalation_events WHERE id=(p_payload->>'event_id')::uuid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Escalation not found' USING ERRCODE='PT404'; END IF;
  IF coalesce(length(trim(p_payload->>'reason')),0) NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'Reason required' USING ERRCODE='22023'; END IF;
  INSERT INTO public.remediation_escalation_acknowledgments(event_id,actor_id,reason) VALUES(e.id,p_actor,trim(p_payload->>'reason')) ON CONFLICT ON CONSTRAINT remediation_escalation_acknowledgments_event_id_key DO NOTHING RETURNING id INTO event_id;
  IF event_id IS NOT NULL THEN
   INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,details) VALUES(p_actor,'escalation_acknowledged','remediation_escalation_events',e.id,jsonb_build_object('acknowledgment_id',event_id));
  END IF;
  RETURN jsonb_build_object('event_id',e.id,'acknowledged',true);
 ELSIF p_action='snapshot' THEN
  IF p_payload->>'source_fingerprint' IS DISTINCT FROM (private.readiness_source()->>'fingerprint') THEN RAISE EXCEPTION 'Source changed' USING ERRCODE='PT409'; END IF;
  raw:=p_payload->>'canonical_manifest'; manifest:=raw::jsonb;
  IF manifest->>'policy_version' IS DISTINCT FROM 'readiness-1.0.0' OR manifest->>'source_fingerprint' IS DISTINCT FROM p_payload->>'source_fingerprint' THEN RAISE EXCEPTION 'Invalid manifest' USING ERRCODE='22023'; END IF;
  INSERT INTO public.internal_readiness_snapshots(policy_version,input_fingerprint,manifest,canonical_manifest,manifest_sha256,created_by)
  VALUES('readiness-1.0.0',manifest->>'input_fingerprint',manifest,raw,encode(extensions.digest(convert_to(raw,'UTF8'),'sha256'),'hex'),p_actor)
  ON CONFLICT(policy_version,input_fingerprint) DO NOTHING RETURNING * INTO s;
  IF s.id IS NULL THEN SELECT * INTO s FROM public.internal_readiness_snapshots WHERE policy_version='readiness-1.0.0' AND input_fingerprint=(raw::jsonb->>'input_fingerprint');
  ELSE
   INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,details) VALUES(p_actor,'readiness_snapshot','internal_readiness_snapshots',s.id,jsonb_build_object('fingerprint',s.input_fingerprint));
  END IF;
  RETURN to_jsonb(s);
 END IF;
 RAISE EXCEPTION 'Unknown action' USING ERRCODE='22023';
END; $$;
REVOKE ALL ON FUNCTION public.readiness_action(uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role,accesslyn_verification_worker;
GRANT EXECUTE ON FUNCTION public.readiness_action(uuid,text,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
