-- Run in SQL Editor as postgres. Temporary fixtures are rolled back.
BEGIN;
INSERT INTO public.facilities (id, name, category, latitude, longitude, status)
VALUES
    ('97a35dfb-67d6-4320-8436-c7e43671ea01', 'Day 7 fixture center', 'clinic', 1, 1, 'verified'),
    ('97a35dfb-67d6-4320-8436-c7e43671ea02', 'Day 7 fixture near', 'clinic', 1, 1.008, 'verified'),
    ('97a35dfb-67d6-4320-8436-c7e43671ea03', 'Day 7 fixture outside', 'clinic', 1, 1.012, 'verified'),
    ('97a35dfb-67d6-4320-8436-c7e43671ea04', 'Day 7 fixture pending', 'clinic', 1, 1.001, 'pending'),
    ('97a35dfb-67d6-4320-8436-c7e43671ea05', 'Day 7 fixture rejected', 'clinic', 1, 1.001, 'rejected'),
    ('97a35dfb-67d6-4320-8436-c7e43671ea06', 'Day 7 fixture coordinate edge', 'clinic', 90, 180, 'verified');

DO $$
BEGIN
    IF has_function_privilege('anon',
        'public.discover_facilities(integer,integer,text,double precision,double precision,double precision,double precision,double precision,double precision,double precision)',
        'EXECUTE') THEN
        RAISE EXCEPTION 'Anonymous execution is permitted';
    END IF;
END
$$;

SET LOCAL ROLE authenticated;
DO $$
DECLARE
    actual text[];
BEGIN
    SELECT array_agg(f.name ORDER BY f.distance_m, f.id)
    INTO actual
    FROM public.discover_facilities(p_lat => 1, p_lon => 1, p_radius_m => 1000) f;
    IF actual IS DISTINCT FROM ARRAY['Day 7 fixture center','Day 7 fixture near'] THEN
        RAISE EXCEPTION 'Radius or publication filter failed: %', actual;
    END IF;

    SELECT array_agg(f.name ORDER BY f.name) INTO actual
    FROM public.discover_facilities(p_min_lat => 0.99, p_min_lon => 0.99,
        p_max_lat => 1.01, p_max_lon => 1.008) f;
    IF actual IS DISTINCT FROM ARRAY['Day 7 fixture center','Day 7 fixture near'] THEN
        RAISE EXCEPTION 'Viewport or publication filter failed: %', actual;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.discover_facilities(p_lat => 90, p_lon => 180, p_radius_m => 10) f
        WHERE f.id = '97a35dfb-67d6-4320-8436-c7e43671ea06'
    ) THEN
        RAISE EXCEPTION 'Valid coordinate extremes were rejected';
    END IF;

    IF EXISTS (SELECT 1 FROM public.discover_facilities(p_lat => 1, p_lon => 1,
        p_radius_m => 1000, p_category => 'hospital')) THEN
        RAISE EXCEPTION 'Category filter failed';
    END IF;
END
$$;
RESET ROLE;

-- With a tiny fixture set the optimizer may prefer a sequential scan. Disable
-- it here only to check that each spatial predicate can use its index.
-- Isolate the radius predicate from the competing partial viewport index.
SET LOCAL enable_seqscan = off;
DO $$
DECLARE
    line text;
    radius_plan text := '';
    bounds_plan text := '';
BEGIN
    FOR line IN EXECUTE $plan$
        EXPLAIN SELECT id FROM public.facilities
            WHERE extensions.ST_DWithin(location,
                extensions.ST_SetSRID(extensions.ST_MakePoint(1, 1), 4326)::extensions.geography, 1000)
    $plan$ LOOP
        radius_plan := radius_plan || line;
    END LOOP;
    FOR line IN EXECUTE $plan$
        EXPLAIN SELECT id FROM public.facilities WHERE status = 'verified'
            AND location::extensions.geometry OPERATOR(extensions.&&)
                extensions.ST_MakeEnvelope(0.99, 0.99, 1.008, 1.01, 4326)
    $plan$ LOOP
        bounds_plan := bounds_plan || line;
    END LOOP;
    IF strpos(radius_plan, 'idx_facilities_location') = 0
        OR strpos(bounds_plan, 'idx_facilities_verified_viewport') = 0 THEN
        RAISE EXCEPTION 'Expected spatial index missing from plans: %; %', radius_plan, bounds_plan;
    END IF;
END
$$;

ROLLBACK;
SELECT 'Day 7 PostGIS and publication checks passed' AS result;
