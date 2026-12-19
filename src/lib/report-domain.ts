// Browser-safe rules for the nurse's monthly outcome report. Everything here is a count over the whole clinic:
// no baby or caregiver is ever named, so the report can be shared without exposing a record.
import { indiaTimestamp, scheduleHours, type CarePlan } from './care-domain';
import { parseCard } from './care-card';

const TZ = 'Asia/Kolkata';
export type ReportInput = {
  now: number;
  babies: { id: string; created_at: string; plan: unknown }[];
  cards: { baby_id: string; created_at: string; scheduled_for: string | null; priority: string; triage_status: string; reviewed: boolean; triaged_at: string | null; summary_text: string | null }[];
  sessions: { baby_id: string; scheduled_for: string | null; status: string; channel: string }[];
  appointments: { baby_id: string; starts_at: string; status: string; mode: string }[];
  /** Documented follow-up calls made by the care team. */
  calls: { created_at: string }[];
};
export type Count = { label: string; value: number };
export type MonthlyReport = ReturnType<typeof buildReport>;

/** Month key (YYYY-MM) of a moment, in India time. */
export const monthKey = (t: number | string) => new Date(t).toLocaleDateString('en-CA', { timeZone: TZ }).slice(0, 7);
export function monthBounds(key: string) {
  const [y = 0, m = 1] = key.split('-').map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  return { start: Date.parse(indiaTimestamp(`${key}-01`, '00:00')), end: Date.parse(indiaTimestamp(`${next}-01`, '00:00')) };
}
export const monthLabel = (key: string) => new Date(monthBounds(key).start).toLocaleDateString('en-IN', { timeZone: TZ, month: 'long', year: 'numeric' });
/** Every month since the first Care Plan, newest first, at most twelve. */
export function reportMonths(babies: { created_at: string }[], now: number) {
  const first = babies.map(b => b.created_at).sort()[0]; const current = monthKey(now); const keys = [current];
  if (!first) return keys;
  let key = current;
  while (key > monthKey(first) && keys.length < 12) { const [y = 0, m = 1] = key.split('-').map(Number); key = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; keys.push(key); }
  return keys;
}
const pct = (part: number, whole: number) => whole ? Math.round(part / whole * 100) : null;
const tally = (values: string[]) => { const m = new Map<string, number>(); for (const v of values) m.set(v, (m.get(v) ?? 0) + 1); return [...m].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value || a.label.localeCompare(b.label)); };
const median = (list: number[]) => { if (!list.length) return null; const s = [...list].sort((a, b) => a - b), mid = Math.floor(s.length / 2); return s.length % 2 ? s[mid] ?? null : Math.round(((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2); };
const WEEKS = ['1–7', '8–14', '15–21', '22–28', '29+'] as const;
const weekOf = (t: number) => Math.min(4, Math.floor((Number(new Date(t).toLocaleDateString('en-CA', { timeZone: TZ }).slice(8, 10)) - 1) / 7));

/**
 * One baby's scheduled check-ins inside a period. A check-in counts as expected once it is completed or its
 * deadline (the next scheduled check-in) has passed, so a check-in that is still open is never shown as missed.
 */
export function checkinSlots(plan: Pick<CarePlan, 'frequency' | 'customInterval' | 'checkinTime'>, createdAt: string, done: number[], start: number, end: number, now: number) {
  const anchor = Date.parse(createdAt), interval = scheduleHours(plan.frequency, plan.customInterval) * 3600000;
  let first: number;
  try { first = Date.parse(indiaTimestamp(new Date(anchor).toLocaleDateString('en-CA', { timeZone: TZ }), plan.checkinTime)); } catch { return []; }
  if (!Number.isFinite(first) || !(interval > 0)) return [];
  if (first < anchor) first += interval;
  const completed = new Set(done.map(t => Math.round((t - first) / interval)));
  const slots: { at: number; done: boolean }[] = [];
  for (let i = Math.max(0, Math.ceil((start - first) / interval)), t = first + i * interval; t < end && t <= now; i++, t += interval) {
    const isDone = completed.has(i);
    if (isDone || t + interval <= now) slots.push({ at: t, done: isDone });
  }
  return slots;
}

export function buildReport(input: ReportInput, key: string) {
  const { start, end } = monthBounds(key), { now } = input;
  const within = (iso: string | null | undefined) => { if (!iso) return false; const t = Date.parse(iso); return t >= start && t < end; };
  const babies = input.babies.filter(b => Date.parse(b.created_at) < end && Date.parse(b.created_at) <= now);
  const weeks = WEEKS.map(label => ({ label, completed: 0, missed: 0 }));
  let expected = 0, completed = 0; const engagement = { active: 0, overdue: 0, unresponsive: 0 };
  for (const b of babies) {
    const plan = (b.plan ?? {}) as CarePlan;
    const done = [...input.cards.filter(c => c.baby_id === b.id).map(c => c.scheduled_for), ...input.sessions.filter(s => s.baby_id === b.id && s.status === 'submitted').map(s => s.scheduled_for)].filter((x): x is string => !!x).map(x => Date.parse(x));
    const slots = checkinSlots(plan, b.created_at, done, start, end, now), mine = slots.filter(s => s.done).length;
    expected += slots.length; completed += mine;
    for (const s of slots) { const w = weeks[weekOf(s.at)]; if (w) w[s.done ? 'completed' : 'missed']++; }
    // Same 80% / 50% thresholds as Taal: this describes follow-up activity, not clinical risk.
    if (slots.length) engagement[mine / slots.length >= .8 ? 'active' : mine / slots.length >= .5 ? 'overdue' : 'unresponsive']++;
  }
  const cards = input.cards.filter(c => within(c.created_at));
  const escalated = input.cards.filter(c => c.triage_status === 'escalated' && within(c.triaged_at ?? c.created_at));
  const resolved = escalated.filter(c => c.reviewed).length;
  const triaged = cards.filter(c => c.triage_status !== 'pending' && c.triaged_at);
  const concerns = tally(cards.flatMap(c => parseCard(c.summary_text)?.topics.filter(t => t.status === 'Concern').map(t => t.title) ?? [])).slice(0, 6);
  const visits = input.appointments.filter(a => within(a.starts_at) && a.status !== 'Cancelled');
  const sessions = input.sessions.filter(s => s.status === 'submitted' && within(s.scheduled_for));
  const conditions = tally(babies.flatMap(b => ((b.plan ?? {}) as CarePlan).conditions ?? []).filter(c => c !== 'None of the above')).slice(0, 6);
  return {
    key, label: monthLabel(key), inProgress: now < end,
    monitored: babies.length, enrolled: babies.filter(b => within(b.created_at)).length,
    expected, completed, missed: expected - completed, completionRate: pct(completed, expected),
    risk: { red: cards.filter(c => c.priority === 'Priority Review').length, yellow: cards.filter(c => c.priority === 'Review Needed').length, green: cards.filter(c => c.priority === 'Routine').length, total: cards.length },
    escalations: { total: escalated.length, resolved, pending: escalated.length - resolved, resolutionRate: pct(resolved, escalated.length) },
    triage: { reviewed: triaged.length, waiting: cards.filter(c => c.triage_status === 'pending').length, safe: cards.filter(c => c.triage_status === 'safe').length, medianMinutes: median(triaged.map(c => Math.max(0, Math.round((Date.parse(c.triaged_at ?? c.created_at) - Date.parse(c.created_at)) / 60000)))) },
    followUpCalls: input.calls.filter(c => within(c.created_at)).length,
    // Weeks that have not started yet are left out, so a month in progress never shows empty future bars.
    weeks: weeks.filter((w, i) => w.completed + w.missed > 0 || (i < 4 && start + i * 7 * 86400000 <= now)),
    engagement, concerns, conditions,
    languages: tally(babies.map(b => ((b.plan ?? {}) as CarePlan).language || 'Not recorded')),
    channels: { web: sessions.filter(s => s.channel === 'website_voice').length, phone: sessions.filter(s => s.channel === 'phone').length },
    visits: { inPerson: visits.filter(a => a.status === 'Completed' && a.mode !== 'online').length, online: visits.filter(a => a.status === 'Completed' && a.mode === 'online').length, scheduled: visits.length },
  };
}

/** Change against the previous month, in the metric's own unit; null when either side has nothing to compare. */
export function change(current: number | null, previous: number | null | undefined) { return current === null || previous === null || previous === undefined ? null : current - previous; }
/** Minutes as a short human duration. */
export function duration(minutes: number | null) { if (minutes === null) return '—'; if (minutes < 60) return `${minutes} min`; const h = minutes / 60; return h < 48 ? `${Math.round(h * 10) / 10} h` : `${Math.round(h / 24)} days`; }
