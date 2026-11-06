BEGIN;

ALTER TABLE public.verification_jobs ADD COLUMN retry_of_job_id uuid
    REFERENCES public.verification_jobs(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX verification_one_admin_retry
    ON public.verification_jobs(retry_of_job_id) WHERE retry_of_job_id IS NOT NULL;
GRANT SELECT (retry_of_job_id) ON public.verification_jobs TO authenticated;

CREATE TABLE public.verification_worker_heartbeats (
    worker_id uuid PRIMARY KEY,
    started_at timestamptz NOT NULL DEFAULT now(),
    last_seen_at timestamptz NOT NULL DEFAULT now(),
    status text NOT NULL CHECK (status IN ('idle','busy','stopping')),
    current_job_id uuid REFERENCES public.verification_jobs(id) ON DELETE SET NULL
);
CREATE INDEX verification_heartbeat_seen ON public.verification_worker_heartbeats(last_seen_at DESC);
ALTER TABLE public.verification_worker_heartbeats ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.verification_worker_heartbeats FROM PUBLIC,anon,authenticated,service_role,accesslyn_verification_worker;

CREATE INDEX verification_audit_job_events ON public.audit_logs(entity_id,created_at DESC,id DESC)
    WHERE entity_type='verification_jobs';

CREATE FUNCTION private.record_verification_created()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
    INSERT INTO public.audit_logs(action,entity_type,entity_id,details)
    VALUES('verification_created','verification_jobs',NEW.id,
        jsonb_build_object('retry_of_job_id',NEW.retry_of_job_id));
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.record_verification_created() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER verification_job_created AFTER INSERT ON public.verification_jobs
    FOR EACH ROW EXECUTE FUNCTION private.record_verification_created();

CREATE FUNCTION public.verification_heartbeat(p_worker uuid,p_status text,p_job uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
    IF p_worker IS NULL OR p_status IS NULL OR p_status NOT IN ('idle','busy','stopping') THEN
        RAISE EXCEPTION 'Invalid worker heartbeat' USING ERRCODE='22023';
    END IF;
    IF p_status='busy' AND NOT EXISTS (
        SELECT 1 FROM public.verification_jobs WHERE id=p_job AND worker_id=p_worker
            AND status='running' AND leased_until>now()
    ) THEN RETURN false; END IF;
    INSERT INTO public.verification_worker_heartbeats(worker_id,status,current_job_id)
    VALUES(p_worker,p_status,CASE WHEN p_status='busy' THEN p_job END)
    ON CONFLICT(worker_id) DO UPDATE SET last_seen_at=now(),status=excluded.status,
        current_job_id=excluded.current_job_id
    WHERE verification_worker_heartbeats.status<>'stopping';
    RETURN FOUND;
END;
$$;

CREATE FUNCTION public.settle_verification_job_owned(
    p_worker uuid,p_job uuid,p_token uuid,p_result jsonb,p_snapshot jsonb,p_error text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
    PERFORM 1 FROM public.verification_jobs WHERE id=p_job AND worker_id=p_worker
        AND claim_token=p_token AND status='running' AND leased_until>clock_timestamp() FOR UPDATE;
    IF NOT FOUND THEN RETURN false; END IF;
    RETURN public.settle_verification_job(p_job,p_token,p_result,p_snapshot,p_error);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.settle_verification_job(uuid,uuid,jsonb,jsonb,text)
    FROM accesslyn_verification_worker;
REVOKE ALL ON FUNCTION public.verification_heartbeat(uuid,text,uuid),
    public.settle_verification_job_owned(uuid,uuid,uuid,jsonb,jsonb,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.verification_heartbeat(uuid,text,uuid),
    public.settle_verification_job_owned(uuid,uuid,uuid,jsonb,jsonb,text) TO accesslyn_verification_worker;

CREATE FUNCTION public.verification_operations(p_hours integer,p_offline integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE since timestamptz; metrics jsonb;
BEGIN
    IF NOT private.is_admin() THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
    IF p_hours IS NULL OR p_hours NOT BETWEEN 1 AND 168 OR p_offline IS NULL OR p_offline NOT BETWEEN 1 AND 3600 THEN
        RAISE EXCEPTION 'Invalid metrics window' USING ERRCODE='22023';
    END IF;
    since := now()-make_interval(hours=>p_hours);
    SELECT jsonb_build_object(
        'queued',count(*) FILTER(WHERE status='queued'),
        'ready',count(*) FILTER(WHERE status='queued' AND available_at<=now()),
        'running',count(*) FILTER(WHERE status='running'),
        'stale_leases',count(*) FILTER(WHERE status='running' AND leased_until<=now()),
        'completed',count(*) FILTER(WHERE status='completed' AND completed_at>=since),
        'failed',count(*) FILTER(WHERE status='failed' AND completed_at>=since),
        'dead_letter',count(*) FILTER(WHERE status='dead_letter' AND completed_at>=since),
        'average_duration_seconds',avg(extract(epoch FROM completed_at-started_at))
            FILTER(WHERE status='completed' AND completed_at>=since AND completed_at>=started_at)
    ) INTO metrics FROM public.verification_jobs;
    RETURN metrics || (SELECT jsonb_build_object(
        'last_heartbeat_at',max(last_seen_at),
        'heartbeat_age_seconds',extract(epoch FROM now()-max(last_seen_at) FILTER(WHERE status<>'stopping')),
        'active_workers',count(*) FILTER(WHERE status<>'stopping' AND last_seen_at>now()-make_interval(secs=>p_offline))
    ) FROM public.verification_worker_heartbeats);
END;
$$;
REVOKE ALL ON FUNCTION public.verification_operations(integer,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.verification_operations(integer,integer) TO authenticated;

CREATE FUNCTION public.retry_verification_job(p_job uuid,p_admin uuid,p_fingerprint text,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE original public.verification_jobs; replacement uuid; assessment uuid; next_status text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=p_admin AND role='admin') THEN
        RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501';
    END IF;
    IF p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 1 AND 300
        OR p_reason ~* '://|sb_secret_|eyJ[a-zA-Z0-9_-]+\.' OR p_fingerprint IS NULL
        OR p_fingerprint !~ '^[a-f0-9]{64}$' THEN
        RAISE EXCEPTION 'Invalid recovery request' USING ERRCODE='PT422';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('verification-retry:'||p_admin::text,0));
    IF EXISTS (SELECT 1 FROM public.audit_logs WHERE actor_id=p_admin AND action='verification_admin_retry'
        AND created_at>clock_timestamp()-interval '5 seconds') THEN
        RAISE EXCEPTION 'Wait before retrying' USING ERRCODE='PT429';
    END IF;
    SELECT * INTO original FROM public.verification_jobs WHERE id=p_job FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Job not found' USING ERRCODE='PT404'; END IF;
    IF original.status<>'dead_letter' OR original.retry_of_job_id IS NOT NULL
        OR EXISTS (SELECT 1 FROM public.verification_jobs WHERE retry_of_job_id=p_job) THEN
        RAISE EXCEPTION 'Job is not eligible for another recovery' USING ERRCODE='PT409';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.accessibility_reports r JOIN public.facilities f ON f.id=r.facility_id
        WHERE r.id=original.report_id AND r.status IN ('pending','verified') AND f.status='verified'
    ) THEN RAISE EXCEPTION 'Source report is no longer eligible' USING ERRCODE='PT409'; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(original.report_id::text||':'||p_fingerprint,0));
    SELECT id INTO assessment FROM public.verification_assessments
        WHERE report_id=original.report_id AND input_fingerprint=p_fingerprint
        ORDER BY created_at DESC,id DESC LIMIT 1;
    next_status := CASE WHEN assessment IS NULL THEN 'queued' ELSE 'completed' END;
    INSERT INTO public.verification_jobs(report_id,input_fingerprint,retry_of_job_id,status,assessment_id,completed_at)
    VALUES(original.report_id,p_fingerprint,p_job,next_status,assessment,CASE WHEN assessment IS NOT NULL THEN now() END)
    ON CONFLICT (report_id,input_fingerprint) WHERE status IN ('queued','running') DO NOTHING
    RETURNING id INTO replacement;
    IF replacement IS NULL THEN RAISE EXCEPTION 'Equivalent job already active' USING ERRCODE='PT409'; END IF;
    INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,details)
    VALUES
        (p_admin,'verification_admin_retry','verification_jobs',p_job,
            jsonb_build_object('replacement_id',replacement,'reason',btrim(p_reason),'original_fingerprint',
                original.input_fingerprint,'current_fingerprint',p_fingerprint,'reused',assessment IS NOT NULL)),
        (p_admin,'verification_recovery_linked','verification_jobs',replacement,
            jsonb_build_object('retry_of_job_id',p_job,'reused',assessment IS NOT NULL));
    RETURN jsonb_build_object('original_job_id',p_job,'new_job_id',replacement,'status',next_status,'dry_run',true);
END;
$$;
REVOKE ALL ON FUNCTION public.retry_verification_job(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,accesslyn_verification_worker;
GRANT EXECUTE ON FUNCTION public.retry_verification_job(uuid,uuid,text,text) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
