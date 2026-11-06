BEGIN;

CREATE TABLE public.verification_assessments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    report_id uuid NOT NULL REFERENCES public.accessibility_reports(id) ON DELETE CASCADE,
    requested_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
    input_snapshot jsonb NOT NULL,
    result jsonb NOT NULL,
    input_fingerprint text NOT NULL CHECK (input_fingerprint ~ '^[a-f0-9]{64}$'),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX verification_assessment_history
    ON public.verification_assessments(report_id, created_at DESC, id DESC);
CREATE INDEX verification_assessment_fingerprint
    ON public.verification_assessments(report_id, input_fingerprint, created_at DESC, id DESC);

ALTER TABLE public.verification_assessments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.verification_assessments FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.verification_assessments TO authenticated;
CREATE POLICY verification_admin_read ON public.verification_assessments
    FOR SELECT TO authenticated USING ((SELECT private.is_admin()));

-- One SQL statement takes a coherent snapshot of all evidence without opening storage.
CREATE FUNCTION public.verification_evidence(p_report uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
DECLARE evidence jsonb;
BEGIN
    IF NOT private.is_admin() THEN
        RAISE EXCEPTION 'Administrator access required' USING ERRCODE = '42501';
    END IF;
    SELECT jsonb_build_object(
        'report_id', r.id, 'report_updated_at', r.updated_at,
        'facility_id', r.facility_id, 'feature_type', r.feature_type, 'status', r.status,
        'is_available', r.is_available, 'measurements', r.measurements,
        'image_ids', coalesce(photos.ids, '[]'::jsonb),
        'analyses', coalesce(photos.analyses, '[]'::jsonb), 'published', published.baseline
    ) INTO evidence
    FROM public.accessibility_reports r
    LEFT JOIN LATERAL (
        SELECT jsonb_agg(i.id ORDER BY i.id) AS ids,
            jsonb_agg(a.evidence ORDER BY i.id) FILTER (WHERE a.evidence IS NOT NULL) AS analyses
        FROM public.report_images i
        LEFT JOIN LATERAL (
            SELECT jsonb_build_object('job_id', j.id, 'image_id', j.image_id,
                'model_id', j.model_id, 'model_version', j.model_version,
                'prompt_version', j.prompt_version, 'findings', j.findings) AS evidence
            FROM public.ai_analysis_jobs j
            WHERE j.report_id = r.id AND j.image_id = i.id AND j.status = 'completed'
            ORDER BY j.completed_at DESC NULLS LAST, j.id DESC LIMIT 1
        ) a ON true
        WHERE i.report_id = r.id
    ) photos ON true
    LEFT JOIN LATERAL (
        SELECT jsonb_build_object('feature_id', f.id, 'published_at', f.published_at,
            'is_available', CASE WHEN 'is_available' = ANY(f.published_fields) THEN f.is_available END,
            'measurements', coalesce((SELECT jsonb_object_agg(k, v)
                FROM jsonb_each(f.details) AS detail(k, v)
                WHERE k = ANY(f.published_fields)), '{}'::jsonb)) AS baseline
        FROM public.accessibility_features f
        JOIN public.facilities facility ON facility.id = f.facility_id
        WHERE f.facility_id = r.facility_id AND f.feature_type = r.feature_type
            AND facility.status = 'verified' AND f.published_at IS NOT NULL
        ORDER BY f.published_at DESC, f.id DESC LIMIT 1
    ) published ON true
    WHERE r.id = p_report;
    IF evidence IS NULL THEN
        RAISE EXCEPTION 'Report not found' USING ERRCODE = 'PT404';
    END IF;
    RETURN evidence;
END;
$$;

CREATE FUNCTION public.save_verification_assessment(p_report uuid, p_admin uuid, p_snapshot jsonb,
    p_result jsonb, p_reuse boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE saved public.verification_assessments;
    fingerprint text := p_result->>'input_fingerprint';
    reused boolean := false;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_admin AND role = 'admin') THEN
        RAISE EXCEPTION 'Administrator access required' USING ERRCODE = '42501';
    END IF;
    PERFORM 1 FROM public.accessibility_reports WHERE id = p_report FOR KEY SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Report not found' USING ERRCODE = 'PT404';
    END IF;
    IF p_snapshot->>'report_id' IS DISTINCT FROM p_report::text
        OR fingerprint IS NULL OR fingerprint !~ '^[a-f0-9]{64}$'
        OR coalesce(p_result->>'outcome', '') NOT IN
            ('consistent', 'conflicting', 'insufficient_evidence', 'needs_human_review') THEN
        RAISE EXCEPTION 'Invalid verification snapshot' USING ERRCODE = '22023';
    END IF;

    PERFORM pg_advisory_xact_lock(hashtextextended(p_report::text || ':' || fingerprint, 0));
    IF p_reuse THEN
        SELECT * INTO saved FROM public.verification_assessments
        WHERE report_id = p_report AND input_fingerprint = fingerprint
        ORDER BY created_at DESC, id DESC LIMIT 1;
        reused := FOUND;
    END IF;
    IF NOT reused THEN
        INSERT INTO public.verification_assessments
            (report_id, requested_by, input_snapshot, result, input_fingerprint)
        VALUES (p_report, p_admin, p_snapshot, p_result, fingerprint) RETURNING * INTO saved;
    END IF;
    INSERT INTO public.audit_logs(actor_id, action, entity_type, entity_id, details)
    VALUES (p_admin, 'verification_assessed', 'verification_assessments', saved.id,
        jsonb_build_object('outcome', saved.result->>'outcome', 'reused', reused));
    RETURN jsonb_build_object('id', saved.id, 'reused', reused);
END;
$$;

REVOKE ALL ON FUNCTION public.verification_evidence(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verification_evidence(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.save_verification_assessment(uuid,uuid,jsonb,jsonb,boolean)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_verification_assessment(uuid,uuid,jsonb,jsonb,boolean) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
