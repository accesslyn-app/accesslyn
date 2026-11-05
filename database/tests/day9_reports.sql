BEGIN;
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM storage.buckets
        WHERE id = 'report-images' AND public = false AND file_size_limit = 5242880
    ) THEN
        RAISE EXCEPTION 'Report photo bucket is missing or incorrectly configured';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'accessibility_reports'
        AND column_name = 'is_available' AND data_type = 'boolean' AND is_nullable = 'YES'
    ) THEN
        RAISE EXCEPTION 'Nullable report availability is missing';
    END IF;
END
$$;
ROLLBACK;
SELECT 'Day 9 report schema and private photo limit checks passed' AS result;
