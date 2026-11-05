-- As postgres, run after Day 2 migrations. All fixture records are rolled back.
BEGIN;
INSERT INTO public.facilities (id, name, category, latitude, longitude, status)
VALUES
    ('d8000000-0000-4000-8000-000000000001','Day 8 published fixture','clinic',1,1,'verified'),
    ('d8000000-0000-4000-8000-000000000002','Day 8 hidden fixture','clinic',1,1,'pending');
INSERT INTO public.accessibility_features (facility_id, feature_type, is_available, condition, details)
VALUES
    ('d8000000-0000-4000-8000-000000000001','wheelchair_ramp',true,'good','{"width_cm":120}'),
    ('d8000000-0000-4000-8000-000000000002','wheelchair_ramp',true,'good','{"width_cm":120}');
SET LOCAL ROLE authenticated;
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.facilities
        WHERE id = 'd8000000-0000-4000-8000-000000000001')
        OR NOT EXISTS (SELECT 1 FROM public.accessibility_features
        WHERE facility_id = 'd8000000-0000-4000-8000-000000000001') THEN
        RAISE EXCEPTION 'Published fixture was not visible';
    END IF;

    IF EXISTS (SELECT 1 FROM public.facilities
        WHERE id = 'd8000000-0000-4000-8000-000000000002')
        OR EXISTS (SELECT 1 FROM public.accessibility_features
        WHERE facility_id = 'd8000000-0000-4000-8000-000000000002') THEN
        RAISE EXCEPTION 'Unpublished fixture was visible';
    END IF;
END
$$;
RESET ROLE;
ROLLBACK;
SELECT 'Day 8 facility and feature visibility checks passed' AS result;
