/**
 * End-to-end walk through the main user flow, run against the app's real server logic:
 *   nurse creates a Care Plan -> family signs in -> Svara check-in -> Health Card with a rule-based category
 *   -> nurse triage -> doctor review -> family sees the outcome -> monthly report -> admin audit trail.
 * See helpers/care-harness for the four outside edges that are replaced by in-memory stand-ins.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
vi.mock('@tanstack/react-start', async () => (await import('./helpers/care-harness')).startMock);
vi.mock('@tanstack/react-start/server', async () => (await import('./helpers/care-harness')).serverMock);
vi.mock('@/integrations/supabase/client.server', async () => ({ supabaseAdmin: (await import('./helpers/care-harness')).db }));
import { IDS, as, installSarvam, modelSays, reset, response, sarvam, seedHospital, table } from './helpers/care-harness';
import * as care from '@/lib/care.functions';
import { emptyPlan } from '@/lib/care-domain';
import { parseCard } from '@/lib/care-card';
import { documentSpeech } from '@/lib/read-aloud';
import { DEMO_PASSWORD, readSecurity } from '@/lib/security';
import { indiaDate } from '@/lib/growth-data';

const call = <T,>(fn: unknown, data?: unknown) => (fn as (o?: { data?: unknown }) => Promise<T>)(data === undefined ? undefined : { data });
const refusal = async (p: Promise<unknown>) => { try { await p; } catch (e) { return readSecurity(e)?.status ?? 0; } return 200; };
// Day 3 of life: born the day before yesterday, India time.
const dob = indiaDate(Date.now() - 2 * 86400000);
const plan = { ...emptyPlan, babyName: 'Ananya Iyer', dob, sex: 'Female' as const, birthWeight: 3.1, caregiverName: 'Lakshmi Iyer', mobile: '9876543210', language: 'English', categories: ['Feeding', 'Temperature', 'Urination'], neonatalConditions: ['Jaundice'] };
const conversation = [
  { role: 'bot', content: 'Namaste. How many times has Ananya fed in the last 24 hours?' },
  { role: 'user', content: 'Only about five times, she is feeding less than yesterday.' },
  { role: 'bot', content: 'Did you measure her temperature today?' },
  { role: 'user', content: 'Yes, it was 38.4 degrees and she feels hot.' },
  { role: 'bot', content: 'How many wet diapers in the last 24 hours?' },
  { role: 'user', content: 'Six wet diapers.' },
];
const modelDraft = {
  // The model tries to call this Routine; the fixed rules must overrule it.
  priority: 'Routine',
  topics: [
    { title: 'Feeding', finding: 'About 5 feeds in 24 hours, fewer than yesterday', status: 'Concern', quote: 'Only about five times' },
    { title: 'Temperature', finding: 'Measured 38.4 °C, feels hot', status: 'Concern', quote: 'it was 38.4 degrees' },
    { title: 'Urination', finding: '6 wet diapers in 24 hours', status: 'Normal', quote: 'Six wet diapers' },
  ],
  summary: 'The caregiver reported fewer feeds and a measured temperature of 38.4 °C. Wet diapers were as expected.',
  facts: { temperatureC: 38.4, feeds24h: 5, wetDiapers24h: 6, weightKg: null, weightDate: null, signs: { feelsHot: 'yes' }, vaccination: { birth: 'unknown', sixWeek: 'unknown' } },
};
const state = { babyId: '', email: '', sessionId: '', cardId: '', draft: '' };

describe('main user flow: a home check-in travels from the family to the doctor', () => {
  beforeAll(async () => { reset(); installSarvam(); vi.stubEnv('SARVAM_API_KEY', 'test-key'); await seedHospital(DEMO_PASSWORD); });

  it('1. refuses anyone who is not signed in, and a wrong password', async () => {
    as('stranger');
    expect(await refusal(call(care.getCareData))).toBe(401);
    expect(await refusal(call(care.signIn, { email: 'kavita@nayuva.health', password: 'wrong-password' }))).toBe(401);
    expect(await call(care.getSession)).toEqual({ signedIn: false });
  });

  it('2. the nurse signs in and creates the Care Plan, which gives the family its own login', async () => {
    as('nurse');
    expect(await call(care.signIn, { email: 'KAVITA@nayuva.health ', password: DEMO_PASSWORD })).toEqual({ kind: 'nurse' });
    state.babyId = await call<string>(care.savePlan, { plan, assignedDoctorId: IDS.doctor });
    const account = table('login_accounts').find((a) => a['caregiver_profile_id'] === state.babyId);
    state.email = account?.['email'];
    expect(state.email).toBe('lakshmi@nayuva.health');
    // Only the salted hash is stored, never the password.
    expect(account?.['password_hash']).toMatch(/^pbkdf2-sha256\$100000\$/);
    expect(JSON.stringify(table('login_accounts'))).not.toContain(DEMO_PASSWORD);
  });

  it('3. the family signs in and starts today’s Svara check-in with the day’s questions', async () => {
    as('family');
    expect(await call(care.signIn, { email: state.email, password: DEMO_PASSWORD })).toEqual({ kind: 'parent' });
    const s = await call<{ sessionId: string; babyName: string; context: Record<string, string> }>(care.prepareSvaraSession, { channel: 'website_voice', language: 'en-IN' });
    state.sessionId = s.sessionId;
    expect(s.babyName).toBe('Ananya Iyer');
    expect(s.context['day_of_life']).toBe('3');
    expect(s.context['session_type']).toContain('first check-in');
    expect(s.context['questions_to_ask']).toMatch(/feed/i);
    expect(s.context['questions_to_ask']).toContain('[Safety check] A quick safety check.');
    expect(table('checkin_sessions')).toHaveLength(1);
  });

  it('4. a conversation that ends too early never becomes a Health Card', async () => {
    await call(care.saveSvaraTranscript, { sessionId: state.sessionId, lines: conversation.slice(0, 2) });
    await expect(call(care.summarizeSvaraSession, { sessionId: state.sessionId })).rejects.toThrow(/ended before it was complete/);
    expect(sarvam.calls).toHaveLength(0);
  });

  it('5. the category comes from the fixed rules, not the model, and a Priority check-in goes to the nurse at once', async () => {
    await call(care.saveSvaraTranscript, { sessionId: state.sessionId, lines: conversation });
    modelSays(modelDraft);
    const draft = await call<{ summary: string; emergency: boolean; card: { priority: string; rules?: string[] } }>(care.summarizeSvaraSession, { sessionId: state.sessionId });
    state.draft = draft.summary;
    expect(draft.card.priority).toBe('Priority Review');
    expect(draft.card.rules).toEqual(expect.arrayContaining(['Temperature above 37.5 °C', 'Fewer than 8 feeds in 24 hours']));
    // Only the transcript and care topics were sent to the model: no login, phone number or session token.
    const sent = JSON.stringify(sarvam.calls[0]?.body);
    expect(sent).toContain('38.4 degrees');
    expect(sent).not.toContain('9876543210');
    expect(sent).not.toContain(state.email);
    // A Priority finding does not wait for the family's approval.
    expect(draft.emergency).toBe(true);
    expect(table('health_cards')).toHaveLength(1);
  });

  it('6. the Health Card reaches the care team once, marked as sent automatically', async () => {
    state.cardId = table('health_cards')[0]!['id'];
    // Tapping Send afterwards must not create a second card.
    expect((await call<{ cardId: string }>(care.confirmSvaraSession, { sessionId: state.sessionId, summary: state.draft })).cardId).toBe(state.cardId);
    expect(table('health_cards')).toHaveLength(1);
    const card = table('health_cards')[0]!;
    expect(card['priority']).toBe('Priority Review');
    expect(card['observation']).toBe('Clinician attention requested');
    expect(card['triage_status']).toBe('pending');
    expect(card['scoring_result']).toMatchObject({ emergency: true });
    expect(table('checkin_sessions')[0]?.['status']).toBe('submitted');
  });

  it('7. the family cannot triage, and cannot open another baby', async () => {
    expect(await refusal(call(care.triageCard, { id: state.cardId, decision: 'safe' }))).toBe(403);
    expect(response.status).toBe(403);
    expect(await refusal(call(care.getGrowth, { babyId: crypto.randomUUID() }))).not.toBe(200);
    expect(table('health_cards')[0]?.['triage_status']).toBe('pending');
  });

  it('8. the nurse sees the check-in waiting and escalates it to the baby’s own doctor', async () => {
    as('nurse');
    const data = await call<{ cards: { id: string; awaiting: boolean; priority: string }[] }>(care.getCareData);
    expect(data.cards).toEqual([expect.objectContaining({ id: state.cardId, awaiting: true, priority: 'Priority Review' })]);
    // A doctor-only action is closed to the nurse.
    expect(await refusal(call(care.reviewCard, { id: state.cardId, note: 'x' }))).toBe(403);
    expect(await call(care.triageCard, { id: state.cardId, decision: 'escalate', note: 'Fever and reduced feeding' })).toEqual({ ok: true, escalatedTo: 'Dr. Ananya Rao' });
    await expect(call(care.triageCard, { id: state.cardId, decision: 'safe' })).rejects.toThrow(/already been triaged/);
    expect((await call<{ cards: { awaiting: boolean }[] }>(care.getCareData)).cards[0]?.awaiting).toBe(false);
  });

  it('9. a doctor who is not assigned to the baby sees nothing and cannot review it', async () => {
    as('other-doctor');
    await call(care.signIn, { email: 'dr.rajesh@nayuva.health', password: DEMO_PASSWORD });
    const data = await call<{ babies: unknown[]; cards: unknown[] }>(care.getCareData);
    expect(data.babies).toEqual([]);
    expect(data.cards).toEqual([]);
    expect(await refusal(call(care.reviewCard, { id: state.cardId, note: 'Looks fine' }))).toBe(403);
    expect(table('health_cards')[0]?.['reviewed']).toBe(false);
  });

  it('10. the assigned doctor reviews the escalated check-in', async () => {
    as('doctor');
    expect(await call(care.signIn, { email: 'dr.ananya@nayuva.health', password: DEMO_PASSWORD })).toEqual({ kind: 'doctor' });
    const data = await call<{ cards: { id: string; awaiting: boolean }[] }>(care.getCareData);
    expect(data.cards).toEqual([expect.objectContaining({ id: state.cardId, awaiting: true })]);
    await call(care.reviewCard, { id: state.cardId, note: 'Bring the baby in today for a temperature check.' });
    const card = table('health_cards')[0]!;
    expect(card['reviewed']).toBe(true);
    expect(card['reviewed_by']).toBe(IDS.doctor);
  });

  it('11. the family sees the reviewed card without the clinician’s private note, and the document reads the category first', async () => {
    as('family');
    const data = await call<{ cards: { id: string; reviewed: boolean; review_note: string; summary_text: string }[]; events: { summary: string }[] }>(care.getCareData);
    const mine = data.cards[0]!;
    expect(mine.reviewed).toBe(true);
    expect(mine.review_note).toBe('');
    const card = parseCard(mine.summary_text)!;
    const spoken = documentSpeech({ babyName: 'Ananya Iyer', caregiverName: 'Lakshmi Iyer', reason: 'Svara check-in', when: 'Today', clinician: 'Dr. Ananya Rao', kind: 'svara' }, card, true);
    expect(spoken[1]).toContain('Review category: Priority Review');
    expect(spoken[2]).toBe('Concerns raised: Feeding, Temperature.');
  });

  it('12. the nurse’s monthly report counts the check-in and its escalation, with no names in it', async () => {
    as('nurse');
    const report = await call<{ months: { newborns: number; risk: Record<string, number>; escalations: { total: number; resolved: number; pending: number } }[] }>(care.getOutcomeReports);
    expect(report.months[0]?.escalations).toMatchObject({ total: 1, resolved: 1, pending: 0 });
    expect(JSON.stringify(report.months)).not.toMatch(/Ananya|Lakshmi/);
    as('doctor');
    expect(await refusal(call(care.getOutcomeReports))).toBe(403);
  });

  it('13. the admin is shut out of patient records but sees every step in the audit trail, without patient names', async () => {
    as('admin');
    expect(await call(care.signIn, { email: 'admin@nayuva.health', password: DEMO_PASSWORD })).toEqual({ kind: 'admin' });
    expect(await refusal(call(care.getCareData))).toBe(403);
    expect(await refusal(call(care.requireArea, { area: 'nurse' }))).toBe(403);
    const admin = await call<{ audit: { action: string; detail: string }[]; security: { action: string }[] }>(care.getAdminData);
    const actions = admin.audit.map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(['Signed in', 'Created a Care Plan', 'Escalated a check-in', 'Reviewed an escalation', 'Access denied']));
    expect(admin.security.map((a) => a.action)).toEqual(expect.arrayContaining(['Failed sign-in', 'Access denied']));
    expect(JSON.stringify(admin)).not.toMatch(/Ananya Iyer|Lakshmi/);
  });

  it('14. signing out ends the session on the server, so a copied cookie stops working', async () => {
    as('family');
    await call(care.signOut);
    expect(await refusal(call(care.getCareData))).toBe(401);
  });
});
