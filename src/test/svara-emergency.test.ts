/** Svara emergency: a Priority danger sign ends the check-in, sends the Health Card to the nurse without caregiver
 * approval and points the family to the nearest hospital. Run against the real server logic (see helpers/care-harness). */
import { beforeAll, describe, expect, it, vi } from 'vitest';
vi.mock('@tanstack/react-start', async () => (await import('./helpers/care-harness')).startMock);
vi.mock('@tanstack/react-start/server', async () => (await import('./helpers/care-harness')).serverMock);
vi.mock('@tanstack/react-router', () => ({ createFileRoute: () => (config: unknown) => config }));
vi.mock('@/integrations/supabase/client.server', async () => ({ supabaseAdmin: (await import('./helpers/care-harness')).db }));
import { as, call, modelSays, openHospital, refusal, sarvam, table } from './helpers/care-harness';
import * as care from '@/lib/care.functions';
import { emptyPlan } from '@/lib/care-domain';
import { indiaDate } from '@/lib/growth-data';
import { answerTopics, CONCERN_RULE, emergencyMessage, emergencyToolNote, isEmergencyCard, storedEmergency, urgentReasons } from '@/lib/emergency';
import { dialable, directionsLink, distanceKm, distanceLabel, nearestHospitals } from '@/lib/nearest-hospital';
import { factsWithSpoken, normalizeFacts, spokenSigns } from '@/lib/triage-rules';
import { staffReminders } from '@/lib/reminders';
import { NEONATAL_CONDITIONS, svaraBrief } from '@/lib/day-protocol';
import { webhookToken } from '@/lib/svara-webhook-auth';
import { Route as Observations } from '@/routes/api/public/sarvam-observations';
import { Route as Webhook } from '@/routes/api/public/sarvam-webhook';

type Handler = (args: { request: Request }) => Promise<Response>;
const post = (route: unknown, body: unknown, url = 'http://localhost/api') => (route as { server: { handlers: Record<string, Handler> } }).server.handlers['POST']!({ request: new Request(url, { method: 'POST', body: JSON.stringify(body) }) });
const plan = { ...emptyPlan, babyName: 'Ananya Iyer', dob: indiaDate(Date.now() - 4 * 86400000), sex: 'Female' as const, birthWeight: 3.1, caregiverName: 'Lakshmi Iyer', mobile: '9876543210', language: 'English', categories: ['Feeding', 'Temperature'] };
const facts = (signs: Record<string, string>, more: Record<string, unknown> = {}) => ({ facts: { temperatureC: null, feeds24h: null, wetDiapers24h: null, weightKg: null, weightDate: null, signs, vaccination: {}, ...more } });
const calm = [{ role: 'bot', content: 'How is Ananya feeding?' }, { role: 'user', content: 'She is feeding well, nine times.' }];
const danger = [...calm, { role: 'bot', content: 'A quick safety check. Has your baby had fits?' }, { role: 'user', content: 'Yes, she had a fit this morning and her lips looked blue.' }];
const hyderabad = { lat: 17.4126, lng: 78.4482 };
const osm = { elements: [
  { type: 'node', lat: 17.44, lon: 78.47, tags: { amenity: 'hospital', name: 'Far General Hospital', phone: '+91 40 1111 2222' } },
  { type: 'way', center: { lat: 17.4152, lon: 78.4501 }, tags: { amenity: 'hospital', name: 'Rainbow Children’s Hospital', 'contact:phone': '040 2331 9191; 040 0000 0000', 'addr:street': 'Road No 2', 'addr:city': 'Hyderabad' } },
  { type: 'node', lat: 17.4127, lon: 78.4483, tags: { amenity: 'hospital', name: 'City Eye Hospital' } },
  { type: 'node', lat: 17.4128, lon: 78.4484, tags: { amenity: 'hospital', name: 'Day Care Centre', emergency: 'no' } },
  { type: 'node', lat: 17.4129, lon: 78.4485, tags: { amenity: 'hospital' } },
] };

describe('emergency rules', () => {
  it('treats "not able to breathe" and a plea for urgent help as an emergency without relying on the model', () => {
    const said = (content: string) => [{ role: 'bot', content: 'Is now a good time?' }, { role: 'user', content }];
    expect(urgentReasons(factsWithSpoken(null, said('My baby is not able to breathe. I need urgent help.')), 27)).toEqual(expect.arrayContaining(['Not able to breathe or struggling to breathe', 'Caregiver asked for urgent help']));
    for (const words of ["She can't breathe properly", 'He is struggling to breathe', 'The baby is choking', 'He is having trouble breathing']) expect(spokenSigns(said(words)), words).toMatchObject({ cannotBreathe: 'yes' });
    expect(spokenSigns(said('She stopped breathing for a moment'))).toEqual({ breathingPauses: 'yes' });
    for (const words of ['Please help, this is an emergency', 'I need help immediately']) expect(spokenSigns(said(words)), words).toMatchObject({ urgentHelp: 'yes' });
    // The model's "unknown" never cancels words the caregiver plainly said, and a sign the model found is kept.
    expect(urgentReasons(factsWithSpoken(facts({ cannotBreathe: 'unknown', convulsions: 'yes' }).facts, said('He is unable to breathe')), 5)).toEqual(expect.arrayContaining(['Not able to breathe or struggling to breathe', 'Convulsions or fits']));
    // Ordinary answers, denials and Svara's own questions are not an emergency.
    for (const words of ['She is breathing fine, no trouble breathing at all', 'He is not breathing fast', 'No, it is not an emergency', 'She is feeding well and I need no help']) expect(spokenSigns(said(words)), words).toEqual({});
    expect(spokenSigns([{ role: 'bot', content: 'Is the baby not able to breathe?' }, { role: 'user', content: 'No' }])).toEqual({});
  });
  it('is an emergency only when a fixed Priority rule matches what the caregiver said', () => {
    expect(urgentReasons(normalizeFacts(facts({ convulsions: 'yes', blueLips: 'yes' }).facts), 5)).toEqual(expect.arrayContaining(['Convulsions or fits', 'Blue lips or tongue']));
    expect(urgentReasons(normalizeFacts(facts({}, { temperatureC: 38.4 }).facts), 5)).toEqual(['Temperature above 37.5 °C']);
    // Review Needed findings and clear "no" answers never end a check-in.
    expect(urgentReasons(normalizeFacts(facts({ convulsions: 'no', poorFeeding: 'yes' }, { feeds24h: 6 }).facts), 5)).toEqual([]);
    expect(urgentReasons(null, 5)).toEqual([]);
  });
  it('reads only a well-formed saved flag', () => {
    expect(storedEmergency({ emergency: { reasons: ['Convulsions or fits', '', 7] } })).toEqual(['Convulsions or fits']);
    for (const bad of [null, {}, { emergency: true }, { emergency: { reasons: 'yes' } }]) expect(storedEmergency(bad)).toEqual([]);
    expect(isEmergencyCard({ emergency: true })).toBe(true); expect(isEmergencyCard({ emergency: 'true' })).toBe(false); expect(isEmergencyCard(null)).toBe(false);
  });
  it('tells the family to go to a hospital without diagnosing', () => {
    const web = emergencyMessage('Ananya Iyer', 'web'), phone = emergencyMessage('', 'phone');
    // Comfort first, then: Svara finds the hospital for them and the care team is told.
    expect(web).toMatch(/^Please do not worry, I am here to help you\./); expect(web).toContain('Ananya needs to be seen by a doctor right away');
    expect(web).toContain('I am finding the nearest hospital for you'); expect(web).toContain('informed your care team');
    expect(phone).toContain('Your baby'); expect(phone).toContain('1 0 8'); expect(phone).toContain('I am finding the nearest hospital for you');
    expect(web + phone).not.toMatch(/find (a|the nearest) hospital yourself|contact your doctor|cannot give medical advice/i);
    for (const told of [CONCERN_RULE, emergencyToolNote('')]) expect(told).toMatch(/never tell the caregiver to find a hospital|do not tell them to find a hospital/i);
    expect(web + phone).not.toMatch(/diagnos|infection|seizure|disease|critical/i);
    expect(emergencyToolNote('')).toMatch(/^URGENT\..*end the call immediately/);
  });
  it('builds one topic per answer when the card cannot wait for a written summary', () => {
    expect(answerTopics([{ role: 'bot', content: '[Safety check]' }, { role: 'user', content: 'She had a fit' }, { role: 'user', content: 'Lips blue' }])).toEqual([
      { title: 'Safety check', finding: 'She had a fit', status: 'Concern', quote: 'She had a fit' }, { title: 'Caregiver said', finding: 'Lips blue', status: 'Concern', quote: 'Lips blue' }]);
  });
});

describe('nearest hospital', () => {
  it('lists hospitals nearest first, leaving out places that cannot take a sick newborn', () => {
    const found = nearestHospitals(osm, hyderabad);
    expect(found.map((h) => h.name)).toEqual(['Rainbow Children’s Hospital', 'Far General Hospital']);
    expect(found[0]).toMatchObject({ phone: '04023319191', address: 'Road No 2, Hyderabad', mapsLink: 'https://www.google.com/maps/dir/?api=1&destination=17.4152,78.4501&travelmode=driving' });
    expect(found[0]!.distanceKm).toBeLessThan(0.5); expect(found[1]!.distanceKm).toBeGreaterThan(3);
    expect(nearestHospitals(osm, hyderabad, 1)).toHaveLength(1);
    for (const bad of [null, 'x', {}, { elements: 'none' }, { elements: [null, { tags: { name: 'No place' } }] }]) expect(nearestHospitals(bad, hyderabad)).toEqual([]);
  });
  it('measures distance and reads phone numbers safely', () => {
    expect(distanceKm(hyderabad, hyderabad)).toBe(0);
    expect(distanceKm(hyderabad, { lat: 12.9716, lng: 77.5946 })).toBeGreaterThan(480); expect(distanceKm(hyderabad, { lat: 12.9716, lng: 77.5946 })).toBeLessThan(520);
    expect(distanceLabel(0.42)).toBe('420 m away'); expect(distanceLabel(2.34)).toBe('2.3 km away'); expect(distanceLabel(14.6)).toBe('15 km away');
    expect(dialable('+91 40-2331 9191')).toBe('+914023319191'); expect(dialable('n/a')).toBe(''); expect(dialable(undefined)).toBe('');
    expect(directionsLink({ lat: 1, lng: 2 })).toContain('destination=1,2');
  });
});

describe('website check-in', () => {
  let sessionId = '';
  beforeAll(async () => { vi.stubEnv('SARVAM_API_KEY', 'test-key'); await openHospital(plan); as('family'); sessionId = (await call<{ sessionId: string }>(care.prepareSvaraSession, { channel: 'website_voice' })).sessionId; });

  it('carries on when nothing urgent was said, and cannot be forced to skip the family’s review', async () => {
    modelSays(facts({ convulsions: 'no' }, { feeds24h: 9 }));
    expect(await call(care.screenSvaraEmergency, { sessionId, lines: calm })).toEqual({ reasons: [] });
    await expect(call(care.sendSvaraEmergency, { sessionId })).rejects.toThrow('No urgent sign was found');
    expect(table('health_cards')).toHaveLength(0);
  });
  it('keeps the conversation going when the safety check itself fails', async () => {
    sarvam.replies.push({ status: 500, json: {} });
    expect(await call(care.screenSvaraEmergency, { sessionId, lines: calm })).toEqual({ reasons: [] });
  });
  it('is closed to the care team', async () => {
    as('nurse'); expect(await refusal(call(care.screenSvaraEmergency, { sessionId, lines: danger }))).toBe(403); expect(await refusal(call(care.sendSvaraEmergency, { sessionId }))).toBe(403); as('family');
  });
  it('finds the danger sign from the fixed rules as soon as it is said', async () => {
    modelSays(facts({ convulsions: 'yes', blueLips: 'yes' }));
    const r = await call<{ reasons: string[] }>(care.screenSvaraEmergency, { sessionId, lines: danger });
    expect(r.reasons).toEqual(expect.arrayContaining(['Convulsions or fits', 'Blue lips or tongue']));
    // Asking again reads the saved finding instead of the model.
    const asked = sarvam.calls.length;
    expect((await call<{ reasons: string[] }>(care.screenSvaraEmergency, { sessionId, lines: danger })).reasons).toEqual(r.reasons);
    expect(sarvam.calls).toHaveLength(asked);
    expect(table('health_cards')).toHaveLength(0);
  });
  it('sends the Health Card to the nurse without the family’s approval, even when the summary cannot be written', async () => {
    sarvam.replies.push({ status: 500, json: {} });
    const sent = await call<{ cardId: string; reasons: string[] }>(care.sendSvaraEmergency, { sessionId });
    expect(table('health_cards')).toHaveLength(1);
    const card = table('health_cards')[0]!;
    expect(card).toMatchObject({ id: sent.cardId, priority: 'Priority Review', triage_status: 'pending', observation: 'Clinician attention requested' });
    expect(card['scoring_result']).toMatchObject({ emergency: true, source: 'triage_rules' });
    expect(String(card['summary_text'])).toContain('she had a fit this morning');
    const session = table('checkin_sessions')[0]!;
    expect(session['status']).toBe('submitted');
    // Nobody approved this card, and the record says so.
    expect(session['summary']).toMatchObject({ caregiverConfirmed: false, autoSent: 'emergency' });
    // A second tap never creates a second card.
    expect((await call<{ cardId: string }>(care.sendSvaraEmergency, { sessionId })).cardId).toBe(sent.cardId);
    expect(table('health_cards')).toHaveLength(1);
  });
  it('reaches the nurse first, not the doctor, and rings the nurse’s bell', async () => {
    as('nurse');
    const data = await call<{ babies: never[]; appointments: never[]; cards: { id: string; baby_id: string; created_at: string; scheduled_for: string | null; awaiting: boolean; scoring_result: unknown }[] }>(care.getCareData);
    expect(data.cards).toEqual([expect.objectContaining({ awaiting: true, priority: 'Priority Review' })]);
    const bell = staffReminders({ babies: data.babies, cards: data.cards, appointments: data.appointments, role: 'nurse', now: Date.now() });
    expect(bell.find((r) => r.id.startsWith('urgent-'))).toMatchObject({ section: 'updates', tone: 'missed', title: 'Urgent check-in · Ananya Iyer' });
    as('doctor');
    expect((await call<{ cards: { awaiting: boolean }[] }>(care.getCareData)).cards.every((c) => !c.awaiting)).toBe(true);
  });
});

describe('a finished check-in that comes out Priority', () => {
  it('goes to the nurse at once instead of waiting for approval', async () => {
    vi.stubEnv('SARVAM_API_KEY', 'test-key'); await openHospital(plan); as('family');
    const { sessionId } = await call<{ sessionId: string }>(care.prepareSvaraSession, { channel: 'website_voice' });
    const lines = [...calm, { role: 'bot', content: 'Did you measure her temperature?' }, { role: 'user', content: 'Yes, 38.6 degrees.' }];
    await call(care.saveSvaraTranscript, { sessionId, lines });
    modelSays({ topics: [{ title: 'Temperature', finding: 'Measured 38.6 °C', status: 'Concern', quote: '38.6 degrees' }], summary: 'A temperature of 38.6 °C was reported.', ...facts({}, { temperatureC: 38.6 }) });
    const r = await call<{ emergency: boolean; reasons: string[] }>(care.summarizeSvaraSession, { sessionId });
    expect(r).toMatchObject({ emergency: true, reasons: ['Temperature above 37.5 °C'] });
    expect(table('health_cards')).toEqual([expect.objectContaining({ priority: 'Priority Review', triage_status: 'pending' })]);
    expect(await call(care.getSvaraCallStatus, { sessionId })).toMatchObject({ status: 'submitted', emergency: ['Temperature above 37.5 °C'] });
  });
});

describe('phone check-in', () => {
  let sessionId = '';
  beforeAll(async () => { vi.stubEnv('SARVAM_API_KEY', 'test-key'); vi.stubEnv('SVARA_TOOL_KEY', ''); await openHospital(plan); as('family'); sessionId = (await call<{ sessionId: string }>(care.prepareSvaraSession, { channel: 'phone' })).sessionId; });

  it('saves an ordinary answer and lets the call continue', async () => {
    modelSays(facts({}, { feeds24h: 9 }));
    const r = await (await post(Observations, { check_in_id: sessionId, question_id: 'topic_feeding', answer: 'Nine feeds, feeding well', topic: 'Feeding' })).json();
    expect(r).toMatchObject({ saved: true }); expect(r.emergency).toBeUndefined();
    expect(table('health_cards')).toHaveLength(0);
  });
  it('tells Svara to say the urgent message and end the call, and alerts the nurse straight away', async () => {
    // "Stopped breathing" is one of the plainly spoken signs, so the fixed words decide without the model.
    const r = await (await post(Observations, { check_in_id: sessionId, question_id: 'danger-detail', answer: 'She stopped breathing for a few seconds twice today', topic: 'Safety check' })).json();
    expect(r).toMatchObject({ saved: true, emergency: true, end_call: true });
    expect(r.urgency_note).toContain('URGENT'); expect(r.say_to_caregiver).toMatch(/^Please do not worry, I am here to help you\..*I am finding the nearest hospital for you/); expect(r.urgency_note).toContain('1 0 8'); expect(r.urgency_note).not.toContain('Ananya');
    expect(table('health_cards')).toEqual([expect.objectContaining({ priority: 'Priority Review', triage_status: 'pending', scoring_result: expect.objectContaining({ emergency: true }) })]);
    expect(String(table('health_cards')[0]!['summary_text'])).toContain('stopped breathing');
    // The family's screen switches to the emergency card while the call is still connected.
    expect(await call(care.getSvaraCallStatus, { sessionId })).toMatchObject({ status: 'submitted', emergency: ['Episodes of stopped breathing'] });
  });
  it('sends a Priority card found only when the call has ended', async () => {
    await openHospital(plan); as('family');
    const id = (await call<{ sessionId: string }>(care.prepareSvaraSession, { channel: 'phone' })).sessionId;
    table('checkin_sessions')[0]!['attempt_id'] = 'attempt-9';
    modelSays({ topics: [{ title: 'Feeding', finding: 'Has stopped feeding completely', status: 'Concern', quote: 'not feeding at all' }], summary: 'The baby has stopped feeding.', ...facts({ stoppedFeeding: 'yes' }) });
    const res = await post(Webhook, { attempt_id: 'attempt-9', status: 'completed', interaction_transcript: [{ role: 'agent', text: 'How is feeding?' }, { role: 'user', text: 'She is not feeding at all since last night' }, { role: 'agent', text: 'Anything else?' }, { role: 'user', text: 'No' }] }, `http://localhost/api?token=${await webhookToken(id, 'test-key')}`);
    expect(await res.json()).toMatchObject({ submitted: true, emergency: true });
    expect(table('health_cards')).toEqual([expect.objectContaining({ priority: 'Priority Review', triage_status: 'pending' })]);
    expect(table('checkin_sessions')[0]).toMatchObject({ status: 'submitted' });
  });
  it('checks a worry the caregiver raises on their own, however short, and ends the call when it is a danger sign', async () => {
    await openHospital(plan); as('family');
    const id = (await call<{ sessionId: string }>(care.prepareSvaraSession, { channel: 'phone' })).sessionId;
    modelSays(facts({}));
    const calm = await (await post(Observations, { check_in_id: id, question_id: 'urgent_concern', answer: 'He sneezes' })).json();
    expect(calm.emergency).toBeUndefined(); expect(calm.urgency_note).toContain('urgent_concern'); expect(calm.urgency_note).not.toMatch(/call emergency services|call your doctor/i);
    modelSays(facts({ convulsions: 'yes' }));
    const r = await (await post(Observations, { check_in_id: id, question_id: 'urgent_concern', answer: 'Body jerking' })).json();
    expect(r).toMatchObject({ emergency: true, end_call: true });
    expect(r.urgency_note).toContain('nearest hospital'); expect(r.urgency_note).toContain('informed your care team');
    // Both things the caregiver said reach the nurse, on a Priority card nobody had to approve.
    expect(table('caregiver_responses').map((a) => a['original_text'])).toEqual(['He sneezes Body jerking']);
    expect(table('health_cards')).toEqual([expect.objectContaining({ priority: 'Priority Review', triage_status: 'pending', scoring_result: expect.objectContaining({ emergency: true }) })]);
    expect(String(table('health_cards')[0]!['summary_text'])).toContain('Body jerking');
  });
  it('never loses an emergency because the caregiver hung up after one sentence', async () => {
    await openHospital(plan); as('family');
    const id = (await call<{ sessionId: string }>(care.prepareSvaraSession, { channel: 'phone' })).sessionId;
    table('checkin_sessions')[0]!['attempt_id'] = 'attempt-short';
    // The fixed rules are checked first; no written summary can be made afterwards, so the caregiver's own words are sent.
    modelSays(facts({ blueLips: 'yes' }));
    const res = await post(Webhook, { attempt_id: 'attempt-short', status: 'completed', interaction_transcript: [{ role: 'agent', text: 'Is now a good time?' }, { role: 'user', text: 'Her lips have turned blue, please help' }] }, `http://localhost/api?token=${await webhookToken(id, 'test-key')}`);
    expect(await res.json()).toMatchObject({ submitted: true, emergency: true });
    expect(table('health_cards')).toEqual([expect.objectContaining({ priority: 'Priority Review', triage_status: 'pending' })]);
    expect(String(table('health_cards')[0]!['summary_text'])).toContain('lips have turned blue');
    as('family'); expect(await call(care.getSvaraCallStatus, { sessionId: id })).toMatchObject({ status: 'submitted', emergency: ['Blue lips or tongue'] });
  });
  it('still makes no card for a short call with nothing urgent in it', async () => {
    await openHospital(plan); as('family');
    const id = (await call<{ sessionId: string }>(care.prepareSvaraSession, { channel: 'phone' })).sessionId;
    table('checkin_sessions')[0]!['attempt_id'] = 'attempt-calm';
    modelSays(facts({}));
    const res = await post(Webhook, { attempt_id: 'attempt-calm', status: 'completed', interaction_transcript: [{ role: 'agent', text: 'Is now a good time?' }, { role: 'user', text: 'Not now, call later' }] }, `http://localhost/api?token=${await webhookToken(id, 'test-key')}`);
    expect(await res.json()).toMatchObject({ draft: false });
    expect(table('health_cards')).toHaveLength(0);
  });
  it('tells the voice agent to pass every worry to the safety check instead of advising by itself', () => {
    // Full brief, size-limited brief, and the shortest brief used when a baby has many noted conditions.
    const many = { dob: plan.dob, babyName: 'Ananya Iyer', language: 'Telugu', neonatalConditions: [...NEONATAL_CONDITIONS] };
    for (const brief of [svaraBrief({ dob: plan.dob, babyName: 'Ananya Iyer' }), svaraBrief({ dob: plan.dob, babyName: 'Ananya Iyer', language: 'Telugu' }, Date.now(), [], {}, 3800), svaraBrief(many, Date.now(), [], {}, 2600)]) {
      expect(brief).toContain('question_id "urgent_concern"'); expect(brief).toContain('marked URGENT'); expect(brief).not.toMatch(/seek medical help/i);
    }
  });
});

describe('finding a hospital', () => {
  beforeAll(async () => { await openHospital(plan); });
  it('returns the nearest hospitals to the family only', async () => {
    as('family'); sarvam.replies.push({ json: osm });
    const r = await call<{ hospitals: { name: string }[] }>(care.findNearestHospital, hyderabad);
    expect(r.hospitals.map((h) => h.name)).toEqual(['Rainbow Children’s Hospital', 'Far General Hospital']);
    const sent = sarvam.calls.at(-1)!;
    expect(sent.url).toContain('overpass');
    as('nurse'); expect(await refusal(call(care.findNearestHospital, hyderabad))).toBe(403);
  });
  it('answers with nothing, never an error, when no hospital search is reachable', async () => {
    as('family'); for (let i = 0; i < 6; i++) sarvam.replies.push({ status: 502, json: {} });
    expect(await call(care.findNearestHospital, hyderabad)).toEqual({ hospitals: [] });
    await expect(call(care.findNearestHospital, { lat: 200, lng: 0 })).rejects.toThrow();
  });
});

describe('a caregiver who says the baby cannot breathe', () => {
  it('gets the urgent message on the first sentence of a phone call, and the nurse gets the card at once', async () => {
    await openHospital(plan); as('family');
    const id = (await call<{ sessionId: string }>(care.prepareSvaraSession, { channel: 'phone' })).sessionId;
    const before = sarvam.calls.length;
    const r = await (await post(Observations, { check_in_id: id, question_id: 'urgent_concern', answer: 'My baby is not able to breathe. I need urgent help.' })).json() as Record<string, unknown>;
    expect(r).toMatchObject({ saved: true, emergency: true, end_call: true });
    expect(String(r['urgency_note'])).toContain('nearest hospital');
    // Decided by the fixed words alone: no model was asked, so nothing can read the sentence differently.
    expect(sarvam.calls).toHaveLength(before);
    expect(table('health_cards')).toEqual([expect.objectContaining({ priority: 'Priority Review', triage_status: 'pending' })]);
    as('family'); expect(await call(care.getSvaraCallStatus, { sessionId: id })).toMatchObject({ status: 'submitted', emergency: expect.arrayContaining(['Not able to breathe or struggling to breathe']) });
  });
});
