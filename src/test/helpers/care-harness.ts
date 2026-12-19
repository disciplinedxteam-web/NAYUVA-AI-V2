/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Test harness for the real server logic. The handlers, input checks, role checks, triage rules and audit trail under
 * test are the app's own code; only four outside edges are replaced by in-memory stand-ins:
 *   1. the framework transport (createServerFn) -> validates the input, then calls the real handler
 *   2. the browser cookie jar and response status
 *   3. the database (tables as arrays, plus the two database functions the check-in uses)
 *   4. the Sarvam AI provider (global fetch), scripted per test
 */
type Row = Record<string, any>;
type Result = { data: any; error: { message: string; code?: string } | null };

const TABLE_DEFAULTS: Record<string, () => Row> = {
  health_cards: () => ({ triage_status: 'pending', reviewed: false, priority: 'Review Needed', review_note: '', session_id: null, scheduled_for: null, summary_text: null, triaged_at: null, triaged_by: null, escalated_to: null, reviewed_by: null }),
  care_appointments: () => ({ status: 'Scheduled', reschedule: null, ends_at: null, location: {} }),
  care_events: () => ({ caregiver_visible: true }),
  care_profiles: () => ({ plan_version: 1, assigned_doctor_id: null }),
  checkin_sessions: () => ({ transcript: [], summary: null, call_status: null, destination_phone: null, completed_at: null, failure_code: null, attempt_id: null }),
  clinical_staff: () => ({ active: true, phone: '' }),
  login_accounts: () => ({ demo: false, staff_id: null, caregiver_profile_id: null }),
  lekha_captures: () => ({ status: 'capturing', revision: 0, edited_notes: '', draft_card: null }),
};
const UNIQUE: Record<string, string[]> = { login_accounts: ['email'] };
const PRIMARY: Record<string, string[]> = { care_facility: ['workspace'], online_appointments: ['appointment_id'] };

export const tables: Record<string, Row[]> = {};
const rateLimits = new Map<string, { count: number; start: number; blockedUntil: number }>();
export const table = (name: string) => (tables[name] ??= []);
let tick = 0;
/** Every stored row gets a strictly later timestamp, so "newest first" is always well defined. */
const stamp = () => new Date(Date.now() + tick++).toISOString();

class Query implements PromiseLike<Result> {
  private filters: ((r: Row) => boolean)[] = [];
  private op: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
  private payload: any; private returning = false; private one: 'single' | 'maybe' | null = null;
  private orders: [string, boolean][] = []; private max: number | null = null; private window: [number, number] | null = null;
  private conflict: string[]; private ignore = false; private columns: string[] | null = null;
  constructor(private name: string) { this.conflict = PRIMARY[name] ?? ['id']; }
  /** Only the columns asked for are returned, as in the real database. */
  select(columns = '*') { if (this.op !== 'select') this.returning = true; this.columns = columns.trim() === '*' ? null : columns.split(',').map((c) => c.trim()); return this; }
  insert(rows: any) { this.op = 'insert'; this.payload = rows; return this; }
  update(patch: Row) { this.op = 'update'; this.payload = patch; return this; }
  upsert(rows: any, o: { onConflict?: string; ignoreDuplicates?: boolean } = {}) { this.op = 'upsert'; this.payload = rows; if (o.onConflict) this.conflict = o.onConflict.split(','); this.ignore = !!o.ignoreDuplicates; return this; }
  delete() { this.op = 'delete'; return this; }
  eq(c: string, v: any) { this.filters.push((r) => r[c] === v); return this; }
  neq(c: string, v: any) { this.filters.push((r) => r[c] !== v); return this; }
  gt(c: string, v: any) { this.filters.push((r) => r[c] > v); return this; }
  gte(c: string, v: any) { this.filters.push((r) => r[c] >= v); return this; }
  lt(c: string, v: any) { this.filters.push((r) => r[c] < v); return this; }
  in(c: string, v: any[]) { this.filters.push((r) => v.includes(r[c])); return this; }
  ilike(c: string, v: string) { this.filters.push((r) => String(r[c]).toLowerCase() === v.toLowerCase()); return this; }
  not(c: string, _op: string, v: any) { this.filters.push((r) => r[c] !== v && !(v === null && r[c] === undefined)); return this; }
  /** Only used as a "not already calling" lock, which the single-threaded stand-in always grants. */
  or() { return this; }
  order(c: string, o: { ascending?: boolean } = {}) { this.orders.push([c, o.ascending !== false]); return this; }
  limit(n: number) { this.max = n; return this; }
  range(a: number, b: number) { this.window = [a, b]; return this; }
  single() { this.one = 'single'; return this; }
  maybeSingle() { this.one = 'maybe'; return this; }
  then<A = Result, B = never>(ok?: ((v: Result) => A | PromiseLike<A>) | null, fail?: ((e: any) => B | PromiseLike<B>) | null): PromiseLike<A | B> { return Promise.resolve().then(() => this.run()).then(ok, fail); }

  private matching() { return table(this.name).filter((r) => this.filters.every((f) => f(r))); }
  private add(row: Row): Result['error'] {
    const full: Row = { id: crypto.randomUUID(), created_at: stamp(), updated_at: stamp(), ...(TABLE_DEFAULTS[this.name]?.() ?? {}), ...row };
    for (const col of UNIQUE[this.name] ?? []) if (table(this.name).some((r) => r[col] === full[col])) return { message: 'duplicate key', code: '23505' };
    table(this.name).push(full); this.touched.push(full); return null;
  }
  private touched: Row[] = [];
  private run(): Result {
    const list = Array.isArray(this.payload) ? this.payload : [this.payload];
    if (this.op === 'insert') { for (const r of list) { const e = this.add(r); if (e) return { data: null, error: e }; } }
    else if (this.op === 'upsert') {
      for (const r of list) {
        const found = table(this.name).find((x) => this.conflict.every((k) => x[k] === r[k]));
        if (!found) { const e = this.add(r); if (e) return { data: null, error: e }; }
        else if (!this.ignore) { Object.assign(found, r, { updated_at: stamp() }); this.touched.push(found); }
      }
    }
    else if (this.op === 'update') { for (const r of this.matching()) { Object.assign(r, this.payload); this.touched.push(r); } }
    else if (this.op === 'delete') { const gone = new Set(this.matching()); tables[this.name] = table(this.name).filter((r) => !gone.has(r)); return { data: null, error: null }; }
    let rows = this.op === 'select' ? this.matching() : this.returning ? this.touched : [];
    for (const [c, asc] of [...this.orders].reverse()) rows = [...rows].sort((a, b) => (a[c] < b[c] ? -1 : a[c] > b[c] ? 1 : 0) * (asc ? 1 : -1));
    if (this.window) rows = rows.slice(this.window[0], this.window[1] + 1);
    if (this.max !== null) rows = rows.slice(0, this.max);
    const copy = rows.map((r) => structuredClone(this.columns ? Object.fromEntries(this.columns.map((c) => [c, r[c] ?? null])) : r));
    if (this.one) return copy.length === 1 ? { data: copy[0], error: null } : this.one === 'maybe' && !copy.length ? { data: null, error: null } : { data: null, error: { message: 'no single row', code: 'PGRST116' } };
    return { data: this.op === 'select' || this.returning ? copy : null, error: null };
  }
}

/** The two database functions the check-in relies on, written to the same rules as their SQL. */
const functions: Record<string, (a: Row) => Result> = {
  hit_rate_limit: ({ p_key, p_limit, p_window, p_block, p_cost = 1 }) => {
    const now = Date.now(); const r = rateLimits.get(p_key) ?? { count: 0, start: now, blockedUntil: 0 };
    if (r.start < now - p_window * 1000) { r.count = p_cost; r.start = now; } else r.count += p_cost;
    rateLimits.set(p_key, r);
    if (r.blockedUntil > now) return { data: Math.max(1, Math.ceil((r.blockedUntil - now) / 1000)), error: null };
    if (r.count > p_limit) { r.blockedUntil = now + p_block * 1000; r.count = 0; r.start = now; return { data: p_block, error: null }; }
    return { data: 0, error: null };
  },
  confirm_svara_card: ({ p_session, p_baby, p_summary }) => {
    const s = table('checkin_sessions').find((x) => x['id'] === p_session && x['baby_id'] === p_baby);
    if (!s) return { data: null, error: { message: 'Check-in unavailable' } };
    const existing = table('health_cards').find((c) => c['session_id'] === s['id']); if (existing) return { data: existing['id'], error: null };
    if (!s['summary'] || !String(p_summary ?? '').trim() || p_summary.length > 5000) return { data: null, error: { message: 'Review required' } };
    const said = (s['transcript'] as Row[]).filter((l) => l['role'] === 'user').map((l) => l['content']).join('\n');
    if (!said) return { data: null, error: { message: 'Caregiver responses required' } };
    const id = crypto.randomUUID();
    table('health_cards').push({ id, created_at: stamp(), ...TABLE_DEFAULTS['health_cards']!(), baby_id: s['baby_id'], session_id: s['id'], category: 'Caregiver concerns', quote: said, observation: 'Not recorded', workflow_status: 'Pending review', caregiver_name: s['caregiver_name'], plan_snapshot: s['plan_snapshot'], scheduled_for: s['scheduled_for'], summary_text: p_summary });
    Object.assign(s, { summary: { ...s['summary'], summary: p_summary, caregiverConfirmed: true }, status: 'submitted', completed_at: stamp() });
    table('care_events').push({ id: crypto.randomUUID(), created_at: stamp(), caregiver_visible: true, baby_id: s['baby_id'], kind: 'Home Update', summary: p_summary });
    return { data: id, error: null };
  },
  approve_lekha_capture: ({ p_capture, p_card, p_decision, p_followup }) => {
    const c = table('lekha_captures').find((x) => x['id'] === p_capture);
    if (!c) return { data: null, error: { message: 'Capture unavailable' } };
    const note = () => table('clinical_notes').find((n) => n['appointment_id'] === c['appointment_id']);
    if (c['status'] === 'approved') return { data: note()?.['id'] ?? null, error: null };
    if (c['status'] !== 'review' || !c['ended_at'] || !c['draft_card']) return { data: null, error: { message: 'Review an ended appointment first' } };
    if (!table('care_appointments').some((a) => a['id'] === c['appointment_id'] && a['status'] === 'Completed')) return { data: null, error: { message: 'Appointment must be completed' } };
    if (note()) return { data: null, error: { message: 'Appointment already documented' } };
    const id = crypto.randomUUID();
    table('clinical_notes').push({ id, created_at: stamp(), baby_id: c['baby_id'], appointment_id: c['appointment_id'], observations: JSON.stringify(p_card), decision: p_decision, follow_up: p_followup, additional_note: '' });
    Object.assign(c, { status: 'approved', approved_card: p_card });
    table('care_events').push({ id: crypto.randomUUID(), created_at: stamp(), baby_id: c['baby_id'], kind: 'Clinical Note', summary: 'Clinician-reviewed appointment documentation saved to Sutra', caregiver_visible: false });
    if (p_followup) table('care_events').push({ id: crypto.randomUUID(), created_at: stamp(), baby_id: c['baby_id'], kind: 'Follow-up', summary: p_followup, caregiver_visible: true });
    return { data: id, error: null };
  },
};
export const db = { from: (name: string) => new Query(name), rpc: async (fn: string, args: Row) => functions[fn]?.(args) ?? { data: null, error: { message: `unknown function ${fn}` } } };

// ---- browser: one cookie jar per signed-in person, and the last refused status ----
const jars = new Map<string, Map<string, string>>();
let who = 'visitor';
export const response = { status: 200, headers: {} as Record<string, string> };
/** Acts as a different person's browser from here on. */
export function as(person: string) { who = person; response.status = 200; response.headers = {}; }
const jar = () => { let j = jars.get(who); if (!j) { j = new Map(); jars.set(who, j); } return j; };
export const serverMock = {
  getCookie: (n: string) => jar().get(n), setCookie: (n: string, v: string) => { jar().set(n, v); }, deleteCookie: (n: string) => { jar().delete(n); },
  getRequestHeader: () => undefined, getRequestIP: () => { jar(); return `10.0.0.${[...jars.keys()].indexOf(who) + 1}`; },
  setResponseHeader: (k: string, v: string) => { response.headers[k] = v; }, setResponseStatus: (s: number) => { response.status = s; },
};
/** Stands in for the framework transport: the input is checked by the function's own validator, then its real handler runs. */
export const startMock = {
  createServerFn: () => {
    let validate: ((d: unknown) => unknown) | null = null;
    const builder = {
      inputValidator(v: { parse: (d: unknown) => unknown } | ((d: unknown) => unknown)) { validate = typeof v === 'function' ? v : (d) => v.parse(d); return builder; },
      handler: (fn: (ctx: { data: unknown }) => unknown) => async (opts?: { data?: unknown }) => { response.status = 200; response.headers = {}; return fn({ data: validate ? validate(opts?.data) : undefined }); },
    };
    return builder;
  },
};

// ---- Sarvam: every outgoing request is answered from a script, never from the network ----
export const sarvam = { replies: [] as Row[], calls: [] as { url: string; body: any }[] };
export function installSarvam() {
  globalThis.fetch = (async (url: any, init?: RequestInit) => {
    let body: any = null; try { body = typeof init?.body === 'string' ? JSON.parse(init.body) : null; } catch { /* form data */ }
    sarvam.calls.push({ url: String(url), body });
    const next = sarvam.replies.shift(); if (!next) return new Response('no scripted reply', { status: 500 });
    return new Response(JSON.stringify(next['json'] ?? next), { status: next['status'] ?? 200 });
  }) as typeof fetch;
}
/** Queues what the language model "answers" for the next request. */
export const modelSays = (content: unknown) => sarvam.replies.push({ choices: [{ message: { content: typeof content === 'string' ? content : JSON.stringify(content) } }] });

export function reset() { for (const k of Object.keys(tables)) delete tables[k]; rateLimits.clear(); jars.clear(); who = 'visitor'; sarvam.replies = []; sarvam.calls = []; tick = 0; }

export const IDS = { nurse: 'a0000000-0000-4000-8000-000000000001', doctor: 'd0000000-0000-4000-8000-000000000001', otherDoctor: 'd0000000-0000-4000-8000-000000000002', admin: 'ad000000-0000-4000-8000-000000000001' };
/** A small hospital: one nurse, two doctors and an admin, each with a real hashed password. */
export async function seedHospital(password: string) {
  const { hashPassword } = await import('@/lib/passwords');
  const staff = [
    { id: IDS.nurse, name: 'Nurse Kavita', role: 'nurse', title: 'Staff Nurse', email: 'kavita@nayuva.health' },
    { id: IDS.doctor, name: 'Dr. Ananya Rao', role: 'doctor', title: 'Neonatologist', email: 'dr.ananya@nayuva.health' },
    { id: IDS.otherDoctor, name: 'Dr. Rajesh Menon', role: 'doctor', title: 'Paediatrician', email: 'dr.rajesh@nayuva.health' },
    { id: IDS.admin, name: 'Hospital Admin', role: 'admin', title: 'Administrator', email: 'admin@nayuva.health' },
  ];
  const password_hash = await hashPassword(password);
  for (const s of staff) {
    table('clinical_staff').push({ id: s.id, workspace: 'hackathon-demo', name: s.name, role: s.role, title: s.title, active: true, phone: '', created_at: stamp() });
    table('login_accounts').push({ id: crypto.randomUUID(), workspace: 'hackathon-demo', email: s.email, password_hash, staff_id: s.id, caregiver_profile_id: null, demo: true });
  }
  table('care_facility').push({ id: crypto.randomUUID(), workspace: 'hackathon-demo', settings: { facilityName: 'Nayuva Test Hospital', emergencyContact: '108' } });
}

export const call = <T,>(fn: unknown, data?: unknown) => (fn as (o?: { data?: unknown }) => Promise<T>)(data === undefined ? undefined : { data });
/** The HTTP status a refused action answered with (200 when it was allowed, 0 for a plain error). */
export async function refusal(p: Promise<unknown>) { const { readSecurity } = await import('@/lib/security'); try { await p; } catch (e) { return readSecurity(e)?.status ?? 0; } return 200; }
/** A hospital with one family: the nurse has created the Care Plan and everyone is signed in on their own device. */
export async function openHospital(plan: Row) {
  const care = await import('@/lib/care.functions'); const { DEMO_PASSWORD } = await import('@/lib/security');
  reset(); installSarvam(); await seedHospital(DEMO_PASSWORD);
  const signIn = async (person: string, email: string) => { as(person); await call(care.signIn, { email, password: DEMO_PASSWORD }); };
  await signIn('nurse', 'kavita@nayuva.health');
  const babyId = await call<string>(care.savePlan, { plan, assignedDoctorId: IDS.doctor });
  const email = table('login_accounts').find((a) => a['caregiver_profile_id'] === babyId)?.['email'] as string;
  await signIn('family', email); await signIn('doctor', 'dr.ananya@nayuva.health'); await signIn('other-doctor', 'dr.rajesh@nayuva.health'); await signIn('admin', 'admin@nayuva.health');
  return { babyId, email };
}
