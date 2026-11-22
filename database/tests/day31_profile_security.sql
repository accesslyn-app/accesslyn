-- Owner isolation, role protection, and avatar bucket checks. Fixtures roll back.
BEGIN;
INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
 ('d3100000-0000-4000-8000-000000000001','day31-a@example.invalid','{"full_name":"Day 31 A"}'),
 ('d3100000-0000-4000-8000-000000000002','day31-b@example.invalid','{"full_name":"Day 31 B"}');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','d3100000-0000-4000-8000-000000000001',true);
UPDATE public.profiles SET bio='My accessibility observations' WHERE id=auth.uid();
DO $$ BEGIN
 IF (SELECT bio FROM public.profiles WHERE id=auth.uid()) <> 'My accessibility observations'
 THEN RAISE EXCEPTION 'Owner profile edit failed'; END IF;
 IF EXISTS(SELECT 1 FROM public.profiles WHERE id='d3100000-0000-4000-8000-000000000002')
 THEN RAISE EXCEPTION 'Another profile exposed'; END IF;
 UPDATE public.profiles SET bio='FORGED' WHERE id='d3100000-0000-4000-8000-000000000002';
 BEGIN UPDATE public.profiles SET role='admin' WHERE id=auth.uid();
 RAISE EXCEPTION 'Role escalation accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE public.profiles SET bio=repeat('x',281) WHERE id=auth.uid();
 RAISE EXCEPTION 'Oversize bio accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN UPDATE public.profiles SET avatar_path='d3100000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000001.jpg' WHERE id=auth.uid();
 RAISE EXCEPTION 'Other owner avatar reference accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
INSERT INTO storage.objects(bucket_id,name) VALUES ('profile-avatars',
 'd3100000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000001.jpg');
SELECT set_config('request.jwt.claim.sub','d3100000-0000-4000-8000-000000000002',true);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='profile-avatars' AND name LIKE 'd3100000-0000-4000-8000-000000000001/%')
 THEN RAISE EXCEPTION 'Another owner avatar exposed'; END IF;
 BEGIN INSERT INTO storage.objects(bucket_id,name) VALUES ('profile-avatars',
 'd3100000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002.jpg');
 RAISE EXCEPTION 'Another owner avatar upload allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT bio FROM public.profiles WHERE id='d3100000-0000-4000-8000-000000000002') <> ''
 THEN RAISE EXCEPTION 'Another profile was edited'; END IF;
 IF (SELECT public FROM storage.buckets WHERE id='profile-avatars') IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Avatar bucket is not private'; END IF;
 IF (SELECT count(*) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname LIKE 'profile_avatars_%') <> 3
 THEN RAISE EXCEPTION 'Avatar policy set incomplete'; END IF;
END $$;
ROLLBACK;
