BEGIN;
CREATE TABLE public.integration_acceptance_runs(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),request_id uuid NOT NULL UNIQUE,scenario_version text NOT NULL CHECK(scenario_version='integration-1.0.0'),
 baseline_commit text NOT NULL CHECK(baseline_commit ~ '^[a-f0-9]{40}$'),fixture_fingerprint text NOT NULL CHECK(fixture_fingerprint ~ '^[a-f0-9]{64}$'),
 status text NOT NULL CHECK(status IN ('passed','failed','blocked')),started_by uuid NOT NULL REFERENCES public.profiles(id),started_at timestamptz NOT NULL DEFAULT now(),completed_at timestamptz NOT NULL DEFAULT now(),summary jsonb NOT NULL
);
CREATE TABLE public.integration_acceptance_results(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),run_id uuid NOT NULL REFERENCES public.integration_acceptance_runs(id),scenario_id text NOT NULL CHECK(scenario_id ~ '^S(0[1-9]|1[0-9]|20)$'),status text NOT NULL CHECK(status IN ('passed','failed','blocked')),
 expected jsonb NOT NULL,actual jsonb NOT NULL,reason_codes text[] NOT NULL,duration_ms integer NOT NULL CHECK(duration_ms>=0),created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(run_id,scenario_id)
);
CREATE TABLE public.demonstration_readiness_reports(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),policy_version text NOT NULL CHECK(policy_version='demonstration-readiness-1.0.0'),acceptance_run_id uuid REFERENCES public.integration_acceptance_runs(id),
 input_fingerprint text NOT NULL CHECK(input_fingerprint ~ '^[a-f0-9]{64}$'),source_fingerprint text NOT NULL CHECK(source_fingerprint ~ '^[a-f0-9]{64}$'),
 manifest jsonb NOT NULL,canonical_manifest text NOT NULL,manifest_sha256 text NOT NULL CHECK(manifest_sha256 ~ '^[a-f0-9]{64}$'),created_by uuid NOT NULL REFERENCES public.profiles(id),created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(manifest=canonical_manifest::jsonb),CHECK(manifest_sha256=encode(sha256(convert_to(canonical_manifest,'UTF8')),'hex')),
 CHECK(manifest->>'input_fingerprint'=input_fingerprint),CHECK(manifest->'deployment_allowed'='false'::jsonb AND manifest->'public_scoring_allowed'='false'::jsonb),UNIQUE(policy_version,input_fingerprint)
);
ALTER TABLE public.integration_acceptance_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integration_acceptance_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.demonstration_readiness_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.integration_acceptance_runs,public.integration_acceptance_results,public.demonstration_readiness_reports FROM PUBLIC,anon,authenticated,service_role,accesslyn_verification_worker;
GRANT SELECT ON public.integration_acceptance_runs,public.integration_acceptance_results,public.demonstration_readiness_reports TO authenticated;
CREATE POLICY integration_runs_admin ON public.integration_acceptance_runs FOR SELECT TO authenticated USING((SELECT private.is_admin()));
CREATE POLICY integration_results_admin ON public.integration_acceptance_results FOR SELECT TO authenticated USING((SELECT private.is_admin()));
CREATE POLICY integration_reports_admin ON public.demonstration_readiness_reports FOR SELECT TO authenticated USING((SELECT private.is_admin()));
CREATE INDEX integration_run_history ON public.integration_acceptance_runs(started_at DESC,id);
CREATE INDEX integration_report_history ON public.demonstration_readiness_reports(created_at DESC,id);
CREATE FUNCTION private.integration_source() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE data jsonb;base jsonb;BEGIN
 IF (SELECT count(*) FROM public.facilities)>200 THEN RAISE EXCEPTION 'Directory scope exceeds 200' USING ERRCODE='22023';END IF;
 base:=private.readiness_source();
 data:=(base-'fingerprint')||jsonb_build_object('readiness_fingerprint',base->>'fingerprint',
 'security_controls',jsonb_build_object('direct_facility_dml_revoked',NOT has_table_privilege('authenticated','public.facilities','INSERT,UPDATE,DELETE') AND NOT has_table_privilege('service_role','public.facilities','INSERT,UPDATE,DELETE'),'quality_rls',(SELECT bool_and(relrowsecurity) FROM pg_class WHERE oid IN ('public.facility_quality_runs'::regclass,'public.facility_quality_findings'::regclass,'public.facility_quality_events'::regclass)),'report_rls',(SELECT bool_and(relrowsecurity) FROM pg_class WHERE oid IN ('public.integration_acceptance_runs'::regclass,'public.integration_acceptance_results'::regclass,'public.demonstration_readiness_reports'::regclass))),
 'facilities',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'status',status,'management_version',management_version) ORDER BY id) FROM public.facilities),'[]'),
 'public_map',coalesce((SELECT jsonb_agg(jsonb_build_object('id',d.id) ORDER BY d.id) FROM (SELECT * FROM public.discover_facilities(100,0) UNION ALL SELECT * FROM public.discover_facilities(100,100))d),'[]'),
 'scores',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY id) FROM public.accessibility_score_snapshots s),'[]'),
 'score_versions',coalesce((SELECT jsonb_object_agg(id::text,private.scoring_evidence(id)->>'source_version') FROM public.facilities WHERE status='verified'),'{}'),
 'batches',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'status',status) ORDER BY id) FROM public.scoring_review_batches),'[]'),
 'review_items',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'batch_id',batch_id,'score_snapshot_id',score_snapshot_id) ORDER BY id) FROM public.scoring_review_items),'[]'),
 'quality_findings',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'facility_id',facility_id,'candidate_facility_id',candidate_facility_id,'facility_version',facility_version,'candidate_version',candidate_version) ORDER BY id) FROM public.facility_quality_findings),'[]'),
 'reports',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'status',status) ORDER BY id) FROM public.accessibility_reports),'[]'),
 'publications',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'report_id',entity_id) ORDER BY id) FROM public.audit_logs WHERE action='feature_published' AND entity_type='accessibility_reports'),'[]'),
 'readiness_snapshots',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'canonical_manifest',canonical_manifest,'manifest',manifest,'manifest_sha256',manifest_sha256) ORDER BY id) FROM public.internal_readiness_snapshots),'[]'));
 IF (SELECT sum(jsonb_array_length(value)) FROM jsonb_each(data) WHERE jsonb_typeof(value)='array')>20000 THEN RAISE EXCEPTION 'Integration scope exceeds row capacity' USING ERRCODE='22023';END IF;
 RETURN data||jsonb_build_object('fingerprint',encode(sha256(convert_to(data::text,'UTF8')),'hex'));
END;$$;
REVOKE ALL ON FUNCTION private.integration_source() FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.integration_source() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN IF NOT private.is_admin() THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501';END IF;RETURN private.integration_source();END;$$;
REVOKE ALL ON FUNCTION public.integration_source() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.integration_source() TO authenticated;
CREATE FUNCTION public.integration_acceptance_action(p_actor uuid,p_action text,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.integration_acceptance_runs;entry jsonb;status_value text;doc public.demonstration_readiness_reports;raw text;value jsonb;created boolean:=false;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_actor AND role='admin') THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock(230020);
 IF p_action='run' THEN
  SELECT * INTO r FROM public.integration_acceptance_runs WHERE request_id=(p_payload->>'request_id')::uuid;
  IF FOUND THEN RETURN jsonb_build_object('run',to_jsonb(r),'created',false);END IF;
  IF p_payload->>'environment' IS DISTINCT FROM 'synthetic_in_process' OR jsonb_array_length(p_payload->'results')<>20 THEN RAISE EXCEPTION 'Isolated fixed scenario set required' USING ERRCODE='22023';END IF;
  status_value:=CASE WHEN EXISTS(SELECT 1 FROM jsonb_array_elements(p_payload->'results')e WHERE e->>'status'='failed') THEN 'failed' WHEN EXISTS(SELECT 1 FROM jsonb_array_elements(p_payload->'results')e WHERE e->>'status'='blocked') THEN 'blocked' ELSE 'passed' END;
  INSERT INTO public.integration_acceptance_runs(request_id,scenario_version,baseline_commit,fixture_fingerprint,status,started_by,summary)
  VALUES((p_payload->>'request_id')::uuid,'integration-1.0.0',p_payload->>'baseline_commit',p_payload->>'fixture_fingerprint',status_value,p_actor,jsonb_build_object('environment','synthetic_in_process','seed',p_payload->>'seed')) RETURNING * INTO r;
  FOR entry IN SELECT * FROM jsonb_array_elements(p_payload->'results') LOOP
   INSERT INTO public.integration_acceptance_results(run_id,scenario_id,status,expected,actual,reason_codes,duration_ms)
   VALUES(r.id,entry->>'scenario_id',entry->>'status',entry->'expected',entry->'actual',ARRAY(SELECT jsonb_array_elements_text(entry->'reason_codes')),(entry->>'duration_ms')::integer);
  END LOOP;
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,details) VALUES(p_actor,'integration_acceptance_run','integration_acceptance_runs',r.id,jsonb_build_object('status',r.status));
  RETURN jsonb_build_object('run',to_jsonb(r),'created',true);
 ELSIF p_action='report' THEN
  LOCK TABLE public.facilities,public.accessibility_features,public.accessibility_reports,public.accessibility_score_snapshots,public.scoring_review_batches,public.scoring_review_items,public.scoring_review_evidence,public.remediation_cases,public.remediation_events,public.remediation_resolution_attempts,public.remediation_validations,public.remediation_escalation_events,public.remediation_escalation_acknowledgments,public.internal_readiness_snapshots,public.facility_quality_findings,public.audit_logs IN SHARE MODE;
  IF p_payload->>'source_fingerprint' IS DISTINCT FROM (private.integration_source()->>'fingerprint') THEN RAISE EXCEPTION 'Integration sources changed' USING ERRCODE='PT409';END IF;
  raw:=p_payload->>'canonical_manifest';value:=raw::jsonb;
  INSERT INTO public.demonstration_readiness_reports(policy_version,acceptance_run_id,input_fingerprint,source_fingerprint,manifest,canonical_manifest,manifest_sha256,created_by)
  VALUES('demonstration-readiness-1.0.0',(value->'provenance'->>'run_id')::uuid,value->>'input_fingerprint',p_payload->>'source_fingerprint',value,raw,encode(sha256(convert_to(raw,'UTF8')),'hex'),p_actor)
  ON CONFLICT(policy_version,input_fingerprint) DO NOTHING RETURNING * INTO doc;
  IF doc.id IS NULL THEN SELECT * INTO doc FROM public.demonstration_readiness_reports WHERE policy_version='demonstration-readiness-1.0.0' AND input_fingerprint=value->>'input_fingerprint';
  ELSE INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,details) VALUES(p_actor,'demonstration_readiness_report','demonstration_readiness_reports',doc.id,jsonb_build_object('fingerprint',doc.input_fingerprint));END IF;
  RETURN to_jsonb(doc);
 END IF;
 RAISE EXCEPTION 'Unknown action' USING ERRCODE='22023';
END;$$;
REVOKE ALL ON FUNCTION public.integration_acceptance_action(uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role,accesslyn_verification_worker;
GRANT EXECUTE ON FUNCTION public.integration_acceptance_action(uuid,text,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
