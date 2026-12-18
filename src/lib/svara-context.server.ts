/** Builds personalised Svara agent variables from one baby's Care Plan (day of life + conditions) and history. Server-only. */
import { svaraBrief, todaysCheckin, type PreviousTopic } from './day-protocol';
import { parseCard } from './care-card';
import type { Vaccinated } from './vaccination';
type Db = { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Topics from the most recent Health Card, so today's check-in can follow up on what the caregiver reported. */
export async function previousTopics(db: Db, babyId: string): Promise<PreviousTopic[]> {
  const { data } = await db.from('health_cards').select('summary_text').eq('baby_id', babyId).order('created_at', { ascending: false }).limit(1);
  const card = parseCard((data?.[0] as { summary_text?: string } | undefined)?.summary_text);
  return (card?.topics ?? []).filter((t) => !/caregiver concerns/i.test(t.title) || t.status === 'Concern');
}

/** Vaccination groups the caregiver has confirmed in any earlier check-in they sent to the care team. */
export async function vaccinationConfirmed(db: Db, babyId: string): Promise<Vaccinated> {
  const { data } = await db.from('health_cards').select('summary_text').eq('baby_id', babyId).order('created_at', { ascending: false }).limit(120);
  const done: Vaccinated = {};
  for (const row of (data ?? []) as { summary_text?: string }[]) { const v = parseCard(row.summary_text)?.vaccination; if (v?.birth) done.birth = true; if (v?.sixWeek) done.sixWeek = true; }
  return done;
}

export async function buildSvaraVariables(db: Db, babyId: string, checkinId: string, plan: Record<string, unknown>) {
  const p = plan as { dob?: string; babyName?: string; neonatalConditions?: string[]; conditions?: string[]; vaccinations?: string[]; language?: string };
  const [{ data: cards }, { data: answers }, previous, vaccinated] = await Promise.all([
    db.from('health_cards').select('id').eq('baby_id', babyId).limit(1),
    db.from('caregiver_responses').select('topic,original_text').eq('baby_id', babyId).neq('session_id', checkinId).order('created_at', { ascending: false }).limit(6),
    previousTopics(db, babyId),
    vaccinationConfirmed(db, babyId),
  ]);
  const returning = (cards?.length ?? 0) > 0;
  const today = todaysCheckin(p, Date.now(), previous, vaccinated);
  const history = ((answers ?? []) as { topic: string; original_text: string | null }[]).filter((a) => a.original_text).slice(0, 3).map((a) => `${a.topic}: "${a.original_text!.slice(0, 120)}"`).join('; ');
  const last = previous.filter((t) => t.status !== 'Not discussed').slice(0, 4).map((t) => `${t.title}: ${t.finding.slice(0, 100)}`).join('; ');
  // The agent variable is capped; the question list is never the part that gets cut.
  const prefix = `${returning ? 'returning' : 'first'} check-in.\n`;
  const brief = svaraBrief(p, Date.now(), previous, vaccinated, 3800 - prefix.length)
    + (last ? `\nLast check-in (for context, ask what changed): ${last}` : '')
    + (history ? `\nPrevious caregiver answers: ${history}` : '');
  return {
    // `session_type` is a registered variable on the published agent, so it is the one channel guaranteed to reach it.
    session_type: `${prefix}${brief}`.slice(0, 3800),
    day_of_life: String(today.day),
    opening_line: today.opening,
    questions_to_ask: brief.slice(0, 3800),
  };
}
