BEGIN;

CREATE TABLE public.ai_analysis_jobs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    image_id uuid NOT NULL REFERENCES public.report_images(id) ON DELETE CASCADE,
    report_id uuid NOT NULL REFERENCES public.accessibility_reports(id) ON DELETE CASCADE,
    requested_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
    status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'completed', 'failed')),
    model_id text NOT NULL,
    model_version text NOT NULL,
    prompt_version text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    started_at timestamptz,
    completed_at timestamptz,
    lease_until timestamptz,
    attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 2),
    findings jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(findings) = 'array' AND jsonb_array_length(findings) <= 6),
    error_code text CHECK (error_code IN ('image_too_large', 'invalid_image', 'image_unavailable',
        'provider_timeout', 'provider_unavailable', 'invalid_provider_output', 'worker_timeout'))
);

CREATE UNIQUE INDEX ai_analysis_active_photo ON public.ai_analysis_jobs(image_id)
    WHERE status IN ('queued', 'processing');
CREATE INDEX ai_analysis_history ON public.ai_analysis_jobs(report_id, created_at DESC, id DESC);
CREATE INDEX ai_analysis_queue ON public.ai_analysis_jobs(created_at, id)
    WHERE status IN ('queued', 'processing');

ALTER TABLE public.ai_analysis_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_analysis_jobs FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.ai_analysis_jobs TO authenticated;
GRANT SELECT, UPDATE ON public.ai_analysis_jobs TO service_role;
CREATE POLICY ai_analysis_admin_read ON public.ai_analysis_jobs
    FOR SELECT TO authenticated USING ((SELECT private.is_admin()));

CREATE FUNCTION public.enqueue_ai_analysis(p_report uuid, p_image uuid, p_admin uuid,
    p_model text, p_version text, p_prompt text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE job_id uuid;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_admin AND role = 'admin') THEN
        RAISE EXCEPTION 'Administrator required' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.accessibility_reports WHERE id = p_report) THEN
        RAISE EXCEPTION 'Report not found' USING ERRCODE = 'PT404';
    END IF;
    PERFORM 1 FROM public.report_images WHERE id = p_image AND report_id = p_report FOR KEY SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Image does not belong to the report' USING ERRCODE = 'PT422';
    END IF;
    INSERT INTO public.ai_analysis_jobs(image_id, report_id, requested_by, model_id, model_version, prompt_version)
        VALUES (p_image, p_report, p_admin, p_model, p_version, p_prompt)
        ON CONFLICT (image_id) WHERE status IN ('queued', 'processing') DO NOTHING
        RETURNING id INTO job_id;
    IF job_id IS NULL THEN
        RAISE EXCEPTION 'Analysis is already active' USING ERRCODE = 'PT409';
    END IF;
    RETURN job_id;
END;
$$;

CREATE FUNCTION public.claim_ai_analysis()
RETURNS TABLE(id uuid, image_id uuid, report_id uuid, attempt_count integer,
    model_id text, model_version text, prompt_version text)
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
    UPDATE public.ai_analysis_jobs AS job
       SET status = 'failed', error_code = 'worker_timeout', completed_at = now(), lease_until = NULL
     WHERE job.status = 'processing' AND job.lease_until <= now() AND job.attempt_count = 2;

    RETURN QUERY
    WITH next_job AS (
        SELECT job.id FROM public.ai_analysis_jobs AS job
        WHERE job.status = 'queued' OR (job.status = 'processing' AND job.lease_until <= now())
        ORDER BY job.created_at, job.id LIMIT 1 FOR UPDATE SKIP LOCKED
    )
    UPDATE public.ai_analysis_jobs AS job
       SET status = 'processing', started_at = coalesce(job.started_at, now()),
           lease_until = now() + interval '90 seconds', attempt_count = job.attempt_count + 1
      FROM next_job WHERE job.id = next_job.id
    RETURNING job.id, job.image_id, job.report_id, job.attempt_count,
        job.model_id, job.model_version, job.prompt_version;
END;
$$;

REVOKE ALL ON FUNCTION public.enqueue_ai_analysis(uuid,uuid,uuid,text,text,text),
    public.claim_ai_analysis() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.enqueue_ai_analysis(uuid,uuid,uuid,text,text,text),
    public.claim_ai_analysis() TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
