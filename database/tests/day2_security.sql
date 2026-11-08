-- Run as postgres in the Supabase SQL Editor after migrations 001-005.
-- All fixtures and role changes are rolled back; no accounts or data persist.
BEGIN;
INSERT INTO auth.users(id, email, raw_user_meta_data) VALUES
 ('d2000000-0000-4000-8000-000000000001','day2-a@example.invalid','{"full_name":"Day 2 A", "role":"admin"}'),
 ('d2000000-0000-4000-8000-000000000002','day2-b@example.invalid','{"full_name":"Day 2 B"}'),
 ('d2000000-0000-4000-8000-000000000003','day2-admin@example.invalid','{}');
DO $$ BEGIN
 IF (SELECT role FROM public.profiles WHERE id='d2000000-0000-4000-8000-000000000001') <> 'user'
 THEN RAISE EXCEPTION 'Registration trusted user-supplied role'; END IF;
 IF (SELECT full_name FROM public.profiles WHERE id='d2000000-0000-4000-8000-000000000001') <> 'Day 2 A'
 THEN RAISE EXCEPTION 'Profile trigger did not copy name'; END IF;
END $$;
-- Only the privileged migration connection can assign an administrator.
UPDATE public.profiles SET role='admin' WHERE id='d2000000-0000-4000-8000-000000000003';
INSERT INTO public.facilities(id,name,category,latitude,longitude,status) VALUES
 ('d2100000-0000-4000-8000-000000000001','DAY2 TEST VERIFIED','clinic',40.1811,44.5136,'verified'),
 ('d2100000-0000-4000-8000-000000000002','DAY2 TEST PENDING','clinic',40.1900,44.5200,'pending');
INSERT INTO public.accessibility_features(facility_id,feature_type,is_available) VALUES
 ('d2100000-0000-4000-8000-000000000001','wheelchair_ramp',true),
 ('d2100000-0000-4000-8000-000000000002','wheelchair_ramp',true);
SET LOCAL ROLE anon;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.facilities WHERE id::text LIKE 'd2100000-%') <> 1
 THEN RAISE EXCEPTION 'Anonymous facility visibility failed'; END IF;
 IF (SELECT count(*) FROM public.accessibility_features WHERE facility_id::text LIKE 'd2100000-%') <> 1
 THEN RAISE EXCEPTION 'Anonymous feature visibility failed'; END IF;
 BEGIN PERFORM * FROM public.profiles; RAISE EXCEPTION 'Anonymous profiles exposed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN INSERT INTO public.facilities(name,category,latitude,longitude) VALUES('DENIED','clinic',0,0);
 RAISE EXCEPTION 'Anonymous write allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub','d2000000-0000-4000-8000-000000000001',true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.profiles WHERE id::text LIKE 'd2000000-%') <> 1
 THEN RAISE EXCEPTION 'Profile isolation failed'; END IF;
 IF private.is_admin() THEN RAISE EXCEPTION 'User treated as administrator'; END IF;
 BEGIN UPDATE public.profiles SET role='admin' WHERE id=auth.uid();
 RAISE EXCEPTION 'Role escalation allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
UPDATE public.profiles SET full_name='Day 2 updated' WHERE id=auth.uid();
INSERT INTO public.accessibility_reports(id,facility_id,user_id,feature_type,description) VALUES
 ('d2200000-0000-4000-8000-000000000001','d2100000-0000-4000-8000-000000000001',
 'd2000000-0000-4000-8000-000000000001','wheelchair_ramp','Temporary test report');
INSERT INTO public.report_images(report_id,storage_path) VALUES
 ('d2200000-0000-4000-8000-000000000001','d2000000-0000-4000-8000-000000000001/d2200000-0000-4000-8000-000000000001/entrance.jpg');
DO $$ BEGIN
 IF NOT private.can_access_report_image('d2000000-0000-4000-8000-000000000001/d2200000-0000-4000-8000-000000000001/entrance.jpg',true)
 THEN RAISE EXCEPTION 'Owner upload rejected'; END IF;
 IF private.can_access_report_image('d2000000-0000-4000-8000-000000000002/d2200000-0000-4000-8000-000000000001/entrance.jpg',true)
 THEN RAISE EXCEPTION 'Forged photo path accepted'; END IF;
 BEGIN INSERT INTO public.accessibility_reports(facility_id,user_id,feature_type,description,status)
 VALUES('d2100000-0000-4000-8000-000000000001',auth.uid(),'wheelchair_ramp','DENIED','verified');
 RAISE EXCEPTION 'Self-verification allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN INSERT INTO public.accessibility_reports(facility_id,user_id,feature_type,description)
 VALUES('d2100000-0000-4000-8000-000000000001','d2000000-0000-4000-8000-000000000002','wheelchair_ramp','DENIED');
 RAISE EXCEPTION 'Report impersonation allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF EXISTS(SELECT 1 FROM public.audit_logs) THEN RAISE EXCEPTION 'Audit logs exposed'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','d2000000-0000-4000-8000-000000000002',true);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.accessibility_reports WHERE id='d2200000-0000-4000-8000-000000000001')
 THEN RAISE EXCEPTION 'Other user report exposed'; END IF;
 IF EXISTS(SELECT 1 FROM public.report_images WHERE report_id='d2200000-0000-4000-8000-000000000001')
 THEN RAISE EXCEPTION 'Other user image metadata exposed'; END IF;
 IF private.can_access_report_image('d2000000-0000-4000-8000-000000000001/d2200000-0000-4000-8000-000000000001/entrance.jpg',false)
 THEN RAISE EXCEPTION 'Other user photo exposed'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','d2000000-0000-4000-8000-000000000003',true);
DO $$ BEGIN
 IF NOT private.is_admin() THEN RAISE EXCEPTION 'Administrator lookup failed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.accessibility_reports WHERE id='d2200000-0000-4000-8000-000000000001')
 THEN RAISE EXCEPTION 'Administrator review denied'; END IF;
 IF NOT private.can_access_report_image('d2000000-0000-4000-8000-000000000001/d2200000-0000-4000-8000-000000000001/entrance.jpg',false)
 THEN RAISE EXCEPTION 'Administrator photo review denied'; END IF;
END $$;
DO $$ BEGIN
 IF to_regprocedure('public.decide_accessibility_report(uuid,text,text)') IS NOT NULL THEN
  PERFORM public.decide_accessibility_report('d2200000-0000-4000-8000-000000000001','approve','Day 2 security fixture');
 ELSE
  UPDATE public.accessibility_reports SET status='verified' WHERE id='d2200000-0000-4000-8000-000000000001';
 END IF;
END $$;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.audit_logs WHERE entity_id='d2200000-0000-4000-8000-000000000001'
 AND details->>'new_status'='verified' AND actor_id=auth.uid())
 THEN RAISE EXCEPTION 'Moderation audit missing'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','d2000000-0000-4000-8000-000000000001',true);
DO $$ BEGIN
 IF private.can_access_report_image('d2000000-0000-4000-8000-000000000001/d2200000-0000-4000-8000-000000000001/entrance.jpg',true)
 THEN RAISE EXCEPTION 'Verified evidence can be modified'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM pg_tables WHERE schemaname='public' AND rowsecurity
 AND tablename IN ('profiles','facilities','accessibility_features','accessibility_reports',
 'report_images','ai_verifications','accessibility_ratings','audit_logs')) <> 8
 THEN RAISE EXCEPTION 'Expected 8 RLS-protected tables'; END IF;
 IF NOT EXISTS(SELECT 1 FROM storage.buckets WHERE id='report-images' AND NOT public
 AND file_size_limit = CASE WHEN EXISTS (
     SELECT 1 FROM information_schema.columns
     WHERE table_schema='public' AND table_name='accessibility_reports' AND column_name='is_available'
 ) THEN 5242880 ELSE 10485760 END
 AND allowed_mime_types=ARRAY['image/jpeg','image/png','image/webp'])
 THEN RAISE EXCEPTION 'Private bucket configuration failed'; END IF;
 IF (SELECT count(*) FROM pg_policies WHERE schemaname='storage' AND policyname IN
 ('report_photos_read','report_photos_upload','report_photos_remove')) <> 3
 THEN RAISE EXCEPTION 'Storage policies missing'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.facilities WHERE id='d2100000-0000-4000-8000-000000000001'
 AND extensions.ST_DWithin(location,extensions.ST_SetSRID(extensions.ST_MakePoint(44.5136,40.1811),4326)::extensions.geography,1))
 THEN RAISE EXCEPTION 'Generated geography failed'; END IF;
END $$;
CREATE TABLE public.day2_rls_probe(id integer);
DO $$ BEGIN
 IF NOT (SELECT rowsecurity FROM pg_tables WHERE schemaname='public' AND tablename='day2_rls_probe')
 THEN RAISE EXCEPTION 'Automatic RLS for new tables failed'; END IF;
 IF has_table_privilege('anon','public.day2_rls_probe','SELECT')
 OR has_table_privilege('authenticated','public.day2_rls_probe','SELECT')
 THEN RAISE EXCEPTION 'New tables are automatically exposed'; END IF;
END $$;
-- Explicit fallback after the assertion; the assertion must pass without it.
ALTER TABLE public.day2_rls_probe ENABLE ROW LEVEL SECURITY;
ROLLBACK;
SELECT 'PASS' AS result, 'Registration, roles, RLS isolation, moderation, audit, storage rules and PostGIS; fixtures rolled back' AS checks;
