import { DAY_PROTOCOL, NEONATAL_CONDITIONS } from './day-protocol-data';
import { WHO_BANK, dangerScreen, dangerSignQuestions, takeNew, topicBankQuestions, type BankQuestion, type BankSection } from './who-question-bank';
import { vaccinationQuestions, type Vaccinated } from './vaccination';
import { languageName, svaraOpening } from './svara-languages';
import { CONCERN_RULE } from './emergency';
export { DAY_PROTOCOL, NEONATAL_CONDITIONS };
/** `onlyIfYes` questions are asked only after a "yes" to the question before them. */
export type ProtocolQuestion = { topic: string; text: string; source: 'protocol' | 'condition' | 'followup' | 'final' | 'danger' | 'vaccination'; key?: string; onlyIfYes?: boolean };
export const DANGER_TOPIC = 'Safety check';
export const VACCINATION_TOPIC = 'Vaccination';

export const FINAL_QUESTION = "Before we finish, is there anything about your baby that has been worrying you or that you'd like the care team to know?";

/** Condition questions come from the WHO-based bank: every Care Plan condition maps to at least one bank section. */
/** Plain spoken name of a condition, e.g. "Oral Candidiasis (Thrush)" -> "oral candidiasis (thrush)". */
const spoken = (c: string) => c.trim().replace(/^neonatal\s+/i, 'neonatal ').toLowerCase();
const joinNames = (n: string[]) => (n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n.at(-1)}` : n[0] ?? '');
const lead = (names: string[], text: string) => `Since your care team noted ${joinNames(names)} in your baby's discharge care plan, I wanted to check: ${text.charAt(0).toLowerCase()}${text.slice(1)}`;
function conditionSections(conditions: readonly string[]) {
  const out: { section: BankSection; names: string[] }[] = [];
  for (const section of WHO_BANK) {
    const names = [...new Set(conditions.filter((c) => c.trim() && section.match.test(c)).map(spoken))];
    if (names.length) out.push({ section, names });
  }
  return out;
}
function asCondition(section: BankSection, names: string[], questions: BankQuestion[]): ProtocolQuestion[] {
  return questions.map((x, i) => ({ topic: section.topic, text: i === 0 ? lead(names, x.text) : x.text, source: 'condition' as const, key: x.key, ...(x.ifYes ? { onlyIfYes: true } : {}) }));
}
/** Every bank question for the care-team-noted conditions; the first of each group names the conditions so it is clearly not a diagnosis. */
export function conditionQuestions(conditions: readonly string[]): ProtocolQuestion[] {
  return conditionSections(conditions).flatMap(({ section, names }) => asCondition(section, names, takeNew(section.questions, new Set())));
}

export type PreviousTopic = { title: string; finding: string; status: string };
/** Follow-ups on the last check-in: anything the caregiver reported as a concern or change is asked about first. */
export function followUpQuestions(previous: readonly PreviousTopic[], max = 2): ProtocolQuestion[] {
  return previous.filter((t) => t.status === 'Concern' && t.finding.trim()).slice(0, max).map((t) => ({
    topic: t.title,
    text: `In your last check-in, you mentioned: ${t.finding.trim().replace(/[.\s]+$/, '')}. How is that now?`,
    source: 'followup' as const,
  }));
}

/** Conversation rules shared by the website and phone channels. */
const STYLE_RULES = [
  'You are Svara from Nayuva AI. Talk like a caring, friendly person on a real phone call, not a survey: natural, warm and gently emotional, in simple everyday words anyone can follow, in the language the caregiver uses (Hindi, Hinglish, English or another Indian language). Use your own words; the questions below say what to cover, not how to phrase it.',
  'React briefly and genuinely to what the caregiver says before moving on, and link topics with a natural transition instead of jumping straight to the next one. Keep every turn short, one or two sentences, one question at a time. Do not exaggerate, gush or ramble.',
  'Briefly repeat back the key point of an answer in a natural way so the caregiver can correct you if needed.',
  'When you reach the questions about conditions, gently mention that the care team noted them in the baby\'s care plan, so it is clear this comes from the doctors and is not your judgement.',
  'You only listen and record for the care team. Never diagnose, never say the baby is medically fine or unwell, never give treatment or medicine advice. ' + CONCERN_RULE,
  'At the end, thank them warmly in one or two sentences, say their answers will reach the care team, and end the call.',
];
export const SVARA_STYLE = STYLE_RULES.join(' ');
/** When the brief must fit a size limit, the questions always stay and style rules are added in this order of importance. */
const STYLE_PRIORITY = [4, 1, 0, 5, 2, 3];

/** Day of life in India time: the date of birth is Day 1. Clamped to the 42-day framework. */
export function babyDay(dob: string, now = Date.now()) {
  const ist = (ms: number) => Math.floor((ms + 5.5 * 3600000) / 86400000);
  const born = new Date(`${dob}T00:00:00+05:30`).getTime();
  if (Number.isNaN(born)) return 1;
  return Math.min(42, Math.max(1, ist(now) - ist(born) + 1));
}

type CheckinPlan = { dob?: string; babyName?: string; neonatalConditions?: readonly string[]; conditions?: readonly string[]; vaccinations?: readonly string[]; language?: string };
/** The most questions one check-in asks before any "(if yes)" follow-up, so the conversation stays under two minutes. */
export const CHECKIN_QUESTION_LIMIT = 5;
/** Today's short check-in, in order: one follow-up, vaccination, the lead question of the day's Care Plan topics, one
 * condition question, one safety check covering every danger sign, then the final concern. Vaccination, the safety check
 * and the final concern are always asked; the rest fill what is left of the limit, most important first. */
export function todaysCheckin(plan: CheckinPlan, now = Date.now(), previous: readonly PreviousTopic[] = [], vaccinated: Vaccinated = {}) {
  const day = babyDay(plan.dob ?? '', now);
  const entry = DAY_PROTOCOL[day - 1] ?? DAY_PROTOCOL[0];
  const asked = new Set<string>();
  const bank = (topic: string, source: 'protocol' | 'danger', list: BankQuestion[]): ProtocolQuestion[] => takeNew(list, asked).map((x) => ({ topic, text: x.text, source, key: x.key, ...(x.ifYes ? { onlyIfYes: true } : {}) }));
  // One lead question per day topic: the first bank question, or the protocol's own wording where the bank has none.
  const dayTopics = entry.questions.map((d): ProtocolQuestion[] => {
    const m = topicBankQuestions(d.topic);
    const lead = bank(d.topic, 'protocol', m.questions.slice(0, 1));
    return lead.length ? lead : [{ topic: d.topic, text: d.text, source: 'protocol' }];
    // A weight is the one answer the growth chart cannot get any other way, so its topic is never the one left out.
  }).sort((a, b) => Number(b[0]?.key === 'weight') - Number(a[0]?.key === 'weight'));
  // One condition is asked about each day, taking turns, so every noted condition is covered across the week.
  const sections = conditionSections([...(plan.neonatalConditions ?? []), ...(Array.isArray(plan.conditions) ? plan.conditions : [])]);
  const turn = sections.length ? sections.slice(day % sections.length).concat(sections.slice(0, day % sections.length)) : [];
  const condition = turn.map(({ section, names }) => asCondition(section, names, takeNew(section.questions.filter((x) => !x.ifYes && !asked.has(x.key)).slice(0, 1), asked))).find((list) => list.length) ?? [];
  const vaccination: ProtocolQuestion[] = vaccinationQuestions(plan.vaccinations, day, vaccinated).map((text) => ({ topic: VACCINATION_TOPIC, text, source: 'vaccination' }));
  const final: ProtocolQuestion = { topic: 'Caregiver concerns', text: FINAL_QUESTION, source: 'final' };
  let room = CHECKIN_QUESTION_LIMIT - vaccination.length - 2;
  const fit = (list: ProtocolQuestion[]) => { if (!list.length || room <= 0) return []; room--; return list; };
  // Most important first: a concern from last time, the day's first topic, the condition, then the remaining topics.
  const followUp = fit(followUpQuestions(previous, 1)), first = fit(dayTopics[0] ?? []), noted = fit(condition), rest = dayTopics.slice(1).map(fit);
  const questions: ProtocolQuestion[] = [...followUp, ...vaccination, ...first, ...rest.flat(), ...noted, ...bank(DANGER_TOPIC, 'danger', dangerScreen(day)), final];
  const topics = [...new Set(questions.filter((x) => x.source === 'protocol' || x.source === 'condition').map((x) => x.topic.toLowerCase()))];
  const list = topics.length > 1 ? `${topics.slice(0, -1).join(', ')} and ${topics.at(-1)}` : topics[0] ?? '';
  const baby = plan.babyName || 'your baby';
  // The greeting is already written in the caregiver's chosen language, so the first words of the call are never English by default.
  const opening = svaraOpening(plan.language);
  const agenda = `Okay. Today is day ${day} for ${baby}. Today's care plan contains these topics: ${list || 'how things are going'}. Let's start.`;
  return { day, theme: entry.theme, questions, opening, agenda, language: languageName(plan.language) };
}

/** Consecutive questions on one topic, so the brief stays short and the agent keeps a topic together. */
export function groupQuestions(questions: readonly ProtocolQuestion[]) {
  const groups: { topic: string; source: ProtocolQuestion['source']; questions: ProtocolQuestion[] }[] = [];
  for (const x of questions) { const g = groups.at(-1); if (g && g.topic === x.topic && g.source === x.source) g.questions.push(x); else groups.push({ topic: x.topic, source: x.source, questions: [x] }); }
  return groups;
}
/** The caregiver chooses the starting language; Svara may still follow them if they switch. */
export const languageRule = (name: string) => (name ? `LANGUAGE: The caregiver chose ${name}. Your very first sentence, the greeting, must already be in ${name}; do not open in English or any other language first. Say the greeting, the agenda and every question in natural, everyday ${name} (translate the agenda and the questions below; keep their meaning). If the caregiver switches to another language, switch with them.` : '');

/** Compact brief for the voice agent: the day, the opening line and the only questions to ask, in order.
 * With `maxChars`, the questions are never cut: conversation style rules are dropped first, least important first. */
export function svaraBrief(plan: CheckinPlan, now = Date.now(), previous: readonly PreviousTopic[] = [], vaccinated: Vaccinated = {}, maxChars?: number) {
  const t = todaysCheckin(plan, now, previous, vaccinated);
  const head = [
    ...(t.language ? [languageRule(t.language)] : []),
    `DAY ${t.day} CHECK-IN (${t.theme}). Your opening greeting is "${t.opening}" It is spoken exactly once at the very start of the call. NEVER repeat the greeting and NEVER ask again whether it is a good time. As soon as the caregiver agrees (yes, okay, haan, sure, I am free, or similar), your very next reply must be the care plan agenda: "${t.agenda}" Always use the words "today's care plan" so the caregiver knows the topics come from their care plan. Then ask the first question. Only if the caregiver clearly says it is NOT a good time, thank them kindly and end the call.`,
  ];
  const body = [
    'Cover ONLY these topics, in this order, one question at a time (rephrase naturally, keep the meaning). Ask an "(if yes)" question only after a yes to the question before it. Never ask the same thing twice. Vaccination questions are mandatory. Repeat back any number (feeds, wet diapers, temperature, weight) to confirm it.',
    ...groupQuestions(t.questions).map((g, i) => `${i + 1}. [${g.topic}] ${g.questions.map((x) => `${x.onlyIfYes ? '(if yes) ' : ''}${x.text}`).join(' | ')}`),
  ];
  if (maxChars === undefined) return [...head, SVARA_STYLE, ...body].join('\n');
  const build = (h: string[], rules: number[], b: string[]) => [...h, ...(rules.length ? [rules.map((i) => STYLE_RULES[i]).join(' ')] : []), ...b].join('\n');
  const kept: number[] = [];
  for (const i of STYLE_PRIORITY) if (build(head, [...kept, i].sort((a, b) => a - b), body).length <= maxChars) kept.push(i);
  kept.sort((a, b) => a - b);
  // The safety rule (style rule 4) is never dropped to save space: without room for it, the short header below carries it.
  if (kept.includes(4) && build(head, kept, body).length <= maxChars) return build(head, kept, body);
  // Still too long (many conditions): use a short header, then drop condition questions from the end.
  // Vaccination, the day's topics, the danger signs and the final concern always stay; the questions tool still returns every question.
  const short = [...(t.language ? [languageRule(t.language)] : []), `DAY ${t.day} CHECK-IN. Say this greeting once and never repeat it: "${t.opening}" When the caregiver agrees, say: "Today is day ${t.day}. Let's go through today's care plan." and ask the first question. If it is not a good time, thank them and end the call. Never diagnose or give treatment advice. ${CONCERN_RULE}`];
  const list = [...t.questions];
  const lines = (qs: ProtocolQuestion[], cut: boolean) => [body[0]!, ...groupQuestions(qs).map((g, i) => `${i + 1}. [${g.topic}] ${g.questions.map((x) => `${x.onlyIfYes ? '(if yes) ' : ''}${x.text}`).join(' | ')}`), ...(cut ? ['More condition questions are in fetch_check_in_questions; ask those too.'] : [])];
  // A danger sign asked inside a condition group is still a danger sign: it is never dropped.
  const danger = new Set(dangerSignQuestions(t.day).map((x) => x.key));
  let cut = false;
  while (build(short, [], lines(list, cut)).length > maxChars) {
    let i = list.length - 1; while (i >= 0 && !(list[i]!.source === 'condition' && !danger.has(list[i]!.key ?? ''))) i--;
    if (i < 0) break;
    list.splice(i, 1); cut = true;
  }
  return build(short, [], lines(list, cut));
}
