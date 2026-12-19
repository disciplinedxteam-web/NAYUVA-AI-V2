/**
 * Performance: "a check-in takes under 2 minutes".
 * Two things decide that time and both are checked here:
 *   1. how much Svara has to say (questions per check-in and words spoken), for every day of the 42-day plan;
 *   2. how long the app itself takes to turn a finished conversation into a Health Card for the care team.
 * The AI provider's own response time and the caregiver's speaking pace are outside the app; the README says how
 * to time a real call.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
vi.mock('@tanstack/react-start', async () => (await import('./helpers/care-harness')).startMock);
vi.mock('@tanstack/react-start/server', async () => (await import('./helpers/care-harness')).serverMock);
vi.mock('@/integrations/supabase/client.server', async () => ({ supabaseAdmin: (await import('./helpers/care-harness')).db }));
import { as, call, modelSays, openHospital, table } from './helpers/care-harness';
import * as care from '@/lib/care.functions';
import { emptyPlan } from '@/lib/care-domain';
import { CHECKIN_QUESTION_LIMIT, todaysCheckin } from '@/lib/day-protocol';
import { indiaDate } from '@/lib/growth-data';

const TWO_MINUTES = 120;
/** A calm speaking pace for a phone call; faster speech only shortens the call. */
const WORDS_PER_MINUTE = 130;
const words = (s: string) => s.trim().split(/\s+/).length;
const now = Date.parse('2026-12-20T10:00:00+05:30');
const conditions = ['Neonatal Jaundice', 'Neonatal Sepsis', 'Respiratory Distress Syndrome', 'Umbilical Cord Infection (Omphalitis)'];
const plans = Array.from({ length: 42 }, (_, i) => ({ day: i + 1, dob: indiaDate(now - i * 86400000) }));

describe('check-in length', () => {
  it(`asks at most ${CHECKIN_QUESTION_LIMIT} questions on every one of the 42 days, with or without conditions`, () => {
    for (const { day, dob } of plans) for (const extra of [{}, { neonatalConditions: conditions }]) {
      // Birth vaccinations already confirmed, as they are for most families after the first check-in.
      const t = todaysCheckin({ dob, babyName: 'Ananya', ...extra }, now, [{ title: 'Feeding', finding: 'Fewer feeds than usual', status: 'Concern' }], { birth: true });
      expect(t.day).toBe(day);
      expect(t.questions.filter((q) => !q.onlyIfYes).length, `day ${day}`).toBeLessThanOrEqual(CHECKIN_QUESTION_LIMIT);
    }
  });
  it('leaves at least 30 seconds of the two minutes for the caregiver’s answers on every day', () => {
    let longest = 0;
    for (const { day, dob } of plans) for (const extra of [{}, { neonatalConditions: conditions }]) {
      const t = todaysCheckin({ dob, babyName: 'Ananya', ...extra }, now, [{ title: 'Feeding', finding: 'Fewer feeds than usual', status: 'Concern' }], { birth: true });
      const spoken = [t.opening, t.agenda, ...t.questions.filter((q) => !q.onlyIfYes).map((q) => q.text)].reduce((n, s) => n + words(s), 0);
      const seconds = (spoken / WORDS_PER_MINUTE) * 60;
      longest = Math.max(longest, seconds);
    }
    console.info(`[performance] longest script Svara speaks in one check-in: ${Math.round(longest)} s at ${WORDS_PER_MINUTE} words a minute`);
    expect(longest).toBeLessThanOrEqual(TWO_MINUTES - 30);
  });
});

describe('check-in processing time', () => {
  const plan = { ...emptyPlan, babyName: 'Ananya Iyer', dob: indiaDate(Date.now() - 2 * 86400000), sex: 'Female' as const, birthWeight: 3.1, caregiverName: 'Lakshmi Iyer', mobile: '9876543210', categories: ['Feeding', 'Temperature'] };
  beforeAll(async () => { vi.stubEnv('SARVAM_API_KEY', 'test-key'); await openHospital(plan); });
  it('turns a finished conversation into a triaged Health Card for the care team in well under a second of the app’s own time', async () => {
    as('family');
    const lines = [{ role: 'bot', content: 'How many feeds?' }, { role: 'user', content: 'Nine feeds' }, { role: 'bot', content: 'Temperature?' }, { role: 'user', content: '37.0 degrees' }, { role: 'bot', content: 'Anything else?' }, { role: 'user', content: 'No, all fine' }];
    const started = performance.now();
    const s = await call<{ sessionId: string }>(care.prepareSvaraSession, { channel: 'website_voice' });
    await call(care.saveSvaraTranscript, { sessionId: s.sessionId, lines });
    modelSays({ topics: [{ title: 'Feeding', finding: '9 feeds in 24 hours', status: 'Normal', quote: 'Nine feeds' }, { title: 'Temperature', finding: '37.0 °C', status: 'Normal', quote: '37.0 degrees' }], summary: 'Feeding and temperature are as expected.', facts: { temperatureC: 37, feeds24h: 9, wetDiapers24h: null, signs: {}, vaccination: {} } });
    const draft = await call<{ summary: string; card: { priority: string } }>(care.summarizeSvaraSession, { sessionId: s.sessionId });
    await call(care.confirmSvaraSession, { sessionId: s.sessionId, summary: draft.summary });
    as('nurse');
    const queue = await call<{ cards: { awaiting: boolean; priority: string }[] }>(care.getCareData);
    const ms = performance.now() - started;
    console.info(`[performance] conversation -> triaged Health Card in the nurse's queue: ${ms.toFixed(0)} ms of app time (AI provider time not included)`);
    expect(draft.card.priority).toBe('Routine');
    expect(queue.cards).toEqual([expect.objectContaining({ awaiting: true, priority: 'Routine' })]);
    expect(table('health_cards')).toHaveLength(1);
    expect(ms).toBeLessThan(1000);
  });
});
