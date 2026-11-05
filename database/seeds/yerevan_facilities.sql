-- Run as the project owner after reviewing docs/data-sources.md.
-- Verified refers to directory publication of a sourced location only.
-- Keep existing records and skip matches by either stable ID or name/address.
BEGIN;
LOCK public.facilities IN SHARE ROW EXCLUSIVE MODE;
WITH source(id, name, category, address, latitude, longitude) AS (
    VALUES
    ('94cc7100-65f3-5635-923d-07fdde6923f1'::uuid, 'Nairi Medical Center', 'medical_center', '21 Paronyan Street, Yerevan', 40.18382, 44.49897),
    ('94cc7100-65f3-5635-923d-07fdde6923f2'::uuid, 'Erebuni Medical Center', 'medical_center', '14 Titogradyan Street, Yerevan', 40.13062, 44.52336),
    ('94cc7100-65f3-5635-923d-07fdde6923f3'::uuid, 'Astghik Medical Center', 'medical_center', '28/1 Daniel Varuzhan Street, Yerevan', 40.17227, 44.46491),
    ('94cc7100-65f3-5635-923d-07fdde6923f4'::uuid, 'Armenia Medical Center', 'medical_center', '6 Margaryan Street, Yerevan', 40.20742, 44.47846),
    ('94cc7100-65f3-5635-923d-07fdde6923f5'::uuid, 'Muratsan University Hospital', 'hospital', '114 Muratsan Street, Yerevan', 40.14896, 44.51545)
), valid AS (
    SELECT * FROM source
    WHERE trim(name) <> '' AND trim(address) <> ''
      AND category IN ('hospital', 'clinic', 'pharmacy', 'medical_center', 'other')
      AND latitude BETWEEN 40.0 AND 40.4 AND longitude BETWEEN 44.2 AND 44.8
), inserted AS (
    INSERT INTO public.facilities (id, name, category, address, latitude, longitude, status)
    SELECT s.id, s.name, s.category, s.address, s.latitude, s.longitude, 'verified'
    FROM valid s
    WHERE NOT EXISTS (
        SELECT 1 FROM public.facilities f
        WHERE f.id = s.id OR (lower(trim(f.name)) = lower(trim(s.name))
            AND lower(trim(f.address)) = lower(trim(s.address)))
    )
    ON CONFLICT (id) DO NOTHING
    RETURNING id
)
SELECT (SELECT count(*) FROM inserted) AS imported,
       (SELECT count(*) FROM valid) - (SELECT count(*) FROM inserted) AS skipped,
       (SELECT count(*) FROM source) - (SELECT count(*) FROM valid) AS rejected;
COMMIT;
