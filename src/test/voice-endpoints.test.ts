/** The phone channel and the endpoints the voice agent calls, run against the real server logic (see helpers/care-harness). */
import { beforeAll, describe, expect, it, vi } from 'vitest';
vi.mock('@tanstack/react-start', async () => (await import('./helpers/care-harness')).startMock);
vi.mock('@tanstack/react-start/server', async () => (await import('./helpers/care-harness')).serverMock);
vi.mock('@tanstack/react-router', () => ({ createFileRoute: () => (config: unknown) => config }));
vi.mock('@/integrations/supabase/client.server', async () => ({ supabaseAdmin: (await import('./helpers/care-harness')).db }));
import { as, call, openHospital, refusal, sarvam, serverMock, table } from './helpers/care-harness';
import * as care from '@/lib/care.functions';
import { emptyPlan } from '@/lib/care-domain';
import { indiaDate } from '@/lib/growth-data';
import { CHECKIN_QUESTION_LIMIT } from '@/lib/day-protocol';
import { safeEqual, webhookToken } from '@/lib/svara-webhook-auth';
import { Route as Questions } from '@/routes/api/public/sarvam-questions';
import { Route as Observations } from '@/routes/api/public/sarvam-observations';
import { Route as Proxy } from '@/routes/api/sarvam.$';

type Handler = (args: { request: Request }) => Promise<Response>;
const handler = (route: unknown, method: 'GET' | 'POST') => (route as { server: { handlers: Record<string, Handler> } }).server.handlers[method]!;
const post = (route: unknown, body: unknown, headers: Record<string, string> = {}) => handler(route, 'POST')({ request: new Request('http://localhost/api', { method: 'POST', body: JSON.stringify(body), headers }) });
const plan = { ...emptyPlan, babyName: 'Ananya Iyer', dob: indiaDate(Date.now() - 4 * 86400000), sex: 'Female' as const, birthWeight: 3.1, caregiverName: 'Lakshmi Iyer', mobile: '9876543210', language: 'Telugu', categories: ['Feeding'], neonatalConditions: ['Neonatal Jaundice'] };
let babyId = '', sessionId = '';
beforeAll(async () => {
  vi.stubEnv('SARVAM_API_KEY', 'test-key'); ({ babyId } = await openHospital(plan));
  as('family'); sessionId = (await call<{ sessionId: string }>(care.prepareSvaraSession, { channel: 'phone', language: 'te-IN' })).sessionId;
});

describe('phone check-in', () => {
  it('accepts only an Indian mobile number given with consent', async () => {
    await expect(call(care.saveSvaraPhone, { sessionId, phone: '9876543210', consent: true })).rejects.toThrow();
    await expect(call(care.saveSvaraPhone, { sessionId, phone: '+919876543210', consent: false })).rejects.toThrow();
  });
  it('places the call with only the registered variables, in the chosen language, and a signed callback address', async () => {
    sarvam.replies.push({ attempt_id: 'attempt-1' });
    expect(await call(care.saveSvaraPhone, { sessionId, phone: '+919876543210', consent: true })).toMatchObject({ status: 'call_placed' });
    const sent = sarvam.calls.at(-1)!;
    expect(sent.url).toContain('apps.sarvam.ai/api/outbounds');
    expect(Object.keys(sent.body.app_config.agent_variables).sort()).toEqual(['baby_name', 'caregiver_name', 'check_in_id', 'check_in_status', 'gender', 'session_type']);
    expect(sent.body.app_config.app_overrides.initial_language_name).toBe('Telugu');
    expect(sent.body.webhook_config.url).toContain(`token=${await webhookToken(sessionId, 'test-key')}`);
    expect(table('checkin_sessions')[0]).toMatchObject({ call_status: 'call_placed', attempt_id: 'attempt-1', channel: 'phone' });
    // A double tap straight afterwards does not place a second call.
    const calls = sarvam.calls.length;
    expect(await call(care.saveSvaraPhone, { sessionId, phone: '+919876543210', consent: true })).toMatchObject({ message: 'A call is already on its way. Please wait for it.' });
    expect(sarvam.calls).toHaveLength(calls);
    expect(await call(care.getSvaraCallStatus, { sessionId })).toMatchObject({ callStatus: 'call_placed', draft: null, transcript: [] });
  });
  it('still places the call when the provider rejects the language settings, and explains a failed call plainly', async () => {
    table('checkin_sessions')[0]!['started_at'] = new Date(Date.now() - 60000).toISOString();
    sarvam.replies.push({ status: 422, json: {} }, { attempt_id: 'attempt-2' });
    expect(await call(care.saveSvaraPhone, { sessionId, phone: '+919876543210', consent: true })).toMatchObject({ status: 'call_placed' });
    expect(sarvam.calls.at(-1)?.body.app_config.app_overrides).toBeUndefined();
    table('checkin_sessions')[0]!['started_at'] = new Date(Date.now() - 60000).toISOString();
    sarvam.replies.push({ status: 402, json: {} });
    await expect(call(care.saveSvaraPhone, { sessionId, phone: '+919876543210', consent: true })).rejects.toThrow('calling balance is insufficient');
    expect(table('checkin_sessions')[0]).toMatchObject({ call_status: 'failed', failure_code: 'telephony_balance' });
  });
  it('is closed to the care team and to a missing check-in', async () => {
    as('nurse'); expect(await refusal(call(care.saveSvaraPhone, { sessionId, phone: '+919876543210', consent: true }))).toBe(403);
    as('family'); await expect(call(care.saveSvaraTranscript, { sessionId: crypto.randomUUID(), lines: [] })).rejects.toThrow();
  });
  it('signs each check-in’s callback differently and compares tokens safely', async () => {
    const a = await webhookToken(sessionId, 'test-key');
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await webhookToken(crypto.randomUUID(), 'test-key')).not.toBe(a);
    expect(await webhookToken(sessionId, 'another-key')).not.toBe(a);
    expect([safeEqual(a, a), safeEqual(a, a.slice(1)), safeEqual(a, `0${a.slice(1)}`.replace(/^0/, a[0] === '0' ? '1' : '0'))]).toEqual([true, false, false]);
  });
});

describe('voice agent tools', () => {
  it('gives the agent today’s short question list for a live check-in only', async () => {
    expect((await post(Questions, {})).status).toBe(400);
    expect((await post(Questions, { check_in_id: crypto.randomUUID() })).status).toBe(404);
    const res = await post(Questions, { payload: JSON.stringify({ check_in_id: sessionId }) });
    const body = await res.json() as { day_of_life: number; language: string; questions: { topic: string; mandatory?: boolean; ask_last?: boolean; ask_only_if?: string }[]; caregiver_name: string };
    expect(body.day_of_life).toBe(5);
    expect(body.language).toBe('Telugu');
    expect(body.questions.filter((q) => !q.ask_only_if).length).toBeLessThanOrEqual(CHECKIN_QUESTION_LIMIT);
    expect(body.questions.at(-1)).toMatchObject({ topic: 'Caregiver concerns', mandatory: true, ask_last: true });
    expect(body.questions.some((q) => q.topic === 'Safety check')).toBe(true);
    expect(body.questions.find((q) => q.topic === 'Vaccination')?.mandatory).toBe(true);
    // The agent asking for questions proves the caregiver picked up.
    table('checkin_sessions')[0]!['call_status'] = 'call_placed';
    await post(Questions, { check_in_id: sessionId });
    expect(table('checkin_sessions')[0]!['call_status']).toBe('in_progress');
  });
  it('stores each answer once per question and refuses a finished check-in', async () => {
    expect((await post(Observations, { check_in_id: sessionId })).status).toBe(400);
    const answer = (text: string) => post(Observations, { payload: { check_in_id: sessionId, question_id: 'topic_Feeding', answer: text } });
    expect(await (await answer('Six feeds')).json()).toMatchObject({ saved: true });
    await answer('Actually eight feeds');
    expect(table('caregiver_responses')).toEqual([expect.objectContaining({ baby_id: babyId, topic: 'Feeding', original_text: 'Actually eight feeds' })]);
    await post(Observations, { check_in_id: sessionId, question_id: 'q_final_concerns', answer: 'No worries' });
    expect(table('caregiver_responses').at(-1)?.['topic']).toBe('concerns');
    table('checkin_sessions')[0]!['status'] = 'submitted';
    expect((await answer('Late answer')).status).toBe(404);
    expect((await post(Questions, { check_in_id: sessionId })).status).toBe(404);
    table('checkin_sessions')[0]!['status'] = 'in_progress';
  });
  it('requires the shared tool key when one is configured, and slows a flood of requests', async () => {
    vi.stubEnv('SVARA_TOOL_KEY', 'tool-secret');
    expect((await post(Questions, { check_in_id: sessionId })).status).toBe(401);
    expect((await post(Observations, { check_in_id: sessionId, question_id: 'x', answer: 'y' })).status).toBe(401);
    expect((await post(Questions, { check_in_id: sessionId }, { 'x-api-key': 'tool-secret' })).status).toBe(200);
    vi.stubEnv('SVARA_TOOL_KEY', '');
    const other = crypto.randomUUID(); let last = 0, wait = '';
    for (let i = 0; i < 125; i++) { const r = await post(Observations, { check_in_id: other, question_id: 'x', answer: 'y' }); last = r.status; wait = r.headers.get('Retry-After') ?? ''; }
    expect([last, wait]).toEqual([429, '30']);
  });
});

describe('web voice session proxy', () => {
  const open = (cookie: string | null, id = sessionId) => handler(Proxy, 'GET')({ request: new Request(`http://localhost/api/sarvam/${id}?interaction_type=call&user_identifier=someone-else`, cookie ? { headers: { cookie: `nayuva_demo=${cookie}` } } : {}) });
  const cookieOf = (person: string) => { as(person); return serverMock.getCookie('nayuva_demo') ?? ''; };
  it('opens a voice session only for the baby’s own family and forces their identity', async () => {
    expect((await open(null)).status).toBe(401);
    expect((await open('not-a-session')).status).toBe(401);
    expect((await open(cookieOf('nurse'))).status).toBe(403);
    const family = cookieOf('family');
    expect((await open(family, 'not-a-check-in')).status).toBe(403);
    expect((await open(family, crypto.randomUUID())).status).toBe(403);
    sarvam.replies.push({ url: 'wss://voice.example/signed' });
    const res = await open(family);
    expect(await res.json()).toEqual({ url: 'wss://voice.example/signed' });
    const upstream = new URL(sarvam.calls.at(-1)!.url);
    // Whatever the browser sent, the identity is the signed-in family's own profile.
    expect(upstream.searchParams.get('user_identifier')).toBe(babyId);
    expect(upstream.searchParams.get('interaction_type')).toBe('call');
  });
});
