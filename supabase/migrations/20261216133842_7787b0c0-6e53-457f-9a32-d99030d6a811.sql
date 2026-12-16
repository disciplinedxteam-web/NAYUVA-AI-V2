CREATE OR REPLACE FUNCTION public.approve_lekha_capture(p_capture uuid, p_card jsonb, p_decision text, p_followup text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
 RETURN n;
END $function$;

DROP TABLE public.care_chat_messages;
DROP TABLE public.care_chat_files;
DROP TABLE public.topic_schedules;
DROP TABLE public.trigger_rules;
DROP TABLE public.audit_log;
DROP FUNCTION public.audit_block_changes();