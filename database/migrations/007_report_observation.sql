BEGIN;
ALTER TABLE public.accessibility_reports ADD COLUMN IF NOT EXISTS is_available boolean;
UPDATE storage.buckets SET file_size_limit = 5242880 WHERE id = 'report-images';
NOTIFY pgrst, 'reload schema';
COMMIT;
