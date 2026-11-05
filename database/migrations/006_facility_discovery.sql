BEGIN;

-- A point's geometry bounding box is exact for a longitude/latitude viewport.
CREATE INDEX IF NOT EXISTS idx_facilities_verified_viewport
ON public.facilities USING gist ((location::extensions.geometry))
WHERE status = 'verified';

CREATE OR REPLACE FUNCTION public.discover_facilities(
    p_limit integer DEFAULT 50, p_offset integer DEFAULT 0,
    p_category text DEFAULT NULL,
    p_lat double precision DEFAULT NULL, p_lon double precision DEFAULT NULL,
    p_radius_m double precision DEFAULT NULL,
    p_min_lat double precision DEFAULT NULL, p_min_lon double precision DEFAULT NULL,
    p_max_lat double precision DEFAULT NULL, p_max_lon double precision DEFAULT NULL
)
RETURNS TABLE (
    id uuid, name text, category text, address text,
    latitude double precision, longitude double precision, status text,
    distance_m double precision
)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
    radius_args integer := num_nonnulls(p_lat, p_lon, p_radius_m);
    bounds_args integer := num_nonnulls(p_min_lat, p_min_lon, p_max_lat, p_max_lon);
    center extensions.geography;
BEGIN
    IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100
        OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 10000
        OR (p_category IS NOT NULL AND p_category NOT IN
            ('hospital', 'clinic', 'pharmacy', 'medical_center', 'other'))
        OR radius_args NOT IN (0, 3) OR bounds_args NOT IN (0, 4)
        OR (radius_args <> 0 AND bounds_args <> 0)
        OR (radius_args = 3 AND NOT (
            p_lat BETWEEN -90 AND 90 AND p_lon BETWEEN -180 AND 180
            AND p_radius_m > 0 AND p_radius_m <= 20000))
        OR (bounds_args = 4 AND NOT (
            p_min_lat >= -90 AND p_max_lat <= 90
            AND p_min_lon >= -180 AND p_max_lon <= 180
            AND p_max_lat - p_min_lat > 0 AND p_max_lat - p_min_lat <= 2
            AND p_max_lon - p_min_lon > 0 AND p_max_lon - p_min_lon <= 2))
    THEN
        RAISE EXCEPTION 'Invalid facility search parameters' USING ERRCODE = '22023';
    END IF;

    IF radius_args = 3 THEN
        center := extensions.ST_SetSRID(extensions.ST_MakePoint(p_lon, p_lat), 4326);
        RETURN QUERY
        SELECT f.id, f.name, f.category, f.address, f.latitude, f.longitude, f.status,
               extensions.ST_Distance(f.location, center)
        FROM public.facilities f
        WHERE f.status = 'verified' AND (p_category IS NULL OR f.category = p_category)
            AND extensions.ST_DWithin(f.location, center, p_radius_m)
        ORDER BY 8, f.id LIMIT p_limit OFFSET p_offset;
    ELSIF bounds_args = 4 THEN
        RETURN QUERY
        SELECT f.id, f.name, f.category, f.address, f.latitude, f.longitude, f.status,
               NULL::double precision
        FROM public.facilities f
        WHERE f.status = 'verified' AND (p_category IS NULL OR f.category = p_category)
            AND f.location::extensions.geometry OPERATOR(extensions.&&)
                extensions.ST_MakeEnvelope(p_min_lon, p_min_lat, p_max_lon, p_max_lat, 4326)
        ORDER BY f.name, f.id LIMIT p_limit OFFSET p_offset;
    ELSE
        RETURN QUERY
        SELECT f.id, f.name, f.category, f.address, f.latitude, f.longitude, f.status,
               NULL::double precision
        FROM public.facilities f
        WHERE f.status = 'verified' AND (p_category IS NULL OR f.category = p_category)
        ORDER BY f.name, f.id LIMIT p_limit OFFSET p_offset;
    END IF;
END
$$;

REVOKE ALL ON FUNCTION public.discover_facilities(integer, integer, text,
    double precision, double precision, double precision, double precision,
    double precision, double precision, double precision) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.discover_facilities(integer, integer, text,
    double precision, double precision, double precision, double precision,
    double precision, double precision, double precision) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
