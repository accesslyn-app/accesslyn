BEGIN;
CREATE TABLE public.facility_quality_runs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),policy_version text NOT NULL CHECK(policy_version='facility-quality-1.0.0'),scope text NOT NULL DEFAULT 'directory_all_200',
 input_fingerprint text NOT NULL CHECK(input_fingerprint ~ '^[a-f0-9]{64}$'),source_fingerprint text NOT NULL CHECK(source_fingerprint ~ '^[a-f0-9]{64}$'),
 request_id uuid NOT NULL UNIQUE,status text NOT NULL CHECK(status IN ('running','completed','failed')),
 evaluated_count integer NOT NULL CHECK(evaluated_count BETWEEN 0 AND 200),finding_count integer NOT NULL CHECK(finding_count BETWEEN 0 AND 22000),
 created_by uuid NOT NULL REFERENCES public.profiles(id),created_at timestamptz NOT NULL DEFAULT now(),completed_at timestamptz,
 UNIQUE(policy_version,input_fingerprint)
);
CREATE TABLE public.facility_quality_findings (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),run_id uuid NOT NULL REFERENCES public.facility_quality_runs(id),
 facility_id uuid NOT NULL REFERENCES public.facilities(id),candidate_facility_id uuid REFERENCES public.facilities(id),
 rule_code text NOT NULL CHECK(rule_code IN ('MISSING_NAME','INVALID_COORDINATES','MISSING_COORDINATES','INCOMPLETE_ADDRESS','SUSPICIOUS_NAME','SUSPICIOUS_COORDINATES','POSSIBLE_DUPLICATE','EXACT_DUPLICATE','INCOMPLETE_METADATA')),
 severity text NOT NULL CHECK(severity IN ('high','medium','low')),status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','acknowledged','dismissed','superseded')),
 version integer NOT NULL DEFAULT 1,facility_version integer NOT NULL,candidate_version integer,source_fingerprint text NOT NULL CHECK(source_fingerprint ~ '^[a-f0-9]{64}$'),
 explanation jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(candidate_facility_id IS NULL OR facility_id<candidate_facility_id),
 CHECK((candidate_facility_id IS NULL)=(candidate_version IS NULL))
);
CREATE UNIQUE INDEX quality_finding_identity ON public.facility_quality_findings(run_id,facility_id,coalesce(candidate_facility_id,facility_id),rule_code);
CREATE INDEX quality_queue ON public.facility_quality_findings(status,severity,run_id,facility_id);
CREATE TABLE public.facility_quality_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),finding_id uuid NOT NULL REFERENCES public.facility_quality_findings(id),actor_id uuid NOT NULL REFERENCES public.profiles(id),
 event_type text NOT NULL CHECK(event_type IN ('acknowledge','dismiss','reevaluate','supersede')),reason text NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 1000),metadata jsonb NOT NULL DEFAULT '{}',created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX quality_event_history ON public.facility_quality_events(finding_id,created_at,id);
ALTER TABLE public.facility_quality_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.facility_quality_findings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.facility_quality_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.facility_quality_runs,public.facility_quality_findings,public.facility_quality_events FROM PUBLIC,anon,authenticated,service_role,accesslyn_verification_worker;
GRANT SELECT ON public.facility_quality_runs,public.facility_quality_findings,public.facility_quality_events TO authenticated;
CREATE POLICY quality_admin_runs ON public.facility_quality_runs FOR SELECT TO authenticated USING((SELECT private.is_admin()));
CREATE POLICY quality_admin_findings ON public.facility_quality_findings FOR SELECT TO authenticated USING((SELECT private.is_admin()));
CREATE POLICY quality_admin_events ON public.facility_quality_events FOR SELECT TO authenticated USING((SELECT private.is_admin()));
CREATE FUNCTION private.facility_quality_source() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE data jsonb;BEGIN
 IF (SELECT count(*) FROM public.facilities)>200 THEN RAISE EXCEPTION 'Directory exceeds bounded evaluation capacity (200)' USING ERRCODE='22023';END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'address',address,'description',description,'category',category,'latitude',latitude,'longitude',longitude,'status',status,'management_version',management_version) ORDER BY id),'[]') INTO data FROM public.facilities;
 RETURN jsonb_build_object('facilities',data,'fingerprint',encode(extensions.digest(convert_to(data::text,'UTF8'),'sha256'),'hex'));
END;$$;
REVOKE ALL ON FUNCTION private.facility_quality_source() FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.facility_quality_source() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN IF NOT private.is_admin() THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501';END IF;RETURN private.facility_quality_source();END;$$;
REVOKE ALL ON FUNCTION public.facility_quality_source() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.facility_quality_source() TO authenticated;
CREATE FUNCTION public.facility_quality_action(p_actor uuid,p_action text,p_id uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.facility_quality_runs;f public.facility_quality_findings;item jsonb;existing_request uuid;is_new boolean:=false; source jsonb;reason_text text; old_status text;linked uuid;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_actor AND role='admin') THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501';END IF;
 LOCK TABLE public.facilities IN SHARE MODE;
 LOCK TABLE public.facility_quality_runs,public.facility_quality_findings,public.facility_quality_events IN EXCLUSIVE MODE;
 IF p_action IN ('run','reevaluate') THEN
  source:=private.facility_quality_source();
  IF source->>'fingerprint' IS DISTINCT FROM p_payload->>'source_fingerprint' THEN RAISE EXCEPTION 'Directory changed' USING ERRCODE='PT409';END IF;
  IF p_payload->>'policy_version' IS DISTINCT FROM 'facility-quality-1.0.0' OR (p_payload->>'evaluated_count')::integer<>jsonb_array_length(source->'facilities') OR jsonb_array_length(p_payload->'findings')>22000 THEN RAISE EXCEPTION 'Invalid evaluation' USING ERRCODE='22023';END IF;
  SELECT * INTO r FROM public.facility_quality_runs WHERE request_id=(p_payload->>'request_id')::uuid;
  IF FOUND AND r.input_fingerprint IS DISTINCT FROM p_payload->>'input_fingerprint' THEN RAISE EXCEPTION 'Request reused with changed inputs' USING ERRCODE='PT409';END IF;
  IF r.id IS NULL THEN SELECT * INTO r FROM public.facility_quality_runs WHERE policy_version='facility-quality-1.0.0' AND input_fingerprint=p_payload->>'input_fingerprint';END IF;
  IF r.id IS NULL THEN
   INSERT INTO public.facility_quality_runs(policy_version,input_fingerprint,source_fingerprint,request_id,status,evaluated_count,finding_count,created_by,completed_at)
   VALUES('facility-quality-1.0.0',p_payload->>'input_fingerprint',p_payload->>'source_fingerprint',(p_payload->>'request_id')::uuid,'completed',(p_payload->>'evaluated_count')::integer,jsonb_array_length(p_payload->'findings'),p_actor,now()) RETURNING * INTO r;is_new:=true;
   FOR item IN SELECT value FROM jsonb_array_elements(p_payload->'findings') LOOP
    IF NOT EXISTS(SELECT 1 FROM public.facilities WHERE id=(item->>'facility_id')::uuid AND management_version=(item->>'facility_version')::integer) OR (item->>'candidate_facility_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.facilities WHERE id=(item->>'candidate_facility_id')::uuid AND management_version=(item->>'candidate_version')::integer)) THEN RAISE EXCEPTION 'Facility changed' USING ERRCODE='PT409';END IF;
    INSERT INTO public.facility_quality_findings(run_id,facility_id,candidate_facility_id,rule_code,severity,facility_version,candidate_version,source_fingerprint,explanation)
    VALUES(r.id,(item->>'facility_id')::uuid,(item->>'candidate_facility_id')::uuid,item->>'rule_code',item->>'severity',(item->>'facility_version')::integer,(item->>'candidate_version')::integer,r.source_fingerprint,item->'explanation');
   END LOOP;
   INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,details) VALUES(p_actor,'facility_quality_run','facility_quality_runs',r.id,jsonb_build_object('findings',r.finding_count,'fingerprint',r.input_fingerprint));
  END IF;
  IF p_action='run' THEN RETURN jsonb_build_object('run',to_jsonb(r),'created',is_new);END IF;
 END IF;
 SELECT * INTO f FROM public.facility_quality_findings WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Finding not found' USING ERRCODE='PT404';END IF;
 IF f.version IS DISTINCT FROM (p_payload->>'expected_version')::integer THEN RAISE EXCEPTION 'Finding changed' USING ERRCODE='PT409';END IF;
 IF p_action IN ('acknowledge','dismiss') AND (NOT EXISTS(SELECT 1 FROM public.facilities WHERE id=f.facility_id AND management_version=f.facility_version) OR (f.candidate_facility_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.facilities WHERE id=f.candidate_facility_id AND management_version=f.candidate_version))) THEN RAISE EXCEPTION 'Source facility changed; re-evaluate first' USING ERRCODE='PT409';END IF;
 reason_text:=trim(p_payload->>'reason');old_status:=f.status;
 IF coalesce(length(reason_text),0) NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'Reason required' USING ERRCODE='22023';END IF;
 IF f.status='superseded' THEN RAISE EXCEPTION 'Finding superseded' USING ERRCODE='PT409';END IF;
 IF p_action='acknowledge' THEN
  IF f.status<>'open' THEN RAISE EXCEPTION 'Finding not open' USING ERRCODE='PT409';END IF;
  UPDATE public.facility_quality_findings SET status='acknowledged',version=version+1 WHERE id=f.id;
 ELSIF p_action='dismiss' THEN
  IF f.status NOT IN ('open','acknowledged') OR p_payload->'confirmed' IS DISTINCT FROM 'true'::jsonb THEN RAISE EXCEPTION 'Confirm dismissal of open finding' USING ERRCODE='PT409';END IF;
  UPDATE public.facility_quality_findings SET status='dismissed',version=version+1 WHERE id=f.id;
 ELSIF p_action='reevaluate' THEN
  SELECT id INTO linked FROM public.facility_quality_findings WHERE run_id=r.id AND facility_id=f.facility_id AND candidate_facility_id IS NOT DISTINCT FROM f.candidate_facility_id AND rule_code=f.rule_code;
  IF r.id<>f.run_id THEN
   UPDATE public.facility_quality_findings SET status='superseded',version=version+1 WHERE id=f.id;
   INSERT INTO public.facility_quality_events(finding_id,actor_id,event_type,reason,metadata) VALUES(f.id,p_actor,'supersede',reason_text,jsonb_build_object('new_run_id',r.id,'replacement_finding_id',linked));
  ELSE UPDATE public.facility_quality_findings SET version=version+1 WHERE id=f.id;END IF;
 ELSE RAISE EXCEPTION 'Unknown action' USING ERRCODE='22023';END IF;
 INSERT INTO public.facility_quality_events(finding_id,actor_id,event_type,reason,metadata) VALUES(f.id,p_actor,p_action,reason_text,jsonb_build_object('old_status',old_status,'run_id',r.id,'replacement_finding_id',linked));
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,details) VALUES(p_actor,'facility_quality_'||p_action,'facility_quality_findings',f.id,jsonb_build_object('reason',reason_text,'old_status',old_status));
 RETURN jsonb_build_object('finding_id',f.id,'run_id',r.id,'replacement_finding_id',linked);
END;$$;
REVOKE ALL ON FUNCTION public.facility_quality_action(uuid,text,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role,accesslyn_verification_worker;
GRANT EXECUTE ON FUNCTION public.facility_quality_action(uuid,text,uuid,jsonb) TO service_role;
CREATE FUNCTION public.facility_quality_metrics() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;BEGIN
 IF NOT private.is_admin() THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501';END IF;
 SELECT jsonb_build_object('runs',(SELECT count(*) FROM public.facility_quality_runs),'by_status',coalesce((SELECT jsonb_object_agg(status,n) FROM(SELECT status,count(*) n FROM public.facility_quality_findings GROUP BY status)s),'{}'),'by_severity',coalesce((SELECT jsonb_object_agg(severity,n) FROM(SELECT severity,count(*) n FROM public.facility_quality_findings WHERE status IN ('open','acknowledged') GROUP BY severity)s),'{}')) INTO result;RETURN result;
END;$$;
REVOKE ALL ON FUNCTION public.facility_quality_metrics() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.facility_quality_metrics() TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
