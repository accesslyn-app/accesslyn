-- Day 2: registration, roles, access policies, timestamps and audit records.
BEGIN;
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated;

CREATE FUNCTION private.is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = (SELECT auth.uid()) AND role = 'admin');
$$;
REVOKE ALL ON FUNCTION private.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_admin() TO authenticated;

CREATE FUNCTION private.handle_new_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.profiles(id, full_name, role)
  VALUES (NEW.id, NEW.raw_user_meta_data ->> 'full_name', 'user');
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.handle_new_user() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION private.handle_new_user();
INSERT INTO public.profiles(id, full_name, role)
SELECT id, raw_user_meta_data ->> 'full_name', 'user' FROM auth.users
ON CONFLICT (id) DO NOTHING;

CREATE FUNCTION private.set_updated_at() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.set_updated_at() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER profiles_updated BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER facilities_updated BEFORE UPDATE ON public.facilities FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER features_updated BEFORE UPDATE ON public.accessibility_features FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER reports_updated BEFORE UPDATE ON public.accessibility_reports FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE FUNCTION private.audit_status_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO public.audit_logs(actor_id, action, entity_type, entity_id, details)
    VALUES (auth.uid(), 'status_changed', TG_TABLE_NAME, NEW.id,
      jsonb_build_object('previous_status', OLD.status, 'new_status', NEW.status));
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.audit_status_change() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER facilities_status_audit AFTER UPDATE ON public.facilities FOR EACH ROW EXECUTE FUNCTION private.audit_status_change();
CREATE TRIGGER reports_status_audit AFTER UPDATE ON public.accessibility_reports FOR EACH ROW EXECUTE FUNCTION private.audit_status_change();

-- Explicit privileges are required because new tables are not automatically exposed.
REVOKE ALL ON public.profiles, public.facilities, public.accessibility_features,
 public.accessibility_reports, public.report_images, public.ai_verifications,
 public.accessibility_ratings, public.audit_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.facilities, public.accessibility_features, public.accessibility_ratings TO anon, authenticated;
GRANT SELECT ON public.profiles, public.accessibility_reports, public.report_images,
 public.ai_verifications, public.audit_logs TO authenticated;
GRANT UPDATE(full_name) ON public.profiles TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.facilities, public.accessibility_features,
 public.accessibility_ratings TO authenticated;
GRANT INSERT, UPDATE ON public.accessibility_reports TO authenticated;
GRANT INSERT, DELETE ON public.report_images TO authenticated;
GRANT ALL ON public.profiles, public.facilities, public.accessibility_features,
 public.accessibility_reports, public.report_images, public.ai_verifications,
 public.accessibility_ratings, public.audit_logs TO service_role;

CREATE POLICY profiles_read ON public.profiles FOR SELECT TO authenticated
USING (id = (SELECT auth.uid()) OR (SELECT private.is_admin()));
CREATE POLICY profiles_edit_name ON public.profiles FOR UPDATE TO authenticated
USING (id = (SELECT auth.uid())) WITH CHECK (id = (SELECT auth.uid()));
CREATE POLICY facilities_public_read ON public.facilities FOR SELECT TO anon, authenticated
USING (status = 'verified');
CREATE POLICY facilities_admin ON public.facilities FOR ALL TO authenticated
USING ((SELECT private.is_admin())) WITH CHECK ((SELECT private.is_admin()));
CREATE POLICY features_public_read ON public.accessibility_features FOR SELECT TO anon, authenticated
USING (EXISTS (SELECT 1 FROM public.facilities f WHERE f.id = facility_id AND f.status = 'verified'));
CREATE POLICY features_admin ON public.accessibility_features FOR ALL TO authenticated
USING ((SELECT private.is_admin())) WITH CHECK ((SELECT private.is_admin()));
CREATE POLICY ratings_public_read ON public.accessibility_ratings FOR SELECT TO anon, authenticated
USING (EXISTS (SELECT 1 FROM public.facilities f WHERE f.id = facility_id AND f.status = 'verified'));
CREATE POLICY ratings_admin ON public.accessibility_ratings FOR ALL TO authenticated
USING ((SELECT private.is_admin())) WITH CHECK ((SELECT private.is_admin()));
CREATE POLICY reports_read ON public.accessibility_reports FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()) OR (SELECT private.is_admin()));
CREATE POLICY reports_submit ON public.accessibility_reports FOR INSERT TO authenticated
WITH CHECK (user_id = (SELECT auth.uid()) AND status = 'pending'
 AND EXISTS (SELECT 1 FROM public.facilities f WHERE f.id = facility_id AND f.status = 'verified'));
CREATE POLICY reports_admin_review ON public.accessibility_reports FOR UPDATE TO authenticated
USING ((SELECT private.is_admin())) WITH CHECK ((SELECT private.is_admin()));
CREATE POLICY report_images_read ON public.report_images FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.accessibility_reports r WHERE r.id = report_id
 AND (r.user_id = (SELECT auth.uid()) OR (SELECT private.is_admin()))));
CREATE POLICY report_images_submit ON public.report_images FOR INSERT TO authenticated
WITH CHECK (EXISTS (SELECT 1 FROM public.accessibility_reports r WHERE r.id = report_id
 AND r.user_id = (SELECT auth.uid()) AND r.status = 'pending')
 AND split_part(storage_path, '/', 1) = (SELECT auth.uid())::text
 AND split_part(storage_path, '/', 2) = report_id::text
 AND array_length(string_to_array(storage_path, '/'),1) = 3
 AND split_part(storage_path, '/',3) NOT IN ('', '.', '..'));
CREATE POLICY report_images_remove ON public.report_images FOR DELETE TO authenticated
USING (EXISTS (SELECT 1 FROM public.accessibility_reports r WHERE r.id = report_id
 AND r.user_id = (SELECT auth.uid()) AND r.status = 'pending'));
CREATE POLICY ai_results_read ON public.ai_verifications FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.accessibility_reports r WHERE r.id = report_id
 AND (r.user_id = (SELECT auth.uid()) OR (SELECT private.is_admin()))));
CREATE POLICY audit_admin_read ON public.audit_logs FOR SELECT TO authenticated
USING ((SELECT private.is_admin()));
COMMIT;
