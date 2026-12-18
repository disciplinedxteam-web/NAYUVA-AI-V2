CREATE TABLE public.clinical_staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace text NOT NULL DEFAULT 'hackathon-demo',
  name text NOT NULL,
  role text NOT NULL CHECK (role IN ('doctor','nurse','admin')),
  title text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.clinical_staff TO service_role;
ALTER TABLE public.clinical_staff ENABLE ROW LEVEL SECURITY;
CREATE INDEX clinical_staff_role_idx ON public.clinical_staff (workspace, role);

CREATE TABLE public.staff_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace text NOT NULL DEFAULT 'hackathon-demo',
  staff_id uuid REFERENCES public.clinical_staff(id) ON DELETE SET NULL,
  staff_name text NOT NULL,
  staff_role text NOT NULL,
  action text NOT NULL,
  detail text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.staff_audit_log TO service_role;
ALTER TABLE public.staff_audit_log ENABLE ROW LEVEL SECURITY;
CREATE INDEX staff_audit_log_staff_idx ON public.staff_audit_log (staff_id);
CREATE INDEX staff_audit_log_created_idx ON public.staff_audit_log (workspace, created_at DESC);

ALTER TABLE public.care_profiles ADD COLUMN assigned_doctor_id uuid REFERENCES public.clinical_staff(id);
CREATE INDEX care_profiles_assigned_doctor_idx ON public.care_profiles (assigned_doctor_id);

ALTER TABLE public.health_cards
  ADD COLUMN triage_status text NOT NULL DEFAULT 'pending' CHECK (triage_status IN ('pending','safe','escalated')),
  ADD COLUMN triaged_by uuid REFERENCES public.clinical_staff(id),
  ADD COLUMN triaged_at timestamptz,
  ADD COLUMN escalated_to uuid REFERENCES public.clinical_staff(id),
  ADD COLUMN reviewed_by uuid REFERENCES public.clinical_staff(id);
CREATE INDEX health_cards_triage_idx ON public.health_cards (triage_status);
CREATE INDEX health_cards_triaged_by_idx ON public.health_cards (triaged_by);
CREATE INDEX health_cards_escalated_to_idx ON public.health_cards (escalated_to);
CREATE INDEX health_cards_reviewed_by_idx ON public.health_cards (reviewed_by);

ALTER TABLE public.demo_sessions ADD COLUMN staff_id uuid REFERENCES public.clinical_staff(id) ON DELETE CASCADE;
CREATE INDEX demo_sessions_staff_idx ON public.demo_sessions (staff_id);

INSERT INTO public.clinical_staff (id, name, role, title, phone, created_at) VALUES
  ('d0000000-0000-4000-8000-000000000001', 'Dr. Ananya Rao', 'doctor', 'Neonatologist', '+91 98450 11001', now() - interval '60 days'),
  ('d0000000-0000-4000-8000-000000000002', 'Dr. Rajesh Menon', 'doctor', 'Paediatrician', '+91 98450 11002', now() - interval '58 days'),
  ('d0000000-0000-4000-8000-000000000003', 'Dr. Kavya Krishnan', 'doctor', 'Paediatrician', '+91 98450 11003', now() - interval '45 days'),
  ('a0000000-0000-4000-8000-000000000001', 'Shalini Thomas', 'nurse', 'Senior Staff Nurse · NICU', '+91 98450 22001', now() - interval '60 days'),
  ('a0000000-0000-4000-8000-000000000002', 'Kavita Deshmukh', 'nurse', 'Staff Nurse · Postnatal Ward', '+91 98450 22002', now() - interval '52 days'),
  ('a0000000-0000-4000-8000-000000000003', 'Sunita Joshi', 'nurse', 'Staff Nurse · Newborn Follow-up', '+91 98450 22003', now() - interval '40 days'),
  ('ad000000-0000-4000-8000-000000000001', 'Arjun Mehta', 'admin', 'Hospital Administrator', '+91 98450 33001', now() - interval '60 days');