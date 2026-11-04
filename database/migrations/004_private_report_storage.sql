-- Private photographs: <user UUID>/<report UUID>/<filename>.
BEGIN;
INSERT INTO storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
VALUES ('report-images', 'report-images', false, 10485760,
 ARRAY['image/jpeg','image/png','image/webp']);
CREATE FUNCTION private.can_access_report_image(object_name text, pending_only boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT array_length(string_to_array(object_name, '/'),1) = 3
 AND split_part(object_name, '/',3) NOT IN ('', '.', '..')
 AND EXISTS (SELECT 1 FROM public.accessibility_reports r
  WHERE r.id::text = split_part(object_name, '/',2)
  AND r.user_id::text = split_part(object_name, '/',1)
  AND ((r.user_id = (SELECT auth.uid()) AND (NOT pending_only OR r.status = 'pending'))
   OR (NOT pending_only AND private.is_admin())));
$$;
REVOKE ALL ON FUNCTION private.can_access_report_image(text,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.can_access_report_image(text,boolean) TO authenticated;
CREATE POLICY report_photos_read ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'report-images' AND private.can_access_report_image(name,false));
CREATE POLICY report_photos_upload ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'report-images' AND private.can_access_report_image(name,true));
CREATE POLICY report_photos_remove ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'report-images' AND private.can_access_report_image(name,true));
-- No UPDATE policy: uploaded evidence cannot be overwritten via upsert.
COMMIT;
