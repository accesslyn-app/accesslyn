-- Measure statements inside PostgreSQL, excluding client round-trip and rollback.
BEGIN;
CREATE TEMP TABLE samples(operation text, elapsed_ms double precision, ok boolean);
DO $$
<<performance>>
DECLARE
 workload record;
 iteration integer;
 started timestamptz;
 elapsed double precision;
 succeeded boolean;
 member_id text := 'd2700027-0000-4000-8000-000000000001';
 admin_id text := 'd2700027-0000-4000-8000-000000000002';
 facility_id uuid := 'd2700027-0000-4000-9000-000000000001';
 report_id uuid := 'd2700027-0000-4000-a000-000000000001';
 proposal_id uuid;
 update_payload jsonb := '{"expected_version":1,"name":"Synthetic edited clinic","description":"Synthetic demonstration facility","category":"clinic","address":"Synthetic address 1","latitude":40.1501,"longitude":44.4802,"status":"verified","reason":"Benchmark","confirmed_public_change":true}';
BEGIN
 SELECT id INTO STRICT proposal_id FROM public.facility_correction_proposals WHERE revision=2;
 FOR workload IN SELECT * FROM (VALUES
  ('map_bounds', 'authenticated', member_id,
   'SELECT * FROM public.discover_facilities(p_min_lat=>40.13,p_max_lat=>40.2,p_min_lon=>44.45,p_max_lon=>44.6)', 30),
  ('map_radius', 'authenticated', member_id,
   'SELECT * FROM public.discover_facilities(p_lat=>40.15,p_lon=>44.48,p_radius_m=>1000)', 30),
  ('facility_details', 'authenticated', member_id,format(
   'SELECT id,name,description,category,address,latitude,longitude FROM public.facilities WHERE id=%L AND status=''verified''',facility_id),30),
  ('report_insert', 'authenticated', member_id,format(
   'INSERT INTO public.accessibility_reports(facility_id,user_id,feature_type,description,is_available) VALUES(%L,%L,''wheelchair_ramp'',''Synthetic measurement'',true)',facility_id,member_id),30),
  ('moderation', 'authenticated', admin_id,format(
   'SELECT public.decide_accessibility_report(%L,''approve'',''Synthetic timing'')',report_id),30),
  ('directory_update', 'service_role', admin_id,format(
   'SELECT public.manage_facility(%L,%L,%L::jsonb)',admin_id,facility_id,update_payload),30),
  ('reconciliation_approval', 'service_role', admin_id,format(
   'SELECT public.facility_reconciliation_action(%L,''decision'',%L,''{"expected_version":6,"decision":"approved","reason":"Synthetic timing"}'')',
    'd2500025-0000-4000-8000-000000000002',proposal_id),30),
  ('reconciliation_apply', 'service_role', admin_id,format(
   'SELECT public.facility_reconciliation_action(%L,''apply'',%L,''{"expected_version":7,"confirmed":true,"confirmed_public_change":true}'')',
    'd2500025-0000-4000-8000-000000000002',proposal_id),30),
  ('analytics_source', 'authenticated', admin_id,'SELECT public.reconciliation_readiness_source(false)',30),
  ('readiness_source', 'authenticated', admin_id,'SELECT public.reconciliation_readiness_source(true)',30)
 ) t(operation,db_role,actor,statement,count)
 LOOP
  FOR iteration IN 1..workload.count+5 LOOP
   -- The approval fixture is otherwise already approved. Rewind it in this
   -- sample's savepoint, then exercise the real decision RPC.
   BEGIN
    IF workload.operation='reconciliation_approval' THEN
     DELETE FROM public.facility_reconciliation_decisions WHERE facility_reconciliation_decisions.proposal_id=performance.proposal_id;
     UPDATE public.facility_reconciliation_cases SET status='proposed',version=6
      WHERE id=(SELECT case_id FROM public.facility_correction_proposals WHERE id=performance.proposal_id);
    END IF;
    PERFORM set_config('request.jwt.claim.sub',workload.actor,true);
    EXECUTE format('SET LOCAL ROLE %I',workload.db_role);
    started:=clock_timestamp();
    EXECUTE workload.statement;
    elapsed:=extract(epoch FROM clock_timestamp()-started)*1000;
    RAISE EXCEPTION 'Rollback benchmark sample' USING ERRCODE='P2701';
   EXCEPTION WHEN SQLSTATE 'P2701' THEN
    succeeded:=true;
   WHEN OTHERS THEN
    elapsed:=extract(epoch FROM clock_timestamp()-started)*1000;
    succeeded:=false;
    RAISE WARNING '% failed with SQLSTATE %',workload.operation,SQLSTATE;
   END;
   IF iteration>5 THEN INSERT INTO samples VALUES(workload.operation,elapsed,succeeded); END IF;
  END LOOP;
 END LOOP;
END $$;
SELECT jsonb_agg(to_jsonb(result) ORDER BY operation) FROM (
 SELECT operation,count(*) AS requests,
   count(*) FILTER (WHERE NOT ok) AS errors,
   round(percentile_cont(0.5) WITHIN GROUP (ORDER BY elapsed_ms) FILTER (WHERE ok)::numeric,3) AS p50_ms,
   round(percentile_cont(0.95) WITHIN GROUP (ORDER BY elapsed_ms) FILTER (WHERE ok)::numeric,3) AS p95_ms,
   round(max(elapsed_ms) FILTER (WHERE ok)::numeric,3) AS max_ms
 FROM samples GROUP BY operation
) result;
ROLLBACK;
