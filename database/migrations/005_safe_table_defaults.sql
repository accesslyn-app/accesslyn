-- Enforce the Day 2 project settings for future tables too.
BEGIN;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
CREATE FUNCTION private.enable_new_table_rls() RETURNS event_trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE command record;
BEGIN
 FOR command IN SELECT * FROM pg_event_trigger_ddl_commands() LOOP
  IF command.schema_name = 'public' AND command.object_type = 'table'
   AND (command.command_tag LIKE 'CREATE%' OR command.command_tag = 'SELECT INTO') THEN
   EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', command.object_identity);
  END IF;
 END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION private.enable_new_table_rls() FROM PUBLIC, anon, authenticated;
CREATE EVENT TRIGGER accesslyn_new_table_rls ON ddl_command_end
EXECUTE FUNCTION private.enable_new_table_rls();
COMMIT;
