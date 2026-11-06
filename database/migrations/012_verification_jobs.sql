BEGIN;

CREATE ROLE accesslyn_verification_worker NOLOGIN;
GRANT USAGE ON SCHEMA public TO accesslyn_verification_worker;

CREATE TABLE public.verification_jobs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    report_id uuid NOT NULL REFERENCES public.accessibility_reports(id) ON DELETE CASCADE,
    input_fingerprint text NOT NULL CHECK (input_fingerprint ~ '^[a-f0-9]{64}$'),
    status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','completed','failed','dead_letter')),
    attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 3),
    available_at timestamptz NOT NULL DEFAULT now(),
    leased_until timestamptz,
    claim_token uuid,
    worker_id uuid,
    assessment_id uuid REFERENCES public.verification_assessments(id) ON DELETE SET NULL,
    error_code text,
    created_at timestamptz NOT NULL DEFAULT now(),
    started_at timestamptz,
    completed_at timestamptz
);
CREATE UNIQUE INDEX verification_jobs_active ON public.verification_jobs(report_id,input_fingerprint)
    WHERE status IN ('queued','running');
CREATE INDEX verification_jobs_claim ON public.verification_jobs(available_at,created_at,id) WHERE status='queued';
CREATE INDEX verification_jobs_lease ON public.verification_jobs(leased_until) WHERE status='running';
CREATE INDEX verification_jobs_recent ON public.verification_jobs(created_at DESC,id DESC);
ALTER TABLE public.verification_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.verification_jobs FROM PUBLIC, anon, authenticated, service_role, accesslyn_verification_worker;
GRANT SELECT (id,report_id,status,attempt_count,available_at,worker_id,assessment_id,error_code,created_at,started_at,completed_at)
    ON public.verification_jobs TO authenticated;
CREATE POLICY verification_jobs_admin ON public.verification_jobs FOR SELECT TO authenticated
    USING ((SELECT private.is_admin()));

CREATE FUNCTION private.verification_job_evidence(p_report uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
DECLARE evidence jsonb;
BEGIN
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

REVOKE ALL ON FUNCTION private.verification_job_evidence(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.verification_evidence(p_report uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    IF NOT private.is_admin() THEN
        RAISE EXCEPTION 'Administrator access required' USING ERRCODE='42501';
    END IF;
    RETURN private.verification_job_evidence(p_report);
END;
$$;

CREATE FUNCTION public.verification_batch_evidence(p_limit integer,p_offset integer)
RETURNS SETOF jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    IF NOT private.is_admin() THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
    IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 25 OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 10000 THEN
        RAISE EXCEPTION 'Invalid batch range' USING ERRCODE='22023';
    END IF;
    RETURN QUERY SELECT private.verification_job_evidence(r.id)
    FROM public.accessibility_reports r JOIN public.facilities f ON f.id=r.facility_id
    WHERE r.status IN ('pending','verified') AND f.status='verified'
        AND (btrim(r.description)<>'' OR r.measurements<>'{}'::jsonb)
    ORDER BY r.updated_at DESC,r.id DESC LIMIT p_limit OFFSET p_offset;
END;
$$;
REVOKE ALL ON FUNCTION public.verification_batch_evidence(integer,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.verification_batch_evidence(integer,integer) TO authenticated;

CREATE FUNCTION public.enqueue_verification_jobs(p_admin uuid,p_jobs jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE added integer;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=p_admin AND role='admin') THEN
        RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501';
    END IF;
    IF jsonb_typeof(p_jobs) IS DISTINCT FROM 'array' OR jsonb_array_length(p_jobs)>25 THEN
        RAISE EXCEPTION 'Batch exceeds limit' USING ERRCODE='22023';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('verification-enqueue:' || p_admin::text,0));
    IF EXISTS (SELECT 1 FROM public.audit_logs WHERE actor_id=p_admin AND action='verification_batch'
        AND created_at>clock_timestamp()-interval '5 seconds') THEN
        RAISE EXCEPTION 'Wait before enqueuing again' USING ERRCODE='PT429';
    END IF;
    INSERT INTO public.verification_jobs(report_id,input_fingerprint)
    SELECT r.id,j.fingerprint FROM jsonb_to_recordset(p_jobs) AS j(report_id uuid,fingerprint text)
    JOIN public.accessibility_reports r ON r.id=j.report_id
    JOIN public.facilities f ON f.id=r.facility_id AND f.status='verified'
    WHERE r.status IN ('pending','verified')
      AND (btrim(r.description)<>'' OR r.measurements<>'{}'::jsonb)
      AND NOT EXISTS (SELECT 1 FROM public.verification_assessments a
        WHERE a.report_id=r.id AND a.input_fingerprint=j.fingerprint)
      AND NOT EXISTS (SELECT 1 FROM public.verification_jobs past
        WHERE past.report_id=r.id AND past.input_fingerprint=j.fingerprint AND past.status='dead_letter')
    ON CONFLICT (report_id,input_fingerprint) WHERE status IN ('queued','running') DO NOTHING;
    GET DIAGNOSTICS added = ROW_COUNT;
    INSERT INTO public.audit_logs(actor_id,action,entity_type,details)
    VALUES(p_admin,'verification_batch','verification_jobs',jsonb_build_object('enqueued',added));
    RETURN added;
END;
$$;

CREATE FUNCTION public.claim_verification_job(p_worker uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE claimed public.verification_jobs;
BEGIN
    WITH expired AS (
        SELECT id FROM public.verification_jobs WHERE status='running' AND leased_until<=now()
        ORDER BY leased_until LIMIT 25 FOR UPDATE SKIP LOCKED
    ), recovered AS (
        UPDATE public.verification_jobs j SET
            status=CASE WHEN attempt_count>=3 THEN 'dead_letter' ELSE 'queued' END,
            available_at=now()+make_interval(secs=>least(300,10*(1 << (attempt_count-1)))),
            completed_at=CASE WHEN attempt_count>=3 THEN now() END,
            error_code='lease_expired', leased_until=NULL,claim_token=NULL
        FROM expired WHERE j.id=expired.id RETURNING j.id,j.attempt_count,j.status
    )
    INSERT INTO public.audit_logs(action,entity_type,entity_id,details)
    SELECT 'verification_lease_expired','verification_jobs',id,jsonb_build_object('attempt',attempt_count,'status',status)
    FROM recovered;
    WITH next_job AS (
        SELECT id FROM public.verification_jobs WHERE status='queued' AND available_at<=now()
        ORDER BY available_at,created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED
    )
    UPDATE public.verification_jobs j SET status='running',attempt_count=attempt_count+1,
        started_at=coalesce(started_at,now()),leased_until=now()+interval '120 seconds',
        worker_id=p_worker,claim_token=gen_random_uuid()
    FROM next_job WHERE j.id=next_job.id RETURNING j.* INTO claimed;
    IF NOT FOUND THEN RETURN NULL; END IF;
    INSERT INTO public.audit_logs(action,entity_type,entity_id,details)
    VALUES ('verification_claimed','verification_jobs',claimed.id,jsonb_build_object('attempt',claimed.attempt_count));
    RETURN jsonb_build_object('id',claimed.id,'input_fingerprint',claimed.input_fingerprint,'claim_token',claimed.claim_token);
END;
$$;

CREATE FUNCTION public.verification_claim_evidence(p_job uuid,p_token uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE report uuid;
BEGIN
    SELECT j.report_id INTO report FROM public.verification_jobs j
    JOIN public.accessibility_reports r ON r.id=j.report_id
    JOIN public.facilities f ON f.id=r.facility_id AND f.status='verified'
    WHERE j.id=p_job AND j.claim_token=p_token AND j.status='running' AND j.leased_until>now()
      AND r.status IN ('pending','verified');
    IF NOT FOUND THEN RETURN NULL; END IF;
    RETURN private.verification_job_evidence(report);
END;
$$;

CREATE FUNCTION public.settle_verification_job(p_job uuid,p_token uuid,p_result jsonb,p_snapshot jsonb,p_error text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE job public.verification_jobs; assessment uuid; next_status text;
BEGIN
    SELECT * INTO job FROM public.verification_jobs WHERE id=p_job AND claim_token=p_token
        AND status='running' AND leased_until>clock_timestamp() FOR UPDATE;
    IF NOT FOUND THEN RETURN false; END IF;
    IF p_error IS NULL THEN
        IF p_result->>'input_fingerprint' IS DISTINCT FROM job.input_fingerprint
          OR p_snapshot->>'report_id' IS DISTINCT FROM job.report_id::text
          OR coalesce(p_result->>'outcome','') NOT IN ('consistent','conflicting','insufficient_evidence','needs_human_review') THEN
            RAISE EXCEPTION 'Invalid assessment' USING ERRCODE='22023';
        END IF;
        PERFORM pg_advisory_xact_lock(hashtextextended(job.report_id::text || ':' || job.input_fingerprint,0));
        IF job.leased_until<=clock_timestamp() THEN RETURN false; END IF;
        SELECT id INTO assessment FROM public.verification_assessments
        WHERE report_id=job.report_id AND input_fingerprint=job.input_fingerprint
        ORDER BY created_at DESC,id DESC LIMIT 1;
        IF NOT FOUND THEN
            INSERT INTO public.verification_assessments(report_id,input_snapshot,result,input_fingerprint)
            VALUES(job.report_id,p_snapshot,p_result,job.input_fingerprint) RETURNING id INTO assessment;
        END IF;
        next_status := 'completed';
    ELSIF p_error IN ('stale_evidence','report_ineligible','invalid_evidence') THEN
        next_status := 'failed';
    ELSIF p_error IN ('timeout','backend_unavailable') THEN
        next_status := CASE WHEN job.attempt_count>=3 THEN 'dead_letter' ELSE 'queued' END;
    ELSE
        RAISE EXCEPTION 'Invalid error code' USING ERRCODE='22023';
    END IF;
    UPDATE public.verification_jobs SET status=next_status,assessment_id=assessment,error_code=p_error,
        claim_token=NULL,leased_until=NULL,
        available_at=CASE WHEN next_status='queued' THEN now()+make_interval(secs=>least(300,10*(1 << (job.attempt_count-1)))) ELSE available_at END,
        completed_at=CASE WHEN next_status<>'queued' THEN now() END
    WHERE id=p_job;
    INSERT INTO public.audit_logs(action,entity_type,entity_id,details)
    VALUES('verification_settled','verification_jobs',p_job,
        jsonb_build_object('attempt',job.attempt_count,'status',next_status,'error_code',p_error));
    RETURN true;
END;
$$;

CREATE FUNCTION public.verification_job_summary()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
BEGIN
    IF NOT private.is_admin() THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
    RETURN (SELECT jsonb_build_object(
        'queued',count(*) FILTER (WHERE status='queued'),
        'running',count(*) FILTER (WHERE status='running'),
        'completed',count(*) FILTER (WHERE status='completed'),
        'failed',count(*) FILTER (WHERE status='failed'),
        'dead_letter',count(*) FILTER (WHERE status='dead_letter'),
        'last_completed_at',max(completed_at) FILTER (WHERE status='completed'),
        'terminal_24h',count(*) FILTER (WHERE status IN ('completed','failed','dead_letter') AND completed_at>=now()-interval '24 hours'),
        'completed_24h',count(*) FILTER (WHERE status='completed' AND completed_at>=now()-interval '24 hours')
    ) FROM public.verification_jobs);
END;
$$;

REVOKE ALL ON FUNCTION public.enqueue_verification_jobs(uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_verification_jobs(uuid,jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.claim_verification_job(uuid),public.verification_claim_evidence(uuid,uuid),
    public.settle_verification_job(uuid,uuid,jsonb,jsonb,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.claim_verification_job(uuid),public.verification_claim_evidence(uuid,uuid),
    public.settle_verification_job(uuid,uuid,jsonb,jsonb,text) TO accesslyn_verification_worker;
REVOKE ALL ON FUNCTION public.verification_job_summary() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.verification_job_summary() TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
