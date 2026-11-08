BEGIN;
ALTER TABLE public.facilities ADD COLUMN management_version integer NOT NULL DEFAULT 1 CHECK(management_version>0),
 ADD COLUMN management_request_id uuid UNIQUE;
CREATE FUNCTION private.facility_version() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN NEW.management_version:=OLD.management_version+1; RETURN NEW; END; $$;
REVOKE ALL ON FUNCTION private.facility_version() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER facility_management_version BEFORE UPDATE ON public.facilities FOR EACH ROW EXECUTE FUNCTION private.facility_version();
-- All directory writes now use the controlled audited operation. Existing admin read RLS remains.
REVOKE INSERT,UPDATE,DELETE ON public.facilities FROM authenticated,service_role;
CREATE FUNCTION public.manage_facility(p_actor uuid,p_id uuid,p_payload jsonb) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE old_row public.facilities; new_row public.facilities; target_status text; note text; rid uuid;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_actor AND role='admin') THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 target_status:=p_payload->>'status'; note:=trim(p_payload->>'reason');
 IF coalesce(length(trim(p_payload->>'name')),0) NOT BETWEEN 1 AND 200
 OR coalesce(length(trim(p_payload->>'address')),0) NOT BETWEEN 1 AND 500
 OR coalesce(length(note),0) NOT BETWEEN 1 AND 1000
 OR coalesce(length(p_payload->>'description'),0)>2000
 OR coalesce(p_payload->>'category','') NOT IN ('hospital','clinic','pharmacy','medical_center','other')
 OR coalesce(target_status,'') NOT IN ('pending','verified','rejected')
 OR (p_payload->>'latitude')::double precision NOT BETWEEN -90 AND 90
 OR (p_payload->>'longitude')::double precision NOT BETWEEN -180 AND 180
 OR p_payload->>'latitude' IS NULL OR p_payload->>'longitude' IS NULL THEN
 RAISE EXCEPTION 'Invalid directory data' USING ERRCODE='22023'; END IF;
 IF p_id IS NULL THEN
  rid:=(p_payload->>'request_id')::uuid;
  IF rid IS NULL THEN RAISE EXCEPTION 'Request ID required' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(rid::text,23));
  SELECT * INTO new_row FROM public.facilities WHERE management_request_id=rid;
  IF FOUND THEN
   IF new_row.created_by<>p_actor THEN RAISE EXCEPTION 'Request conflict' USING ERRCODE='PT409'; END IF;
   RETURN to_jsonb(new_row)-'location'-'management_request_id';
  END IF;
 ELSE
  SELECT * INTO old_row FROM public.facilities WHERE id=p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Facility not found' USING ERRCODE='PT404'; END IF;
  IF (p_payload->>'expected_version')::integer IS DISTINCT FROM old_row.management_version THEN RAISE EXCEPTION 'Facility changed' USING ERRCODE='PT409'; END IF;
 END IF;
 IF (target_status='verified' OR old_row.status='verified') AND coalesce(p_payload->'confirmed_public_change','false')<>'true'::jsonb THEN RAISE EXCEPTION 'Confirm public directory change' USING ERRCODE='22023'; END IF;
 IF p_id IS NULL THEN
  INSERT INTO public.facilities(name,description,category,address,latitude,longitude,status,created_by,management_request_id)
  VALUES(trim(p_payload->>'name'),nullif(trim(p_payload->>'description'),''),p_payload->>'category',trim(p_payload->>'address'),(p_payload->>'latitude')::double precision,(p_payload->>'longitude')::double precision,target_status,p_actor,rid) RETURNING * INTO new_row;
 ELSE
  UPDATE public.facilities SET name=trim(p_payload->>'name'),description=nullif(trim(p_payload->>'description'),''),category=p_payload->>'category',address=trim(p_payload->>'address'),latitude=(p_payload->>'latitude')::double precision,longitude=(p_payload->>'longitude')::double precision,status=target_status WHERE id=p_id RETURNING * INTO new_row;
 END IF;
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,details) VALUES(p_actor,CASE WHEN p_id IS NULL THEN 'facility_created' ELSE 'facility_directory_updated' END,'facilities',new_row.id,
 jsonb_build_object('reason',note,'before',to_jsonb(old_row)-'location'-'management_request_id','after',to_jsonb(new_row)-'location'-'management_request_id'));
 RETURN to_jsonb(new_row)-'location'-'management_request_id';
END; $$;
REVOKE ALL ON FUNCTION public.manage_facility(uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role,accesslyn_verification_worker;
GRANT EXECUTE ON FUNCTION public.manage_facility(uuid,uuid,jsonb) TO service_role;
CREATE INDEX facility_admin_directory ON public.facilities(status,name,id);
NOTIFY pgrst,'reload schema';
COMMIT;
