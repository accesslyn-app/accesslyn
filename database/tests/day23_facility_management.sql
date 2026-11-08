-- Synthetic directory management lifecycle; all changes roll back.
BEGIN;
INSERT INTO auth.users(id,email) VALUES('d2300023-0000-4000-8000-000000000001','day23-admin@example.invalid'),('d2300023-0000-4000-8000-000000000002','day23-member@example.invalid');
UPDATE public.profiles SET role='admin' WHERE id='d2300023-0000-4000-8000-000000000001';
CREATE TEMP TABLE day23_ids(id uuid);
GRANT SELECT,INSERT ON day23_ids TO service_role;
SET LOCAL ROLE service_role;
DO $$ DECLARE actor uuid:='d2300023-0000-4000-8000-000000000001'; p jsonb; r jsonb; c uuid; BEGIN
 p:='{"name":"Day23 synthetic clinic","description":"Synthetic","category":"clinic","address":"Synthetic test","latitude":40.18,"longitude":44.51,"status":"pending","reason":"Synthetic source","request_id":"d2300023-0000-4000-8000-000000000003"}';
 r:=public.manage_facility(actor,NULL,p);c:=(r->>'id')::uuid;INSERT INTO pg_temp.day23_ids VALUES(c);
 IF r->>'status'<>'pending' THEN RAISE EXCEPTION 'Not hidden by default'; END IF;
 IF (public.manage_facility(actor,NULL,p)->>'id')::uuid<>c THEN RAISE EXCEPTION 'Retry duplicated facility'; END IF;
 BEGIN PERFORM public.manage_facility('d2300023-0000-4000-8000-000000000002',NULL,p);RAISE EXCEPTION 'Member write allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.manage_facility(actor,c,p||'{"expected_version":1,"status":"verified"}');RAISE EXCEPTION 'Unconfirmed public change';EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 r:=public.manage_facility(actor,c,p||'{"expected_version":1,"status":"verified","confirmed_public_change":true}');
 IF (r->>'management_version')::integer<>2 THEN RAISE EXCEPTION 'Version did not advance'; END IF;
 BEGIN PERFORM public.manage_facility(actor,c,p||'{"expected_version":1}');RAISE EXCEPTION 'Stale write accepted';EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL;END;
 BEGIN UPDATE public.facilities SET name='Bypass' WHERE id=c;RAISE EXCEPTION 'Direct write allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','d2300023-0000-4000-8000-000000000002',true);
DO $$ DECLARE c uuid;BEGIN
 SELECT id INTO c FROM public.facilities WHERE name='Day23 synthetic clinic';
 IF c IS NULL THEN RAISE EXCEPTION 'Published directory row missing';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.discover_facilities() WHERE id=c) THEN RAISE EXCEPTION 'Map discovery missing';END IF;
 BEGIN PERFORM public.manage_facility('d2300023-0000-4000-8000-000000000001',c,'{}');RAISE EXCEPTION 'Client RPC allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
DO $$ DECLARE c uuid; r jsonb; p jsonb; BEGIN
 SELECT id INTO c FROM day23_ids;
 p:='{"name":"Day23 synthetic clinic","description":"Synthetic","category":"clinic","address":"Synthetic test","latitude":40.2,"longitude":44.6,"status":"pending","reason":"Synthetic hide","expected_version":2,"confirmed_public_change":true}';
 r:=public.manage_facility('d2300023-0000-4000-8000-000000000001',c,p);
 IF (r->>'management_version')::integer<>3 THEN RAISE EXCEPTION 'Hide version incorrect'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.facilities WHERE id=c AND extensions.ST_X(location::extensions.geometry)=44.6 AND extensions.ST_Y(location::extensions.geometry)=40.2) THEN RAISE EXCEPTION 'Geography not regenerated';END IF;
 IF (SELECT count(*) FROM public.audit_logs WHERE entity_id=c AND action IN ('facility_created','facility_directory_updated'))<>3 THEN RAISE EXCEPTION 'Wrong audit count';END IF;
 IF EXISTS(SELECT 1 FROM public.accessibility_features WHERE facility_id=c) OR EXISTS(SELECT 1 FROM public.accessibility_ratings WHERE facility_id=c) OR EXISTS(SELECT 1 FROM public.accessibility_score_snapshots WHERE facility_id=c) THEN RAISE EXCEPTION 'Accessibility evidence fabricated'; END IF;
END $$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','d2300023-0000-4000-8000-000000000002',true);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.facilities WHERE name='Day23 synthetic clinic') OR EXISTS(SELECT 1 FROM public.discover_facilities() WHERE name='Day23 synthetic clinic') THEN RAISE EXCEPTION 'Hidden record leaked'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
SELECT 'Day23 facility management checks passed' AS result;
