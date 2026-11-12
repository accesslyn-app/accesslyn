-- Synthetic dataset for a fresh, disposable cluster only.
INSERT INTO auth.users(id,email) VALUES
 ('d2700027-0000-4000-8000-000000000001','day27-member@example.invalid'),
 ('d2700027-0000-4000-8000-000000000002','day27-admin@example.invalid'),
 ('d2700027-0000-4000-8000-000000000003','day27-reviewer@example.invalid');
UPDATE public.profiles SET role='admin'
 WHERE id IN ('d2700027-0000-4000-8000-000000000002','d2700027-0000-4000-8000-000000000003');

INSERT INTO public.facilities(id,name,description,category,address,latitude,longitude,status)
SELECT ('d2700027-0000-4000-9000-'||lpad(n::text,12,'0'))::uuid,
 'Synthetic clinic '||n,'Synthetic demonstration facility','clinic','Synthetic address '||n,
 40.15+n*0.0001,44.48+n*0.0002,CASE WHEN n<=120 THEN 'verified' ELSE 'pending' END
FROM generate_series(1,150) n;

INSERT INTO public.accessibility_reports(id,facility_id,user_id,feature_type,description,is_available)
SELECT ('d2700027-0000-4000-a000-'||lpad(n::text,12,'0'))::uuid,
 ('d2700027-0000-4000-9000-'||lpad(n::text,12,'0'))::uuid,
 'd2700027-0000-4000-8000-000000000001','wheelchair_ramp','Synthetic pending report',true
FROM generate_series(1,30) n;
