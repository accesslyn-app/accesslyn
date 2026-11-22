-- Day 31: owner-only profile details and private profile photographs.
BEGIN;
ALTER TABLE public.profiles ADD COLUMN bio text NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN avatar_path text;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_bio_length CHECK (char_length(bio) <= 280);
ALTER TABLE public.profiles ADD CONSTRAINT profiles_avatar_owner CHECK (
 avatar_path IS NULL OR avatar_path ~ ('^' || id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$')
);
-- Existing owner-only UPDATE RLS remains in force. No role/id/date grants.
GRANT UPDATE (bio, avatar_path) ON public.profiles TO authenticated;
INSERT INTO storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
VALUES ('profile-avatars','profile-avatars',false,2097152,ARRAY['image/jpeg']);
CREATE POLICY profile_avatars_read ON storage.objects FOR SELECT TO authenticated
USING (bucket_id='profile-avatars' AND (storage.foldername(name))[1]=(SELECT auth.uid())::text);
CREATE POLICY profile_avatars_insert ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id='profile-avatars'
 AND (storage.foldername(name))[1]=(SELECT auth.uid())::text
 AND array_length(storage.foldername(name),1)=1
 AND storage.filename(name) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$');
CREATE POLICY profile_avatars_delete ON storage.objects FOR DELETE TO authenticated
USING (bucket_id='profile-avatars' AND (storage.foldername(name))[1]=(SELECT auth.uid())::text);
-- Every upload uses a new immutable path; no UPDATE/upsert access is granted.
COMMIT;
