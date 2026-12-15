CREATE TABLE public.demo_sessions (token_hash text primary key, role text not null check(role in ('care-team','caregiver')), expires_at timestamptz not null);
GRANT ALL ON public.demo_sessions TO service_role;
ALTER TABLE public.demo_sessions ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.care_profiles (id uuid primary key default gen_random_uuid(), workspace text not null default 'hackathon-demo', baby_name text not null, caregiver_name text not null, plan jsonb not null, created_at timestamptz not null default now());
GRANT ALL ON public.care_profiles TO service_role;
ALTER TABLE public.care_profiles ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.care_appointments (id uuid primary key default gen_random_uuid(), baby_id uuid not null references public.care_profiles(id), starts_at timestamptz not null, reason text not null, status text not null default 'Scheduled' check(status in ('Scheduled','Confirmed','Reschedule requested','Completed','Cancelled')), location jsonb not null default '{}', reschedule jsonb, created_at timestamptz not null default now());
GRANT ALL ON public.care_appointments TO service_role;
ALTER TABLE public.care_appointments ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.health_cards (id uuid primary key default gen_random_uuid(), baby_id uuid not null references public.care_profiles(id), category text not null, quote text not null, observation text not null, priority text not null check(priority in ('Routine','Review Needed','Priority Review')), reviewed boolean not null default false, review_note text not null default '', created_at timestamptz not null default now());
GRANT ALL ON public.health_cards TO service_role;
ALTER TABLE public.health_cards ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.clinical_notes (id uuid primary key default gen_random_uuid(), baby_id uuid not null references public.care_profiles(id), appointment_id uuid not null references public.care_appointments(id), observations text not null, decision text not null, follow_up text not null default '', additional_note text not null default '', created_at timestamptz not null default now());
GRANT ALL ON public.clinical_notes TO service_role;
ALTER TABLE public.clinical_notes ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.care_events (id uuid primary key default gen_random_uuid(), baby_id uuid not null references public.care_profiles(id), kind text not null, summary text not null, caregiver_visible boolean not null default true, created_at timestamptz not null default now());
GRANT ALL ON public.care_events TO service_role;
ALTER TABLE public.care_events ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.care_facility (workspace text primary key, settings jsonb not null default '{}');
GRANT ALL ON public.care_facility TO service_role;
ALTER TABLE public.care_facility ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.demo_sessions ADD COLUMN caregiver_profile_id uuid REFERENCES public.care_profiles(id) ON DELETE SET NULL;

ALTER TABLE public.health_cards ADD COLUMN IF NOT EXISTS plan_snapshot jsonb, ADD COLUMN IF NOT EXISTS caregiver_name text, ADD COLUMN IF NOT EXISTS scheduled_for timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS health_cards_scheduled_slot ON public.health_cards(baby_id, scheduled_for) WHERE scheduled_for IS NOT NULL;

ALTER TABLE public.care_profiles ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';
ALTER TABLE public.care_profiles ADD COLUMN IF NOT EXISTS plan_version integer NOT NULL DEFAULT 1;
ALTER TABLE public.care_profiles ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.health_cards ADD COLUMN IF NOT EXISTS session_id uuid;
ALTER TABLE public.health_cards ADD COLUMN IF NOT EXISTS workflow_status text NOT NULL DEFAULT 'Pending review';
ALTER TABLE public.health_cards ADD COLUMN IF NOT EXISTS summary_version integer NOT NULL DEFAULT 1;

CREATE TABLE public.question_bank (
  id text PRIMARY KEY,
  topic text NOT NULL,
  first_wording text NOT NULL,
  returning_wording text,
  translations jsonb NOT NULL DEFAULT '{}'::jsonb,
  response_type text NOT NULL DEFAULT 'free_text',
  answer_options jsonb NOT NULL DEFAULT '[]'::jsonb,
  validation jsonb NOT NULL DEFAULT '{}'::jsonb,
  requires_confirmation boolean NOT NULL DEFAULT true,
  approval_status text NOT NULL DEFAULT 'pending',
  version integer NOT NULL DEFAULT 1,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.topic_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  baby_id uuid NOT NULL REFERENCES public.care_profiles(id) ON DELETE CASCADE,
  plan_version integer NOT NULL,
  topic text NOT NULL,
  frequency text NOT NULL,
  checkin_time text NOT NULL,
  start_date date,
  end_date date,
  last_completed_at timestamptz,
  next_due_at timestamptz,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (baby_id, topic)
);
CREATE TABLE public.followup_instructions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  baby_id uuid NOT NULL REFERENCES public.care_profiles(id) ON DELETE CASCADE,
  plan_version integer NOT NULL,
  clinician text NOT NULL,
  topic text,
  instruction text NOT NULL,
  question_id text REFERENCES public.question_bank(id),
  starts_on date,
  expires_on date,
  status text NOT NULL DEFAULT 'active',
  revision integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.checkin_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  baby_id uuid NOT NULL REFERENCES public.care_profiles(id) ON DELETE CASCADE,
  caregiver_name text NOT NULL,
  plan_version integer NOT NULL,
  question_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  channel text NOT NULL DEFAULT 'website_voice',
  status text NOT NULL DEFAULT 'scheduled',
  agent_version text,
  question_bank_version integer,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.caregiver_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.checkin_sessions(id) ON DELETE CASCADE,
  baby_id uuid NOT NULL REFERENCES public.care_profiles(id) ON DELETE CASCADE,
  question_id text NOT NULL,
  topic text NOT NULL,
  original_text text,
  structured_answer jsonb,
  units text,
  confirmation_status text NOT NULL DEFAULT 'unconfirmed',
  validation_status text NOT NULL DEFAULT 'pending',
  completeness text NOT NULL DEFAULT 'answered',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.trigger_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version integer NOT NULL DEFAULT 1,
  topic text,
  question_id text REFERENCES public.question_bank(id),
  criteria jsonb NOT NULL DEFAULT '{}'::jsonb,
  workflow_action text,
  review_destination text,
  approval_status text NOT NULL DEFAULT 'pending',
  effective_from date,
  effective_to date,
  active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  entity text NOT NULL,
  entity_id text,
  action text NOT NULL,
  actor_role text,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.topic_schedules (baby_id);
CREATE INDEX ON public.checkin_sessions (baby_id, status);
CREATE INDEX ON public.caregiver_responses (session_id);
CREATE INDEX ON public.followup_instructions (baby_id, status);
CREATE INDEX ON public.audit_log (entity, entity_id);

GRANT ALL ON public.question_bank, public.topic_schedules, public.followup_instructions, public.checkin_sessions, public.caregiver_responses, public.trigger_rules, public.audit_log TO service_role;
ALTER TABLE public.question_bank ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.topic_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.followup_instructions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.checkin_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.caregiver_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trigger_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.audit_block_changes() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN RAISE EXCEPTION 'Audit history is append-only'; END $$;
CREATE TRIGGER audit_log_append_only BEFORE UPDATE OR DELETE ON public.audit_log FOR EACH ROW EXECUTE FUNCTION public.audit_block_changes();

INSERT INTO public.question_bank (id, topic, first_wording, response_type, requires_confirmation, approval_status)
VALUES ('caregiver-concern-final', 'Caregiver concerns', 'Before we finish, is there anything about your baby that has been worrying you or that you''d like the care team to know?', 'open_text', false, 'approved')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.care_appointments ADD COLUMN IF NOT EXISTS ends_at timestamptz;
CREATE OR REPLACE FUNCTION public.validate_appointment_window() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$ BEGIN IF NEW.ends_at IS NOT NULL AND NEW.ends_at <= NEW.starts_at THEN RAISE EXCEPTION 'End time must be after start time'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER appointment_window_valid BEFORE INSERT OR UPDATE ON public.care_appointments FOR EACH ROW EXECUTE FUNCTION public.validate_appointment_window();

ALTER TABLE public.checkin_sessions ADD COLUMN IF NOT EXISTS scheduled_for timestamptz;
ALTER TABLE public.checkin_sessions ADD COLUMN IF NOT EXISTS plan_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.checkin_sessions ADD COLUMN IF NOT EXISTS transcript jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.checkin_sessions ADD COLUMN IF NOT EXISTS destination_phone text;
ALTER TABLE public.checkin_sessions ADD COLUMN IF NOT EXISTS attempt_id text;
ALTER TABLE public.checkin_sessions ADD COLUMN IF NOT EXISTS call_status text;
ALTER TABLE public.checkin_sessions ADD COLUMN IF NOT EXISTS failure_code text;
ALTER TABLE public.checkin_sessions ADD COLUMN IF NOT EXISTS consent_at timestamptz;
ALTER TABLE public.checkin_sessions ADD COLUMN IF NOT EXISTS summary jsonb;
CREATE UNIQUE INDEX IF NOT EXISTS checkin_session_slot ON public.checkin_sessions(baby_id, scheduled_for) WHERE scheduled_for IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS checkin_attempt_unique ON public.checkin_sessions(attempt_id) WHERE attempt_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS health_card_session_unique ON public.health_cards(session_id) WHERE session_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS caregiver_response_question_unique ON public.caregiver_responses(session_id, question_id);

ALTER TABLE public.health_cards ADD COLUMN IF NOT EXISTS summary_text text;
ALTER TABLE public.health_cards ADD COLUMN IF NOT EXISTS scoring_result jsonb;
CREATE OR REPLACE FUNCTION public.confirm_svara_card(p_session uuid,p_baby uuid,p_summary text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.checkin_sessions%ROWTYPE; card_id uuid; original_text text;
BEGIN
 SELECT * INTO s FROM public.checkin_sessions WHERE id=p_session AND baby_id=p_baby FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Check-in unavailable'; END IF;
 SELECT id INTO card_id FROM public.health_cards WHERE session_id=s.id;
 IF card_id IS NOT NULL THEN RETURN card_id; END IF;
 IF s.summary IS NULL OR p_summary IS NULL OR length(trim(p_summary))=0 OR length(p_summary)>5000 THEN RAISE EXCEPTION 'Review required'; END IF;
 SELECT string_agg(x->>'content', E'\n' ORDER BY ord) INTO original_text FROM jsonb_array_elements(s.transcript) WITH ORDINALITY AS t(x,ord) WHERE x->>'role'='user';
 IF original_text IS NULL THEN RAISE EXCEPTION 'Caregiver responses required'; END IF;
 INSERT INTO public.health_cards(baby_id,session_id,category,quote,observation,priority,workflow_status,caregiver_name,plan_snapshot,scheduled_for,summary_text,scoring_result) VALUES(s.baby_id,s.id,'Caregiver concerns',original_text,'Not recorded','Review Needed','Pending review',s.caregiver_name,s.plan_snapshot,s.scheduled_for,p_summary,'{"matchedRules":[],"reason":"No clinician-approved trigger rules applied"}'::jsonb) RETURNING id INTO card_id;
 UPDATE public.checkin_sessions SET summary=summary||jsonb_build_object('summary',p_summary,'caregiverConfirmed',true),status='submitted',completed_at=now() WHERE id=s.id;
 INSERT INTO public.care_events(baby_id,kind,summary) VALUES(s.baby_id,'Home Update',p_summary);
 RETURN card_id;
END $$;
REVOKE ALL ON FUNCTION public.confirm_svara_card(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_svara_card(uuid,uuid,text) TO service_role;

CREATE TABLE public.online_appointments (appointment_id uuid PRIMARY KEY REFERENCES public.care_appointments(id) ON DELETE CASCADE, room_name text UNIQUE NOT NULL, room_url text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'provisioning', failure_message text, created_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.online_appointments TO service_role;
ALTER TABLE public.online_appointments ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.online_participation (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), appointment_id uuid NOT NULL REFERENCES public.online_appointments(appointment_id) ON DELETE CASCADE, role text NOT NULL, profile_id uuid, consent_at timestamptz NOT NULL DEFAULT now(), UNIQUE(appointment_id,role));
GRANT ALL ON public.online_participation TO service_role;
ALTER TABLE public.online_participation ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.appointment_transcripts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), appointment_id uuid NOT NULL REFERENCES public.online_appointments(appointment_id) ON DELETE CASCADE, event_key text NOT NULL, speaker text NOT NULL, content text NOT NULL, spoken_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(appointment_id,event_key));
GRANT ALL ON public.appointment_transcripts TO service_role;
ALTER TABLE public.appointment_transcripts ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.sutra_conversations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), baby_id uuid NOT NULL REFERENCES public.care_profiles(id) ON DELETE CASCADE, workspace text NOT NULL DEFAULT 'hackathon-demo', audience text NOT NULL CHECK (audience IN ('care-team','caregiver')), title text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.sutra_conversations TO service_role;
ALTER TABLE public.sutra_conversations ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.sutra_messages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), conversation_id uuid NOT NULL REFERENCES public.sutra_conversations(id) ON DELETE CASCADE, role text NOT NULL CHECK (role IN ('user','assistant')), content text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.sutra_messages TO service_role;
ALTER TABLE public.sutra_messages ENABLE ROW LEVEL SECURITY;
CREATE INDEX sutra_conversation_scope ON public.sutra_conversations(baby_id,audience,updated_at DESC);
CREATE INDEX sutra_message_order ON public.sutra_messages(conversation_id,created_at);
COMMENT ON TABLE public.sutra_conversations IS 'Demo workspace only. RLS locked; access exclusively through validated HttpOnly capability server functions scoped to baby and audience.';

CREATE TABLE public.lekha_captures (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 appointment_id uuid NOT NULL UNIQUE REFERENCES public.care_appointments(id),
 baby_id uuid NOT NULL REFERENCES public.care_profiles(id),
 mode text NOT NULL DEFAULT 'after' CHECK (mode IN ('live','after')),
 status text NOT NULL DEFAULT 'capturing' CHECK (status IN ('capturing','paused','ended','review','approved')),
 consent_at timestamptz,
 plan_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
 original_segments jsonb NOT NULL DEFAULT '[]'::jsonb,
 edited_notes text NOT NULL DEFAULT '',
 draft_card jsonb,
 approved_card jsonb,
 revision bigint NOT NULL DEFAULT 0,
 started_at timestamptz NOT NULL DEFAULT now(),
 ended_at timestamptz,
 approved_at timestamptz,
 updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.lekha_captures TO service_role;
ALTER TABLE public.lekha_captures ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.lekha_captures IS 'Demo workspace clinical documentation; server-validated care-team capabilities only. Raw audio is transient; original recognized segments remain distinct from edited notes and reviewed cards.';
CREATE TABLE public.lekha_segments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 capture_id uuid NOT NULL REFERENCES public.lekha_captures(id),
 event_key uuid NOT NULL,
 speaker text NOT NULL DEFAULT 'Conversation',
 content text NOT NULL,
 spoken_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(capture_id,event_key)
);
GRANT ALL ON public.lekha_segments TO service_role;
ALTER TABLE public.lekha_segments ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.approve_lekha_capture(p_capture uuid, p_card jsonb, p_decision text, p_followup text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.lekha_captures; n uuid;
BEGIN
 SELECT * INTO c FROM public.lekha_captures WHERE id=p_capture FOR UPDATE;
 IF c.id IS NULL THEN RAISE EXCEPTION 'Capture unavailable'; END IF;
 IF c.status='approved' THEN SELECT id INTO n FROM public.clinical_notes WHERE appointment_id=c.appointment_id ORDER BY created_at DESC LIMIT 1; RETURN n; END IF;
 IF c.status<>'review' OR c.ended_at IS NULL OR c.draft_card IS NULL THEN RAISE EXCEPTION 'Review an ended appointment first'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.care_appointments WHERE id=c.appointment_id AND baby_id=c.baby_id AND status='Completed') THEN RAISE EXCEPTION 'Appointment must be completed'; END IF;
 IF EXISTS (SELECT 1 FROM public.clinical_notes WHERE appointment_id=c.appointment_id) THEN RAISE EXCEPTION 'Appointment already documented'; END IF;
 INSERT INTO public.clinical_notes(baby_id,appointment_id,observations,decision,follow_up) VALUES(c.baby_id,c.appointment_id,p_card::text,p_decision,p_followup) RETURNING id INTO n;
 UPDATE public.lekha_captures SET status='approved',approved_card=p_card,approved_at=now(),updated_at=now() WHERE id=c.id;
 INSERT INTO public.care_events(baby_id,kind,summary,caregiver_visible) VALUES(c.baby_id,'Clinical Note','Clinician-reviewed appointment documentation saved to Sutra',false);
 IF length(p_followup)>0 THEN INSERT INTO public.care_events(baby_id,kind,summary,caregiver_visible) VALUES(c.baby_id,'Follow-up',p_followup,true); END IF;
 INSERT INTO public.audit_log(entity,entity_id,action,actor_role,detail) VALUES('lekha_capture',c.id::text,'approved','care-team',jsonb_build_object('appointment_id',c.appointment_id,'note_id',n));
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.approve_lekha_capture(uuid,jsonb,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.approve_lekha_capture(uuid,jsonb,text,text) TO service_role;

CREATE TABLE public.care_chat_files (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 baby_id uuid NOT NULL REFERENCES public.care_profiles(id),
 name text NOT NULL DEFAULT 'file',
 mime text NOT NULL DEFAULT 'application/octet-stream',
 data text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.care_chat_files TO service_role;
ALTER TABLE public.care_chat_files ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.care_chat_messages (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 baby_id uuid NOT NULL REFERENCES public.care_profiles(id),
 sender text NOT NULL CHECK (sender IN ('care-team','caregiver','system')),
 kind text NOT NULL DEFAULT 'text' CONSTRAINT care_chat_messages_kind_check CHECK (kind = ANY (ARRAY['text','voice','file','appointment','svara_card','reaction'])),
 body text NOT NULL DEFAULT '',
 ref_id uuid,
 file_id uuid REFERENCES public.care_chat_files(id),
 read_by_team_at timestamptz,
 read_by_caregiver_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 reply_to uuid
);
CREATE INDEX care_chat_messages_baby_idx ON public.care_chat_messages(baby_id, created_at);
GRANT ALL ON public.care_chat_messages TO service_role;
ALTER TABLE public.care_chat_messages ENABLE ROW LEVEL SECURITY;

CREATE INDEX care_appointments_baby_idx ON public.care_appointments(baby_id, starts_at);
CREATE INDEX health_cards_baby_idx ON public.health_cards(baby_id, created_at);
CREATE INDEX clinical_notes_baby_idx ON public.clinical_notes(baby_id);
CREATE INDEX clinical_notes_appointment_idx ON public.clinical_notes(appointment_id);
CREATE INDEX care_events_baby_idx ON public.care_events(baby_id, created_at);
CREATE INDEX caregiver_responses_baby_idx ON public.caregiver_responses(baby_id);
CREATE INDEX lekha_captures_baby_idx ON public.lekha_captures(baby_id);
CREATE INDEX care_chat_files_baby_idx ON public.care_chat_files(baby_id);
CREATE INDEX demo_sessions_profile_idx ON public.demo_sessions(caregiver_profile_id);

INSERT INTO public.care_facility(workspace,settings) VALUES ('hackathon-demo','{"facilityName":"Nayuva Demo Hospital","address":"Bengaluru, India","mapsLink":""}'::jsonb) ON CONFLICT DO NOTHING;
INSERT INTO public.care_profiles(id,workspace,baby_name,caregiver_name,plan) VALUES ('11111111-1111-4111-8111-111111111111','hackathon-demo','Aarav Sharma','Meera Sharma','{"babyName":"Aarav Sharma","dob":"2026-11-18","sex":"Male","birthWeight":3.1,"gestationalAge":"Term","deliveryType":"Vaginal","caregiverName":"Meera Sharma","relationship":"Mother","mobile":"9876543210","language":"English","specialCare":"No","specialReasons":[],"specialInstructions":"","conditions":["None of the above"],"conditionsOther":"","topicSchedules":{},"takingMedication":"No","medications":[],"categories":["Feeding"],"frequency":"Daily","customInterval":1,"checkinTime":"18:00","followupDate":"","followupTime":"","followupReason":"Routine newborn follow-up","neonatalConditions":[],"protocolApproved":true}'::jsonb) ON CONFLICT DO NOTHING;