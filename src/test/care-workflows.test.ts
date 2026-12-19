/** Integration tests for the rest of the care workflows, run against the real server logic (see helpers/care-harness). */
import { beforeAll, describe, expect, it, vi } from 'vitest';
vi.mock('@tanstack/react-start', async () => (await import('./helpers/care-harness')).startMock);
vi.mock('@tanstack/react-start/server', async () => (await import('./helpers/care-harness')).serverMock);
vi.mock('@/integrations/supabase/client.server', async () => ({ supabaseAdmin: (await import('./helpers/care-harness')).db }));
import { IDS, as, call, modelSays, openHospital, refusal, response, sarvam, table } from './helpers/care-harness';
import * as care from '@/lib/care.functions';
import { emptyPlan } from '@/lib/care-domain';
import { indiaDate } from '@/lib/growth-data';
import { DEMO_PASSWORD, LIMITS } from '@/lib/security';

const day = (offset: number) => indiaDate(Date.now() + offset * 86400000);
const plan = { ...emptyPlan, babyName: 'Ananya Iyer', dob: day(-9), sex: 'Female' as const, birthWeight: 3.1, caregiverName: 'Lakshmi Iyer', mobile: '9876543210', categories: ['Feeding', 'Temperature'] };
let babyId = '';
beforeAll(async () => { vi.stubEnv('SARVAM_API_KEY', 'test-key'); ({ babyId } = await openHospital(plan)); });

describe('Milan appointments', () => {
  let visit = '';
  it('lets the care team book a visit and tells the family', async () => {
    as('nurse');
    const booked = await call<{ id: string }>(care.createAppointment, { babyId, date: day(3), time: '10:30', endTime: '11:00', reason: 'Weight review', mode: 'offline' });
    visit = booked.id;
    as('family');
    const mine = await call<{ appointments: { id: string; status: string }[]; events: { summary: string }[] }>(care.getCareData);
    expect(mine.appointments).toEqual([expect.objectContaining({ id: visit, status: 'Scheduled' })]);
    expect(mine.events.some((e) => /In-person Weight review scheduled/.test(e.summary))).toBe(true);
  });
  it('does not let a family book, complete or cancel a visit', async () => {
    as('family');
    expect(await refusal(call(care.createAppointment, { babyId, date: day(4), time: '10:30', reason: 'Feeding review', mode: 'offline' }))).toBe(403);
    await expect(call(care.updateAppointment, { id: visit, status: 'Completed' })).rejects.toThrow('Action unavailable');
    await expect(call(care.updateAppointment, { id: visit, status: 'Cancelled' })).rejects.toThrow('Action unavailable');
  });
  it('needs a future date and time for a reschedule request', async () => {
    as('family');
    await expect(call(care.updateAppointment, { id: visit, status: 'Reschedule requested' })).rejects.toThrow('Choose your preferred date and time');
    await expect(call(care.updateAppointment, { id: visit, status: 'Reschedule requested', preferredDate: day(-2), preferredTime: '09:00' })).rejects.toThrow('Choose a future date and time');
  });
  it('moves the visit only when the care team approves the family’s request', async () => {
    as('family');
    await call(care.updateAppointment, { id: visit, status: 'Reschedule requested', preferredDate: day(5), preferredTime: '09:00', note: 'Travelling' });
    const before = table('care_appointments')[0]!['starts_at'];
    as('nurse');
    await expect(call(care.updateAppointment, { id: visit, status: 'Reschedule requested', preferredDate: day(6), preferredTime: '09:00' })).rejects.toThrow('Action unavailable');
    await call(care.updateAppointment, { id: visit, status: 'Reschedule approved' });
    const after = table('care_appointments')[0]!;
    expect(after['starts_at']).not.toBe(before);
    expect(after['starts_at']).toBe(new Date(`${day(5)}T09:00:00+05:30`).toISOString());
    // The visit keeps its half-hour length.
    expect(Date.parse(after['ends_at']) - Date.parse(after['starts_at'])).toBe(30 * 60000);
    expect(after['status']).toBe('Scheduled');
    await expect(call(care.updateAppointment, { id: visit, status: 'Reschedule declined' })).rejects.toThrow('There is no pending reschedule request');
  });
  it('keeps the original time when a request is declined', async () => {
    as('family'); await call(care.updateAppointment, { id: visit, status: 'Reschedule requested', preferredDate: day(8), preferredTime: '15:00' });
    const kept = table('care_appointments')[0]!['starts_at'];
    as('nurse'); await call(care.updateAppointment, { id: visit, status: 'Reschedule declined' });
    expect(table('care_appointments')[0]!['starts_at']).toBe(kept);
  });
  it('records a clinical note only for a completed visit, and hides the private note from the family', async () => {
    as('nurse');
    const note = { appointmentId: visit, observations: 'Weight 3.2 kg', decision: 'Continue feeding plan', followUp: 'Weigh again in one week', additionalNote: 'Mother anxious' };
    await expect(call(care.saveClinicalNote, note)).rejects.toThrow('Complete the appointment before recording it');
    await call(care.updateAppointment, { id: visit, status: 'Completed' });
    await call(care.saveClinicalNote, note);
    await expect(call(care.updateAppointment, { id: visit, status: 'Cancelled' })).rejects.toThrow('already closed');
    as('family');
    const mine = await call<{ notes: { additional_note: string; decision: string }[]; events: { kind: string }[] }>(care.getCareData);
    expect(mine.notes).toEqual([expect.objectContaining({ decision: 'Continue feeding plan', additional_note: '' })]);
    expect(mine.events.map((e) => e.kind)).toContain('Follow-up');
    expect(mine.events.map((e) => e.kind)).not.toContain('Clinical Note');
  });
});

describe('Lekha visit documentation', () => {
  let visit = '';
  it('turns the clinician’s own notes into a draft that only a clinician approval makes a record', async () => {
    as('doctor');
    visit = (await call<{ id: string }>(care.createAppointment, { babyId, date: day(1), time: '12:00', reason: 'Feeding review', mode: 'offline' })).id;
    expect(await call(care.getLekhaCapture, { appointmentId: visit })).toEqual({ capture: null, segments: [] });
    const capture = await call<{ revision: number; mode: string }>(care.startLekhaCapture, { appointmentId: visit, mode: 'live', consent: true });
    // Nothing is saved yet, so the clinician may still switch to writing after the visit.
    const switched = await call<{ revision: number; mode: string }>(care.startLekhaCapture, { appointmentId: visit, mode: 'after', consent: true });
    expect([capture.mode, switched.mode]).toEqual(['live', 'after']);
    await expect(call(care.saveLekhaProgress, { appointmentId: visit, notes: '  ', revision: switched.revision, status: 'ended' })).rejects.toThrow('Add notes or capture a conversation before ending.');
    await expect(call(care.generateLekhaDraft, { appointmentId: visit })).rejects.toThrow('End the appointment and save the notes first.');
    const ended = await call<{ revision: number }>(care.saveLekhaProgress, { appointmentId: visit, notes: 'Feeding 8 times a day. Weight 3.3 kg. Review in a week.', revision: switched.revision, status: 'ended' });
    // A second window holding the old version cannot overwrite the saved notes.
    await expect(call(care.saveLekhaProgress, { appointmentId: visit, notes: 'stale', revision: switched.revision, status: 'paused' })).rejects.toThrow('changed in another window');
    expect(ended.revision).toBe(switched.revision + 1);
    expect(table('care_appointments').find((a) => a['id'] === visit)?.['status']).toBe('Completed');
    modelSays({ topics: [{ title: 'Feeding', finding: '8 feeds a day', status: 'Normal', quote: 'Feeding 8 times a day' }, { title: 'Follow-up', finding: 'Review in a week', status: 'Normal', quote: 'Review in a week' }], priority: 'Routine', priorityReason: 'No concerns stated', summary: 'Feeding is established.' });
    const draft = await call<{ topics: unknown[] }>(care.generateLekhaDraft, { appointmentId: visit });
    // Asking again returns the saved draft instead of paying for a second model call.
    const calls = sarvam.calls.length;
    expect(await call(care.generateLekhaDraft, { appointmentId: visit })).toEqual(draft);
    expect(sarvam.calls).toHaveLength(calls);
    expect(table('clinical_notes').some((n) => n['appointment_id'] === visit)).toBe(false);
    const approved = await call<{ noteId: string }>(care.approveLekhaDraft, { appointmentId: visit, card: draft, approved: true });
    expect(table('clinical_notes').find((n) => n['id'] === approved.noteId)?.['follow_up']).toBe('Review in a week');
    // Approving twice returns the same record.
    expect((await call<{ noteId: string }>(care.approveLekhaDraft, { appointmentId: visit, card: draft, approved: true })).noteId).toBe(approved.noteId);
    await expect(call(care.startLekhaCapture, { appointmentId: visit, mode: 'after', consent: true })).rejects.toThrow('already documented');
  });
  it('is closed to families and to doctors who are not assigned to the baby', async () => {
    as('family'); expect(await refusal(call(care.getLekhaCapture, { appointmentId: visit }))).toBe(403);
    as('other-doctor'); expect(await refusal(call(care.getLekhaCapture, { appointmentId: visit }))).toBe(403);
  });
  it('organises a typed note without inventing a category when the model fails', async () => {
    as('doctor');
    modelSays({ topics: [{ title: 'Temperature', finding: '37.0 °C', status: 'Normal', quote: '37.0' }], priority: 'Routine', priorityReason: 'Stable', summary: 'Stable.' });
    const card = await call<{ topics: { title: string }[] }>(care.structureLekhaNote, { appointmentId: visit, note: 'Temp 37.0', checklist: [{ key: 'temp', title: 'Temperature' }] });
    expect(card.topics[0]?.title).toBe('Temperature');
    sarvam.replies.push({ status: 402, json: {} });
    await expect(call(care.structureLekhaNote, { appointmentId: visit, note: 'Temp 37.0', checklist: [] })).rejects.toThrow('Sarvam has no credits available');
  });
});

describe('online visits', () => {
  let visit = '';
  it('needs both people to agree before anything is transcribed, and only the care team can read or end it', async () => {
    as('nurse');
    visit = (await call<{ id: string }>(care.createAppointment, { babyId, date: day(2), time: '16:00', reason: 'Condition follow-up', mode: 'online' })).id;
    const audio = btoa('x'.repeat(200)), segment = { id: visit, key: crypto.randomUUID(), audio, when: new Date().toISOString() };
    const team = await call<{ channel: string; role: string; peerName: string }>(care.joinOnlineAppointment, { id: visit, consent: true });
    expect(team).toMatchObject({ role: 'care-team', peerName: 'Lakshmi Iyer (caregiver)' });
    expect(await call(care.onlineConsentStatus, { id: visit })).toEqual({ bothConsented: false });
    await expect(call(care.transcribeOnlineSegment, segment)).rejects.toThrow('Both participants must consent first.');
    as('family');
    const family = await call<{ channel: string; role: string }>(care.joinOnlineAppointment, { id: visit, consent: true });
    expect(family.channel).toBe(team.channel);
    expect(await call(care.onlineConsentStatus, { id: visit })).toEqual({ bothConsented: true });
    sarvam.replies.push({ transcript: 'She is feeding well now', language_code: 'en-IN' });
    await call(care.transcribeOnlineSegment, segment);
    // The speaker label comes from the signed-in role, not from the browser.
    expect(table('appointment_transcripts')[0]).toMatchObject({ speaker: 'Lakshmi Iyer (caregiver)', content: 'She is feeding well now' });
    expect(await call(care.getOnlineTranscript, { id: visit })).toEqual([]);
    expect(await refusal(call(care.getAppointmentTranscript, { id: visit }))).toBe(403);
    expect(await refusal(call(care.finishOnlineConsultation, { id: visit }))).toBe(403);
    expect((await call<unknown[]>(care.getOnlineAppointments)).length).toBe(1);
    as('nurse');
    expect(await call(care.getAppointmentTranscript, { id: visit })).toBe('Lakshmi Iyer (caregiver): She is feeding well now');
    expect(await call(care.finishOnlineConsultation, { id: visit })).toEqual({ ok: true });
    expect(table('lekha_captures').find((c) => c['appointment_id'] === visit)).toMatchObject({ status: 'ended', mode: 'live' });
    await expect(call(care.joinOnlineAppointment, { id: visit, consent: true })).rejects.toThrow('This appointment is closed.');
    as('other-doctor'); expect(await refusal(call(care.joinOnlineAppointment, { id: visit, consent: true }))).toBe(403);
  });
});

describe('Sutra', () => {
  it('answers from the baby’s own record, keeps only sources that are real documents, and saves the conversation', async () => {
    as('doctor');
    modelSays('<think>private reasoning</think>Ananya was weighed at **3.2 kg**.\nSOURCES: R1, R99');
    const first = await call<{ answer: string; conversationId: string }>(care.askSutra, { babyId, question: 'What was the last weight?', focus: [] });
    expect(first.answer).toContain('3.2 kg');
    expect(first.answer).not.toContain('private reasoning');
    expect(first.answer).not.toContain('R99');
    const system = sarvam.calls.at(-1)?.body.messages[0].content as string;
    expect(system).toContain('Answer ONLY from the authorized care record');
    expect(system).toContain('Continue feeding plan');
    // The clinician's private side note is never part of what the assistant reads.
    expect(system).not.toContain('Mother anxious');
    modelSays('It was measured at the visit.');
    await call(care.askSutra, { babyId, question: 'When?', focus: [], conversationId: first.conversationId });
    // The earlier turns are read from the saved conversation, not taken from the browser.
    expect(sarvam.calls.at(-1)?.body.messages.map((m: { role: string }) => m.role)).toEqual(['system', 'user', 'assistant', 'user']);
    const history = await call<{ conversations: { id: string }[]; messages: unknown[] }>(care.getSutraHistory, { babyId, conversationId: first.conversationId });
    expect(history.messages).toHaveLength(4);
  });
  it('never shows a family the clinician’s private notes or the care team’s conversations', async () => {
    as('family');
    modelSays('Your baby is being followed by the care team.');
    await call(care.askSutra, { babyId, question: 'How is my baby doing?', focus: [] });
    const record = sarvam.calls.at(-1)?.body.messages[0].content as string;
    expect(record).not.toContain('Mother anxious');
    expect(record).not.toContain('Continue feeding plan');
    const mine = await call<{ conversations: { audience: string }[] }>(care.getSutraHistory, { babyId });
    expect(mine.conversations.map((c) => c.audience)).toEqual(['caregiver']);
    const teamConversation = table('sutra_conversations').find((c) => c['audience'] === 'care-team')?.['id'];
    await expect(call(care.getSutraHistory, { babyId, conversationId: teamConversation })).rejects.toThrow('Conversation unavailable for this profile.');
    await expect(call(care.askSutra, { babyId, question: 'More?', focus: [], conversationId: teamConversation })).rejects.toThrow('Conversation unavailable for this profile.');
  });
  it('offers the booking card to clinicians only, and books through the same rules as Milan', async () => {
    as('doctor'); modelSays('I can help you schedule that.');
    expect((await call<{ answer: string }>(care.askSutra, { babyId, question: 'Schedule an appointment for next week', focus: [] })).answer).toContain(`[[schedule:${babyId}]]`);
    await expect(call(care.sutraSchedule, { babyId, date: day(-1), time: '10:00', reason: 'Weight review', mode: 'offline', label: 'Book it' })).rejects.toThrow('Choose a future date and time.');
    await expect(call(care.sutraSchedule, { babyId, date: day(6), time: '10:00', endTime: '09:30', reason: 'Weight review', mode: 'offline', label: 'Book it' })).rejects.toThrow('End time must be after start time.');
    const booked = await call<{ answer: string; appointmentId: string }>(care.sutraSchedule, { babyId, date: day(6), time: '10:00', endTime: '10:30', reason: 'Weight review', mode: 'online', label: 'Book it' });
    expect(booked.answer).toContain(`[[booked:${booked.appointmentId}]]`);
    expect(table('online_appointments').some((o) => o['appointment_id'] === booked.appointmentId)).toBe(true);
    as('family'); modelSays('Please ask your care team.');
    expect((await call<{ answer: string }>(care.askSutra, { babyId, question: 'Schedule an appointment for next week', focus: [] })).answer).not.toContain('[[schedule:');
    expect(await refusal(call(care.sutraSchedule, { babyId, date: day(6), time: '10:00', reason: 'Weight review', mode: 'offline', label: 'x' }))).toBe(403);
  });
  it('pauses a session that asks Sutra too often, with a wait time', async () => {
    as('other-doctor');
    // Not this doctor's baby: every question is refused, but each one still counts against the limit.
    for (let i = 0; i < LIMITS.assistant.limit; i++) expect(await refusal(call(care.askSutra, { babyId, question: 'x', focus: [] }))).toBe(403);
    expect(await refusal(call(care.askSutra, { babyId, question: 'x', focus: [] }))).toBe(429);
    expect(response.headers['Retry-After']).toBe(String(LIMITS.assistant.block));
  });
});

describe('growth, Taal and follow-up calls', () => {
  it('records a measured weight once per date and refuses impossible dates', async () => {
    as('nurse');
    await expect(call(care.addWeight, { babyId, date: day(-30), kg: 3 })).rejects.toThrow('cannot be before the date of birth');
    await expect(call(care.addWeight, { babyId, date: day(2), kg: 3 })).rejects.toThrow('cannot be in the future');
    await call(care.addWeight, { babyId, date: day(-2), kg: 3.24 });
    await call(care.addWeight, { babyId, date: day(-2), kg: 3.256 });
    const growth = await call<{ canRecord: boolean; points: { kg: number }[] }>(care.getGrowth, { babyId });
    expect(growth.canRecord).toBe(true);
    expect(growth.points.map((p) => p.kg)).toEqual([3.1, 3.26]);
    as('family');
    expect(await refusal(call(care.addWeight, { babyId, date: day(-1), kg: 3.3 }))).toBe(403);
    expect((await call<{ canRecord: boolean }>(care.getGrowth, { babyId })).canRecord).toBe(false);
  });
  it('shows each clinician only their own families in Taal', async () => {
    as('nurse'); expect((await call<{ rows: { baby: string; metrics: { lifetimeAppointments: number } }[] }>(care.getTaalRoster)).rows).toEqual([expect.objectContaining({ baby: 'Ananya Iyer' })]);
    as('other-doctor'); expect((await call<{ rows: unknown[] }>(care.getTaalRoster)).rows).toEqual([]);
    as('family'); expect(await refusal(call(care.getTaalRoster))).toBe(403);
  });
  it('logs a follow-up call for the monthly report without showing it to the family', async () => {
    as('nurse'); await call(care.logFollowUpCall, { babyId });
    const report = await call<{ months: { calls: number }[] }>(care.getOutcomeReports);
    expect(JSON.stringify(report.months[0])).toContain('"followUpCalls":1');
    as('family');
    expect((await call<{ events: { kind: string }[] }>(care.getCareData)).events.some((e) => e.kind === 'Follow-up call')).toBe(false);
    expect(await refusal(call(care.logFollowUpCall, { babyId }))).toBe(403);
  });
});

describe('read aloud, speech and settings', () => {
  it('translates wording that is not in the chosen language before speaking it', async () => {
    as('family');
    sarvam.replies.push({ translated_text: 'సమీక్ష వర్గం: సాధారణం' }, { audios: ['QUJD'] });
    expect(await call(care.readAloud, { text: 'Review category: Routine.', language: 'te-IN' })).toEqual({ audio: 'QUJD' });
    expect(sarvam.calls.at(-2)?.url).toContain('/translate');
    expect(sarvam.calls.at(-1)?.body.text).toBe('సమీక్ష వర్గం: సాధారణం');
    // English wording read in English needs no translation.
    sarvam.replies.push({ audios: ['REVG'] }); const before = sarvam.calls.length;
    await call(care.readAloud, { text: 'Review category: Routine.', language: 'en-IN' });
    expect(sarvam.calls).toHaveLength(before + 1);
    sarvam.replies.push({ audios: [] });
    await expect(call(care.readAloud, { text: 'Hello.', language: 'en-IN' })).rejects.toThrow('No audio was produced.');
    await expect(call(care.readAloud, { text: 'Hello.', language: 'fr-FR' })).rejects.toThrow();
  });
  it('speaks and transcribes only for someone who is signed in', async () => {
    as('family');
    sarvam.replies.push({ audios: ['QQ=='] });
    expect(await call(care.speakText, { text: 'Hello [aside] there' })).toEqual({ audio: 'QQ==' });
    expect(sarvam.calls.at(-1)?.body.text).toBe('Hello  there');
    sarvam.replies.push({ transcript: ' She fed eight times ', language_code: 'en-IN' });
    expect(await call(care.transcribeSpeech, { audio: btoa('x'.repeat(200)), mime: 'audio/webm;codecs=opus' })).toEqual({ transcript: 'She fed eight times', language: 'en-IN' });
    sarvam.replies.push({ transcript: '' });
    await expect(call(care.transcribeSpeech, { audio: btoa('x'.repeat(200)), mime: 'audio/wav' })).rejects.toThrow('No speech was recognised');
    as('stranger'); expect(await refusal(call(care.speakText, { text: 'Hello' }))).toBe(401);
  });
  it('lets the care team change hospital details and keeps each family’s photo to that family', async () => {
    as('nurse');
    await expect(call(care.saveSettings, { facilityName: 'X', address: '', mapsLink: 'http://insecure.example', careTeamContact: '', emergencyContact: '', ambulanceNumber: '', afterHoursContact: '' })).rejects.toThrow();
    await call(care.saveSettings, { facilityName: 'Nayuva Children’s Hospital', address: 'Hyderabad', mapsLink: 'https://maps.example/x', careTeamContact: '040', emergencyContact: '108', ambulanceNumber: '108', afterHoursContact: '040' });
    await call(care.saveProfilePhoto, { photo: 'data:image/jpeg;base64,TEAM' });
    as('family');
    expect(await refusal(call(care.saveSettings, { facilityName: 'Mine', address: '', mapsLink: '', careTeamContact: '', emergencyContact: '', ambulanceNumber: '', afterHoursContact: '' }))).toBe(403);
    await call(care.saveProfilePhoto, { photo: 'data:image/jpeg;base64,FAMILY' });
    await expect(call(care.saveProfilePhoto, { photo: 'data:text/html;base64,AAAA' })).rejects.toThrow();
    const mine = await call<{ settings: Record<string, unknown> }>(care.getCareData);
    expect(mine.settings).toMatchObject({ facilityName: 'Nayuva Children’s Hospital', teamPhoto: 'data:image/jpeg;base64,TEAM', caregiverPhotos: { [babyId]: 'data:image/jpeg;base64,FAMILY' } });
  });
});

describe('sign-in protection and staff administration', () => {
  it('pauses sign-in after the fifth wrong password and records it without naming anyone', async () => {
    as('attacker');
    for (let i = 0; i < LIMITS.loginFailures.limit; i++) expect(await refusal(call(care.signIn, { email: 'nobody@nayuva.health', password: 'guess' }))).toBe(401);
    expect(await refusal(call(care.signIn, { email: 'nobody@nayuva.health', password: 'guess' }))).toBe(429);
    expect(response.headers['Retry-After']).toBe('30');
    // Even the right password is refused while sign-in is paused.
    expect(await refusal(call(care.signIn, { email: 'kavita@nayuva.health', password: DEMO_PASSWORD }))).toBe(429);
    expect(table('staff_audit_log').filter((a) => a['action'] === 'Sign-in paused').map((a) => a['staff_name'])).toEqual(['Unknown visitor']);
  });
  it('refuses the sixth request-limit probe inside the window', async () => {
    as('prober');
    for (let i = 0; i < LIMITS.probe.limit; i++) expect(await call(care.securityProbe)).toEqual({ ok: true });
    expect(await refusal(call(care.securityProbe))).toBe(429);
  });
  it('lists demo logins with names only', async () => {
    as('visitor-2');
    table('login_accounts').forEach((a) => { a['demo'] = true; });
    expect(await call(care.listStaffDemos, { role: 'doctor' })).toEqual([expect.objectContaining({ name: 'Dr. Ananya Rao', email: 'dr.ananya@nayuva.health' }), expect.objectContaining({ name: 'Dr. Rajesh Menon' })]);
    const families = await call<Record<string, unknown>[]>(care.listCaregiverDemos);
    expect(families).toEqual([{ id: babyId, baby_name: 'Ananya Iyer', caregiver_name: 'Lakshmi Iyer', email: 'lakshmi@nayuva.health', photo: 'data:image/jpeg;base64,FAMILY' }]);
  });
  it('lets only the admin add staff, gives them a login, and refuses a duplicate', async () => {
    as('nurse'); expect(await refusal(call(care.createStaff, { name: 'Meera Nair', role: 'nurse', title: 'Staff Nurse' }))).toBe(403);
    as('admin');
    const added = await call<{ name: string; email: string }>(care.createStaff, { name: 'Vikram Shah', role: 'doctor', title: 'Paediatrician' });
    expect(added).toMatchObject({ name: 'Dr. Vikram Shah', email: 'dr.vikram@nayuva.health' });
    await expect(call(care.createStaff, { name: 'dr. vikram shah', role: 'doctor', title: 'Paediatrician' })).rejects.toThrow('A doctor with this name already exists.');
    await expect(call(care.createStaff, { name: 'V', role: 'doctor', title: 'Paediatrician' })).rejects.toThrow();
    as('new-doctor');
    expect(await call(care.signIn, { email: added.email, password: DEMO_PASSWORD })).toEqual({ kind: 'doctor' });
    expect(await call(care.requireArea, { area: 'staff' })).toEqual({ kind: 'doctor' });
    expect(await refusal(call(care.requireArea, { area: 'admin' }))).toBe(403);
  });
  it('signs a staff member out everywhere once their profile is switched off', async () => {
    table('clinical_staff').find((s) => s['name'] === 'Dr. Vikram Shah')!['active'] = false;
    as('new-doctor');
    expect(await refusal(call(care.getCareData))).toBe(401);
    expect(await refusal(call(care.signIn, { email: 'dr.vikram@nayuva.health', password: DEMO_PASSWORD }))).toBe(401);
  });
});

describe('Care Plan changes', () => {
  it('lets only a nurse edit a plan, and moves open escalations when the doctor changes', async () => {
    as('doctor'); expect(await refusal(call(care.savePlan, { id: babyId, plan, assignedDoctorId: IDS.otherDoctor }))).toBe(403);
    table('health_cards').push({ id: crypto.randomUUID(), baby_id: babyId, triage_status: 'escalated', reviewed: false, escalated_to: IDS.doctor, created_at: new Date().toISOString(), priority: 'Review Needed', summary_text: null, scheduled_for: null });
    as('nurse');
    await expect(call(care.savePlan, { plan: { ...plan, babyName: 'Second Baby' }, assignedDoctorId: IDS.nurse })).rejects.toThrow('Choose an active doctor for this baby.');
    await expect(call(care.savePlan, { plan: { ...plan, categories: [] }, assignedDoctorId: IDS.doctor })).rejects.toThrow();
    await call(care.savePlan, { id: babyId, plan: { ...plan, specialCare: 'Yes', specialInstructions: 'Keep warm', specialReasons: ['Prematurity'] }, assignedDoctorId: IDS.otherDoctor });
    expect(table('health_cards').at(-1)?.['escalated_to']).toBe(IDS.otherDoctor);
    // The weights already recorded survive an edit of the plan.
    expect((table('care_profiles')[0]!['plan'] as { weightLog: unknown[] }).weightLog).toHaveLength(1);
    as('other-doctor'); expect((await call<{ babies: unknown[] }>(care.getCareData)).babies).toHaveLength(1);
    as('doctor'); expect((await call<{ babies: unknown[] }>(care.getCareData)).babies).toHaveLength(0);
  });
  it('deletes a Care Plan with every linked record, nurse only', async () => {
    as('other-doctor'); expect(await refusal(call(care.deleteCarePlan, { id: babyId }))).toBe(403);
    as('nurse'); expect(await call(care.deleteCarePlan, { id: babyId })).toEqual({ ok: true });
    for (const name of ['care_profiles', 'care_appointments', 'health_cards', 'clinical_notes', 'care_events', 'sutra_conversations', 'sutra_messages', 'lekha_captures', 'online_appointments', 'appointment_transcripts']) expect(table(name).filter((r) => r['baby_id'] === babyId || r['id'] === babyId), name).toEqual([]);
    expect(table('sutra_messages')).toEqual([]);
    as('family'); expect(await refusal(call(care.getCareData))).toBe(401);
  });
});
