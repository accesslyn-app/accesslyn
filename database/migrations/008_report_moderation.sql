BEGIN;

-- Review rationale stays in admin-only audit records rather than owner-readable
-- report rows. The existing status trigger writes it in the same transaction.
CREATE OR REPLACE FUNCTION private.audit_status_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    payload jsonb;
BEGIN
    IF OLD.status IS DISTINCT FROM NEW.status THEN
        payload := jsonb_build_object('previous_status', OLD.status, 'new_status', NEW.status);
        IF TG_TABLE_NAME = 'accessibility_reports' AND OLD.status = 'pending'
            AND NEW.status IN ('verified', 'rejected') THEN
            payload := payload || jsonb_build_object(
                'review_note', nullif(current_setting('accesslyn.review_note', true), '')
            );
        END IF;
        INSERT INTO public.audit_logs(actor_id, action, entity_type, entity_id, details)
        VALUES (auth.uid(), 'status_changed', TG_TABLE_NAME, NEW.id, payload);
    END IF;
    RETURN NEW;
END
$$;

-- Admin report status updates now go through the conditional decision RPC.
REVOKE UPDATE ON public.accessibility_reports FROM authenticated;

CREATE OR REPLACE FUNCTION public.decide_accessibility_report(
    p_report_id uuid, p_decision text, p_review_note text
)
RETURNS TABLE(report_id uuid, status text, reviewed_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    new_status text;
    note text := btrim(coalesce(p_review_note, ''), E' \t\r\n');
    previous_note text := current_setting('accesslyn.review_note', true);
    changed_id uuid;
BEGIN
    IF NOT private.is_admin() THEN
        RAISE EXCEPTION 'Administrator access required' USING ERRCODE = '42501';
    END IF;
    IF p_report_id IS NULL OR p_decision IS NULL OR p_decision NOT IN ('approve', 'reject')
        OR char_length(note) NOT BETWEEN 1 AND 1000 THEN
        RAISE EXCEPTION 'A decision and review note are required' USING ERRCODE = '22023';
    END IF;

    new_status := CASE WHEN p_decision = 'approve' THEN 'verified' ELSE 'rejected' END;
    PERFORM set_config('accesslyn.review_note', note, true);
    UPDATE public.accessibility_reports AS report
    SET status = new_status
    WHERE report.id = p_report_id AND report.status = 'pending'
    RETURNING report.id INTO changed_id;
    PERFORM set_config('accesslyn.review_note', coalesce(previous_note, ''), true);

    IF changed_id IS NULL THEN
        IF EXISTS (SELECT 1 FROM public.accessibility_reports WHERE id = p_report_id) THEN
            RAISE EXCEPTION 'Report is no longer pending' USING ERRCODE = 'PT409';
        END IF;
        RAISE EXCEPTION 'Report not found' USING ERRCODE = 'PT404';
    END IF;
    RETURN QUERY SELECT changed_id, new_status, now();
END
$$;

CREATE OR REPLACE FUNCTION public.moderation_summary()
RETURNS TABLE(total_reports bigint, pending_reports bigint, verified_reports bigint,
    rejected_reports bigint, total_facilities bigint)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
BEGIN
    IF NOT private.is_admin() THEN
        RAISE EXCEPTION 'Administrator access required' USING ERRCODE = '42501';
    END IF;
    RETURN QUERY SELECT count(*), count(*) FILTER (WHERE r.status = 'pending'),
        count(*) FILTER (WHERE r.status = 'verified'), count(*) FILTER (WHERE r.status = 'rejected'),
        (SELECT count(*) FROM public.facilities)
    FROM public.accessibility_reports r;
END
$$;

REVOKE ALL ON FUNCTION public.decide_accessibility_report(uuid, text, text),
    public.moderation_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_accessibility_report(uuid, text, text),
    public.moderation_summary() TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
