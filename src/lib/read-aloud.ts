// Browser-safe rules for reading a document aloud in the language chosen for the website.
import { documentTopics, type CareCard } from './care-card';
import { duration, type MonthlyReport } from './report-domain';

export const SPEECH_LANGUAGES = ['en-IN', 'te-IN', 'hi-IN'] as const;
export type SpeechLanguage = (typeof SPEECH_LANGUAGES)[number];
/** The voice language for a website language; anything unknown is read in English. */
export const speechLanguage = (code: string): SpeechLanguage => code === 'te' ? 'te-IN' : code === 'hi' ? 'hi-IN' : 'en-IN';

const INDIC = /[\u0900-\u0D7F]/, LATIN = /[A-Za-z]{2,}/;
/** Wording is translated before it is spoken whenever it is not already in the voice's language. */
export const needsTranslation = (text: string, target: SpeechLanguage) => target === 'en-IN' ? INDIC.test(text) : LATIN.test(text);

/** Packs wording into short pieces that end on a sentence, so the voice starts quickly and never cuts a sentence. */
export function speechChunks(parts: string[], max = 420): string[] {
  const out: string[] = [];
  for (const part of parts) {
    let current = '';
    const push = () => { if (current.trim()) out.push(current.trim()); current = ''; };
    for (const sentence of part.replace(/\s+/g, ' ').trim().split(/(?<=[.!?।])\s+/)) {
      for (const piece of sentence.length > max ? sentence.match(new RegExp(`.{1,${max}}(?:\\s|$)`, 'g')) ?? [sentence] : [sentence]) {
        if (current && current.length + piece.length + 1 > max) push();
        current += (current ? ' ' : '') + piece.trim();
      }
    }
    push();
  }
  return out;
}

type SpokenMeta = { babyName: string; caregiverName: string; reason: string; when: string; clinician: string; kind?: 'encounter' | 'online' | 'svara' | undefined };
const stop = (s: string) => { const t = s.trim(); return !t ? '' : /[.!?।]$/.test(t) ? t : `${t}.`; };

/** A generated document in reading order: what it is, the category and concerns first, then each topic and the summary. */
export function documentSpeech(meta: SpokenMeta, card: CareCard, approved: boolean): string[] {
  const svara = meta.kind === 'svara';
  const topics = documentTopics(card), concerns = topics.filter(t => t.status === 'Concern');
  return [
    `${svara ? 'Svara check-in report' : meta.kind === 'online' ? 'Online consultation note' : 'Clinical encounter note'} for ${meta.babyName}. ${meta.when}. Caregiver: ${meta.caregiverName}. ${svara ? 'Reviewed by' : 'Clinician'}: ${meta.clinician}.`,
    `Review category: ${card.priority}. ${stop(card.priorityReason ?? '')}`,
    concerns.length ? `Concerns raised: ${concerns.map(t => t.title).join(', ')}.` : 'No concern was raised.',
    ...[...concerns, ...topics.filter(t => t.status !== 'Concern')].map(t => `${t.title}. ${stop(t.finding || t.status)}${svara && t.quote.trim() ? ` The caregiver said: ${stop(t.quote)}` : ''}`),
    card.summary ? `Summary. ${stop(card.summary)}` : '',
    approved ? (svara ? 'This report is confirmed for the care team.' : `Approved by ${meta.clinician}.`) : 'This document is awaiting approval.',
  ].filter(Boolean);
}

/** The monthly outcome report as spoken sentences: the key results first. */
export function reportSpeech(r: MonthlyReport, facility: string): string[] {
  const e = r.escalations, top = r.concerns.slice(0, 3).map(c => c.label);
  return [
    `Monthly outcome report for ${r.label}, ${r.inProgress ? 'month to date' : 'final'}. ${stop(facility)}`,
    `${r.monitored} newborns were monitored, with ${r.enrolled} new Care Plans this month.`,
    r.expected ? `${r.completed} of ${r.expected} expected check-ins were completed and ${r.missed} were missed. The check-in completion rate is ${r.completionRate ?? 0} percent.` : 'No scheduled check-in has reached its deadline yet.',
    r.risk.total ? `Risk distribution: ${r.risk.red} priority, ${r.risk.yellow} review and ${r.risk.green} routine check-ins.` : 'No check-in was received.',
    e.total ? `${e.total} check-ins were escalated to a doctor. ${e.resolved} are resolved and ${e.pending} are still pending.` : 'No check-in was escalated to a doctor.',
    `The care team made ${r.followUpCalls} follow-up calls.`,
    r.triage.medianMinutes === null ? '' : `The median time for a nurse to triage a check-in was ${duration(r.triage.medianMinutes).replace(' h', ' hours').replace(' min', ' minutes')}.`,
    top.length ? `The most reported concerns were ${top.join(', ')}.` : '',
  ].filter(Boolean);
}
