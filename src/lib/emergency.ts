/** Svara emergency rules, browser-safe. A check-in is an emergency only when a fixed Priority triage rule matches
 * what the caregiver said; the model extracts stated facts and never decides this. */
import { evaluateTriage, type Facts } from './triage-rules';

export const URGENT = 'Priority Review' as const;

/** Labels of the Priority rules that match; empty means the check-in carries on as usual. */
export function urgentReasons(facts: Facts | null, day: number): string[] {
  if (!facts) return [];
  return evaluateTriage(facts, { day }).matched.filter((r) => r.level === URGENT).map((r) => r.label);
}

/** The reasons the server saved on the check-in when it found an emergency. Only this saved flag lets a card skip caregiver review. */
export function storedEmergency(summary: unknown): string[] {
  const e = summary && typeof summary === 'object' ? (summary as Record<string, unknown>)['emergency'] : null;
  const reasons = e && typeof e === 'object' ? (e as Record<string, unknown>)['reasons'] : null;
  return Array.isArray(reasons) ? reasons.filter((r): r is string => typeof r === 'string' && r.trim().length > 0).slice(0, 8) : [];
}
export const emergencyFlag = (reasons: string[]) => ({ reasons: reasons.slice(0, 8).map((r) => r.slice(0, 90)), at: new Date().toISOString() });

/** True for a Health Card that reached the nurse automatically because of an emergency. */
export const isEmergencyCard = (scoring: unknown) => !!scoring && typeof scoring === 'object' && (scoring as Record<string, unknown>)['emergency'] === true;

/** What Svara says before the conversation ends: calm the caregiver, say she is finding the hospital for them and that
 * the care team knows. Never a diagnosis, and never an instruction to search for a hospital themselves. */
export function emergencyMessage(baby: string, channel: 'web' | 'phone'): string {
  const name = baby.trim().split(/\s+/)[0] || 'your baby';
  return `Please do not worry, I am here to help you. ${name === 'your baby' ? 'Your baby' : name} needs to be seen by a doctor right away, so I am finding the nearest hospital for you now. ${channel === 'web'
    ? 'Its name, phone number and directions will appear on your screen in a moment.'
    : 'Its name, phone number and directions will be on your Nayuva screen as soon as this call ends, and you can also call 1 0 8 for an ambulance.'} I have also informed your care team, so they already know what is happening. I am ending our conversation here so that you can leave for the hospital.`;
}

/** The answer id the voice agent uses to save a worry the caregiver raises on their own, outside the day's questions. */
export const CONCERN_QUESTION_ID = 'urgent_concern';
/** Told to the voice agent in every brief. The agent only passes the caregiver's words on; the server's fixed rules decide. */
export const CONCERN_RULE = `SAFETY RULE, above every other rule: the moment the caregiver mentions any worry, symptom or problem with the baby, at any point in the call, even instead of answering your question, first save their exact words with submit_observation (question_id "${CONCERN_QUESTION_ID}") and wait for its reply before you say anything else. If the reply is marked URGENT, speak its say_to_caregiver message at once, complete and unchanged, in the caregiver's language, then end the call: ask nothing else and add nothing. You are helping them: Nayuva finds the nearest hospital for them, shows its details on their screen and informs the care team. So never tell the caregiver to find a hospital or contact a doctor themselves, and never say you cannot help or cannot give medical advice. If it is not URGENT, say you have noted it for the care team and carry on.`;

/** Reply to the voice agent's observation tool when an emergency is found. */
export const emergencyToolNote = (baby: string) => `URGENT. A danger sign was reported. Stop the questions. Speak the message below to the caregiver now, every sentence, word for word, in the language they are speaking, and then end the call immediately. Do not shorten it, do not add advice, do not tell them to find a hospital or call a doctor themselves, and do not say you cannot help: you ARE finding the hospital for them. Message: "${emergencyMessage(baby, 'phone')}"`;
/** Reply to the same tool when nothing urgent was found. */
export const calmToolNote = `Saved for care team review. Not urgent: carry on with the next question. If the caregiver mentions any new worry about the baby, save it with submit_observation (question_id "${CONCERN_QUESTION_ID}") before you reply.`;

/** One Health Card topic per caregiver answer, used when the card must go out at once without waiting for a written summary. */
export function answerTopics(transcript: { role: string; content: string }[]) {
  const topics: { title: string; finding: string; status: 'Concern'; quote: string }[] = [];
  transcript.forEach((line, i) => {
    if (line.role !== 'user' || !line.content.trim()) return;
    const asked = /^\[(.+)\]$/.exec(transcript[i - 1]?.role === 'bot' ? transcript[i - 1]!.content.trim() : '');
    topics.push({ title: (asked?.[1] ?? 'Caregiver said').slice(0, 60), finding: line.content.trim().split(/\s+/).slice(0, 14).join(' ').slice(0, 200), status: 'Concern', quote: line.content.trim().slice(0, 300) });
  });
  return topics.slice(-8);
}
