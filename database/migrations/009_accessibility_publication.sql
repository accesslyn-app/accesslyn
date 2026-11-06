BEGIN;
ALTER TABLE public.accessibility_features
    ADD COLUMN IF NOT EXISTS published_at timestamptz,
    ADD COLUMN IF NOT EXISTS published_fields text[] NOT NULL DEFAULT '{}';
REVOKE INSERT, UPDATE, DELETE ON public.accessibility_features FROM authenticated;

CREATE UNIQUE INDEX IF NOT EXISTS idx_audit_publication_once
ON public.audit_logs(entity_id)
WHERE entity_type = 'accessibility_reports' AND action IN ('feature_published','publication_dismissed');

CREATE OR REPLACE FUNCTION private.publication_measurements(p_type text, p_values jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
    SELECT coalesce(jsonb_object_agg(key, value), '{}'::jsonb)
    FROM jsonb_each(CASE WHEN jsonb_typeof(p_values) = 'object' THEN p_values ELSE '{}'::jsonb END)
    WHERE key = ANY(CASE p_type
        WHEN 'wheelchair_ramp' THEN ARRAY['width_cm','length_cm','slope_percent']
        WHEN 'elevator' THEN ARRAY['door_width_cm','width_cm','length_cm']
        WHEN 'accessible_entrance' THEN ARRAY['door_width_cm']
        WHEN 'accessible_toilet' THEN ARRAY['door_width_cm','width_cm']
        WHEN 'tactile_paving' THEN ARRAY['length_cm','width_cm']
        WHEN 'handrail' THEN ARRAY['height_cm','length_cm']
        WHEN 'accessible_parking' THEN ARRAY['width_cm','length_cm']
        ELSE ARRAY[]::text[] END)
    AND CASE WHEN jsonb_typeof(value) = 'number' THEN
        (value::numeric > 0 AND value::numeric <= CASE WHEN key = 'slope_percent' THEN 100 ELSE 10000 END)
        ELSE false END;
$$;
REVOKE ALL ON FUNCTION private.publication_measurements(text,jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.publication_candidates(p_limit integer DEFAULT 20, p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
BEGIN
    IF NOT private.is_admin() THEN
        RAISE EXCEPTION 'Administrator access required' USING ERRCODE = '42501';
    END IF;
    IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 10000 THEN
        RAISE EXCEPTION 'Invalid pagination' USING ERRCODE = '22023';
    END IF;
    RETURN (
      WITH eligible AS (
        SELECT r.id AS report_id, r.facility_id, f.name AS facility_name, r.feature_type,
               (SELECT max(a.created_at) FROM public.audit_logs a
                WHERE a.entity_id=r.id AND a.entity_type='accessibility_reports'
                  AND a.action='status_changed' AND a.details->>'new_status'='verified') AS verified_at,
               r.created_at
        FROM public.accessibility_reports r JOIN public.facilities f ON f.id=r.facility_id
        WHERE r.status='verified' AND f.status='verified' AND NOT EXISTS (
            SELECT 1 FROM public.audit_logs a WHERE a.entity_id=r.id AND a.entity_type='accessibility_reports'
            AND a.action IN ('feature_published','publication_dismissed')
        )
      ), page AS (
        SELECT report_id, facility_id, facility_name, feature_type, verified_at,
            'unpublished' AS publication_status, created_at
        FROM eligible ORDER BY coalesce(verified_at,created_at) DESC, report_id DESC
        LIMIT p_limit OFFSET p_offset
      )
      SELECT jsonb_build_object('data', coalesce(
        (SELECT jsonb_agg(to_jsonb(page) - 'created_at' ORDER BY coalesce(verified_at,created_at) DESC,report_id DESC) FROM page),
        '[]'::jsonb), 'count',(SELECT count(*) FROM page), 'total',(SELECT count(*) FROM eligible),
        'limit',p_limit,'offset',p_offset)
    );
END
$$;

CREATE OR REPLACE FUNCTION public.accessibility_publication(
    p_report_id uuid, p_action text DEFAULT 'preview', p_version text DEFAULT NULL,
    p_reason text DEFAULT NULL, p_availability boolean DEFAULT false,
    p_measurements text[] DEFAULT '{}'
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    report public.accessibility_reports%ROWTYPE;
    feature public.accessibility_features%ROWTYPE;
    facility_name text;
    decision public.audit_logs%ROWTYPE;
    proposed jsonb;
    current_values jsonb;
    after_values jsonb;
    selected jsonb;
    old_details jsonb;
    selected_fields text[];
    version text;
    reason text := btrim(coalesce(p_reason,''), E' \t\r\n');
    action_name text;
    at_time timestamptz := now();
BEGIN
    IF NOT private.is_admin() THEN
        RAISE EXCEPTION 'Administrator access required' USING ERRCODE = '42501';
    END IF;
    IF p_action IS NULL OR p_action NOT IN ('preview','publish','dismiss') THEN
        RAISE EXCEPTION 'Invalid publication action' USING ERRCODE = '22023';
    END IF;

    IF p_action = 'preview' THEN
        SELECT * INTO report FROM public.accessibility_reports WHERE id=p_report_id;
    ELSE
        SELECT * INTO report FROM public.accessibility_reports WHERE id=p_report_id FOR UPDATE;
    END IF;
    IF report.id IS NULL THEN RAISE EXCEPTION 'Report not found' USING ERRCODE = 'PT404'; END IF;
    IF report.status <> 'verified' THEN RAISE EXCEPTION 'Report is not verified' USING ERRCODE = 'PT409'; END IF;
    IF p_action = 'preview' THEN
        SELECT name INTO facility_name FROM public.facilities WHERE id=report.facility_id AND status='verified';
    ELSE
        SELECT name INTO facility_name FROM public.facilities WHERE id=report.facility_id AND status='verified' FOR SHARE;
    END IF;
    IF facility_name IS NULL THEN RAISE EXCEPTION 'Facility is not published' USING ERRCODE = 'PT409'; END IF;

    SELECT * INTO decision FROM public.audit_logs WHERE entity_id=report.id
        AND entity_type='accessibility_reports' AND action IN ('feature_published','publication_dismissed');
    IF decision.id IS NOT NULL AND p_action <> 'preview' THEN
        RAISE EXCEPTION 'Publication already decided' USING ERRCODE = 'PT409';
    END IF;

    IF p_action = 'publish' THEN
        PERFORM pg_advisory_xact_lock(hashtextextended(report.facility_id::text || ':' || report.feature_type, 0));
        SELECT * INTO feature FROM public.accessibility_features
        WHERE facility_id=report.facility_id AND feature_type=report.feature_type FOR UPDATE;
    ELSE
        SELECT * INTO feature FROM public.accessibility_features
        WHERE facility_id=report.facility_id AND feature_type=report.feature_type;
    END IF;
    old_details := CASE WHEN jsonb_typeof(feature.details)='object' THEN feature.details ELSE '{}'::jsonb END;
    proposed := jsonb_build_object('is_available',report.is_available,
        'measurements',private.publication_measurements(report.feature_type,report.measurements));
    current_values := jsonb_build_object('is_available',feature.is_available,
        'measurements',private.publication_measurements(report.feature_type,old_details));
    version := md5(jsonb_build_array(feature.id,feature.updated_at,feature.is_available,
        feature.details,feature.published_fields,report.updated_at,proposed)::text);

    IF p_action = 'preview' THEN
        RETURN jsonb_build_object('report_id',report.id,'facility_id',report.facility_id,'facility_name',facility_name,
            'feature_type',report.feature_type,'current',current_values,'proposed',proposed,'version',version,
            'has_feature',feature.id IS NOT NULL,
            'publication_status',CASE decision.action WHEN 'feature_published' THEN 'published'
                WHEN 'publication_dismissed' THEN 'dismissed' ELSE 'unpublished' END);
    END IF;
    IF char_length(reason) NOT BETWEEN 1 AND 1000 THEN
        RAISE EXCEPTION 'A publication reason is required' USING ERRCODE = '22023';
    END IF;

    IF p_action = 'publish' THEN
        IF report.feature_type NOT IN ('wheelchair_ramp','elevator','accessible_entrance',
            'accessible_toilet','tactile_paving','handrail','accessible_parking') THEN
            RAISE EXCEPTION 'Report feature type is not supported' USING ERRCODE = '22023';
        END IF;
        IF p_version IS DISTINCT FROM version THEN
            RAISE EXCEPTION 'Publication preview is stale' USING ERRCODE = 'PT409';
        END IF;
        IF p_availability IS NULL OR p_measurements IS NULL OR array_position(p_measurements,NULL) IS NOT NULL
            OR (p_availability AND report.is_available IS NULL)
            OR (NOT p_availability AND (feature.id IS NULL OR cardinality(p_measurements)=0))
            OR NOT (proposed->'measurements' ?& p_measurements) THEN
            RAISE EXCEPTION 'Select valid observed fields; a new feature needs availability' USING ERRCODE = '22023';
        END IF;
        SELECT coalesce(jsonb_object_agg(key,value),'{}'::jsonb) INTO selected
        FROM jsonb_each(proposed->'measurements') WHERE key=ANY(p_measurements);
        selected_fields := p_measurements || CASE WHEN p_availability THEN ARRAY['is_available'] ELSE ARRAY[]::text[] END;

        IF feature.id IS NULL THEN
            INSERT INTO public.accessibility_features(facility_id,feature_type,is_available,details,published_at,published_fields)
            VALUES (report.facility_id,report.feature_type,report.is_available,selected,at_time,selected_fields)
            RETURNING * INTO feature;
        ELSE
            UPDATE public.accessibility_features f SET
              is_available=CASE WHEN p_availability THEN report.is_available ELSE f.is_available END,
              details=CASE WHEN cardinality(p_measurements)>0 THEN old_details || selected ELSE f.details END,
              published_at=at_time,
              published_fields=ARRAY(SELECT DISTINCT field FROM unnest(f.published_fields || selected_fields) AS field ORDER BY field)
            WHERE id=feature.id RETURNING * INTO feature;
        END IF;
        after_values := jsonb_build_object('is_available',feature.is_available,
            'measurements',private.publication_measurements(report.feature_type,feature.details));
        action_name := 'feature_published';
    ELSE
        action_name := 'publication_dismissed';
    END IF;

    INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,details)
    VALUES (auth.uid(),action_name,'accessibility_reports',report.id,jsonb_build_object(
        'facility_id',report.facility_id,'facility_name',facility_name,'feature_id',feature.id,
        'feature_type',report.feature_type,'reason',reason,'source_version',version,
        'previous_values',current_values,'published_values',after_values,'selected_fields',selected_fields
    ));
    RETURN jsonb_build_object('report_id',report.id,
        'publication_status',CASE WHEN p_action='publish' THEN 'published' ELSE 'dismissed' END,
        'performed_at',at_time);
END
$$;

REVOKE ALL ON FUNCTION public.publication_candidates(integer,integer),
    public.accessibility_publication(uuid,text,text,text,boolean,text[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.publication_candidates(integer,integer),
    public.accessibility_publication(uuid,text,text,text,boolean,text[]) TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
