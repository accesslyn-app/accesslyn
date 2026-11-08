BEGIN;

CREATE TABLE public.accessibility_score_snapshots (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    facility_id uuid NOT NULL REFERENCES public.facilities(id) ON DELETE CASCADE,
    scoring_model_version text NOT NULL,
    input_fingerprint text NOT NULL CHECK (input_fingerprint ~ '^[a-f0-9]{64}$'),
    source_version text NOT NULL,
    input_snapshot jsonb NOT NULL,
    result jsonb NOT NULL,
    calculated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
    calculated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(facility_id,scoring_model_version,input_fingerprint),
    CHECK(jsonb_typeof(result)='object' AND result ?& ARRAY['status','score','coverage','input_fingerprint','scoring_model_version','facility_id']),
    CHECK(result->>'input_fingerprint'=input_fingerprint AND result->>'scoring_model_version'=scoring_model_version
        AND result->>'facility_id'=facility_id::text),
    CHECK((result->>'status'='computed') = (result->'score'<>'null'::jsonb)),
    CHECK(result->>'status' IN ('computed','insufficient_coverage','unsupported')),
    CHECK(jsonb_typeof(result->'coverage')='number' AND (result->>'coverage')::numeric BETWEEN 0 AND 100),
    CHECK(result->'score'='null'::jsonb OR
        (jsonb_typeof(result->'score')='number' AND (result->>'score')::numeric BETWEEN 0 AND 100))
);
CREATE INDEX accessibility_score_history ON public.accessibility_score_snapshots(facility_id,calculated_at DESC,id DESC);
ALTER TABLE public.accessibility_score_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.accessibility_score_snapshots FROM PUBLIC,anon,authenticated,service_role,accesslyn_verification_worker;
GRANT SELECT ON public.accessibility_score_snapshots TO authenticated;
CREATE POLICY score_admin_read ON public.accessibility_score_snapshots
    FOR SELECT TO authenticated USING ((SELECT private.is_admin()));

CREATE FUNCTION private.scoring_evidence(p_facility uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
DECLARE snapshot jsonb;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.facilities WHERE id=p_facility AND status='verified') THEN
        RAISE EXCEPTION 'Published facility not found' USING ERRCODE='PT404';
    END IF;
    SELECT jsonb_build_object('facility_id',p_facility,'features',coalesce(jsonb_agg(
        jsonb_build_object(
            'id',f.id,'feature_type',f.feature_type,'published_at',f.published_at,
            'is_available',CASE WHEN 'is_available'=ANY(f.published_fields) THEN f.is_available END,
            'measurements',coalesce((SELECT jsonb_object_agg(k,v) FROM jsonb_each(f.details) AS kv(k,v)
                WHERE k=ANY(f.published_fields) AND k IN ('width_cm','height_cm','length_cm','door_width_cm','slope_percent')), '{}'::jsonb),
            'publications',coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'published_at',a.created_at)
                ORDER BY a.id) FROM public.audit_logs a
                WHERE a.action='feature_published' AND a.entity_type='accessibility_reports'
                    AND a.details->>'facility_id'=p_facility::text AND a.details->>'feature_id'=f.id::text),'[]'::jsonb)
        ) ORDER BY f.feature_type,f.id), '[]'::jsonb))
    INTO snapshot FROM public.accessibility_features f
    WHERE f.facility_id=p_facility AND f.published_at IS NOT NULL
        AND cardinality(f.published_fields)>0;
    RETURN jsonb_build_object('evidence',snapshot,'source_version',md5(snapshot::text));
END;
$$;
REVOKE ALL ON FUNCTION private.scoring_evidence(uuid) FROM PUBLIC,anon,authenticated,service_role,accesslyn_verification_worker;

CREATE FUNCTION public.scoring_evidence(p_facility uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
BEGIN
    IF NOT private.is_admin() THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
    RETURN private.scoring_evidence(p_facility);
END;
$$;
REVOKE ALL ON FUNCTION public.scoring_evidence(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.scoring_evidence(uuid) TO authenticated;

CREATE FUNCTION public.save_accessibility_score(
    p_facility uuid,p_admin uuid,p_source_version text,p_result jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE latest jsonb; saved public.accessibility_score_snapshots; reused boolean := false; feature_type text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=p_admin AND role='admin') THEN
        RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501';
    END IF;
    PERFORM 1 FROM public.facilities WHERE id=p_facility AND status='verified' FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Published facility not found' USING ERRCODE='PT404'; END IF;
    -- Match Day 11's publication locks, including categories with no existing row.
    FOREACH feature_type IN ARRAY ARRAY['accessible_entrance','accessible_parking','accessible_toilet',
        'elevator','handrail','tactile_paving','wheelchair_ramp'] LOOP
        PERFORM pg_advisory_xact_lock(hashtextextended(p_facility::text||':'||feature_type,0));
    END LOOP;
    latest := private.scoring_evidence(p_facility);
    IF p_source_version IS DISTINCT FROM latest->>'source_version' THEN
        RAISE EXCEPTION 'Scoring preview is stale' USING ERRCODE='PT409';
    END IF;
    IF p_result->>'facility_id' IS DISTINCT FROM p_facility::text
        OR p_result->>'scoring_model_version' IS DISTINCT FROM 'demo-1.0.0'
        OR coalesce(p_result->>'input_fingerprint','') !~ '^[a-f0-9]{64}$' THEN
        RAISE EXCEPTION 'Invalid scoring result' USING ERRCODE='22023';
    END IF;
    SELECT * INTO saved FROM public.accessibility_score_snapshots
        WHERE facility_id=p_facility AND scoring_model_version=p_result->>'scoring_model_version'
            AND input_fingerprint=p_result->>'input_fingerprint';
    reused := FOUND;
    IF NOT reused THEN
        PERFORM pg_advisory_xact_lock(hashtextextended('score-save:'||p_admin::text,0));
        IF EXISTS (SELECT 1 FROM public.audit_logs WHERE actor_id=p_admin AND action='accessibility_score_saved'
            AND created_at>clock_timestamp()-interval '5 seconds') THEN
            RAISE EXCEPTION 'Wait before saving another score' USING ERRCODE='PT429';
        END IF;
        INSERT INTO public.accessibility_score_snapshots(
            facility_id,scoring_model_version,input_fingerprint,source_version,input_snapshot,result,calculated_by)
        VALUES(p_facility,p_result->>'scoring_model_version',p_result->>'input_fingerprint',
            p_source_version,latest->'evidence',p_result,p_admin) RETURNING * INTO saved;
        INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,details)
        VALUES(p_admin,'accessibility_score_saved','accessibility_score_snapshots',saved.id,
            jsonb_build_object('model_version',saved.scoring_model_version,'status',p_result->>'status'));
    END IF;
    RETURN jsonb_build_object('score_id',saved.id,'reused',reused);
END;
$$;
REVOKE ALL ON FUNCTION public.save_accessibility_score(uuid,uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role,accesslyn_verification_worker;
GRANT EXECUTE ON FUNCTION public.save_accessibility_score(uuid,uuid,text,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
