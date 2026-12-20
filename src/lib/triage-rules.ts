/** Rule-based Svara triage. The model only extracts what the caregiver said (numbers and yes/no observations);
 * these fixed rules decide Priority Review / Review Needed / Routine. Browser-safe, no clinical judgement by AI.
 * Thresholds are the team's parent-friendly adaptation of WHO newborn danger signs and need clinician sign-off. */
import type { CareCard, CardPriority } from './care-card';

export type Tri = 'yes' | 'no' | 'unknown';
/** Each observation, with the plain description the extractor is given. */
export const SIGNS = {
  convulsions: 'convulsions, fits or seizures',
  chestIndrawing: 'chest sinking inward beneath the ribs when breathing',
  grunting: 'grunting sounds while breathing',
  breathingPauses: 'episodes of stopped breathing',
  cannotBreathe: 'not able to breathe, struggling, gasping or choking for breath, or any severe difficulty breathing',
  blueLips: 'blue lips or tongue',
  fastBreathing: 'unusually fast breathing',
  stoppedFeeding: 'stopped feeding completely or cannot feed at all',
  poorFeeding: 'feeding poorly, feeding less well than before, or difficulty feeding or latching',
  feedIntolerance: 'unable to tolerate feeds or vomiting most feeds',
  movesOnlyWhenStimulated: 'moves only when touched or stimulated, no movement on their own',
  unresponsive: 'not responding even when stimulated',
  unusuallySleepy: 'unusually sleepy, sleeping excessively or hard to wake',
  floppy: 'body feels unusually floppy',
  hoarseCry: 'hoarse cry',
  feelsHot: 'feels unusually hot',
  feelsCold: 'feels unusually cold',
  jaundice: 'yellow colour of the skin or eyes',
  yellowPalmsSoles: 'yellow palms or soles',
  darkUrine: 'unusually dark urine',
  paleStool: 'unusually pale stool',
  bloodInStool: 'blood in the stool',
  constipation: 'constipation',
  tummySwelling: 'unusual swelling of the tummy',
  greenVomit: 'green-coloured vomit',
  pale: 'unusually pale appearance',
  skinPustules: 'pus-filled spots on the skin',
  cordRedness: 'redness around the umbilical cord',
  cordRednessSpreading: 'cord redness spreading to the surrounding skin',
  cordPus: 'pus from the cord area',
  substanceOnCord: 'ointment or another substance applied to the cord',
  urgentHelp: 'the caregiver says this is an emergency or asks for urgent or immediate help for the baby',
} as const;
export type Sign = keyof typeof SIGNS;
export type Facts = {
  temperatureC: number | null; feeds24h: number | null; wetDiapers24h: number | null; weightKg: number | null;
  /** Date the weight was measured (YYYY-MM-DD), only when the caregiver said when. */
  weightDate: string | null;
  signs: Record<Sign, Tri>; vaccination: { birth: Tri; sixWeek: Tri };
};
export type TriageContext = { day: number; birthWeight?: number | undefined; /** Baby's age in days when the stated weight was measured; unknown when no date was given. */ weightAgeDays?: number | undefined; vaccinesDue?: { birth: boolean; sixWeek: boolean } | undefined };

const tri = (v: unknown): Tri => { const s = typeof v === 'string' ? v.trim().toLowerCase() : v === true ? 'yes' : v === false ? 'no' : ''; return s === 'yes' || s === 'given' ? 'yes' : s === 'no' || s === 'not given' ? 'no' : 'unknown'; };
const num = (v: unknown) => { const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN; return Number.isFinite(n) ? n : null; };
/** Readings above 45 are taken as Fahrenheit; anything outside a plausible body temperature is discarded. */
export function celsius(v: unknown): number | null { let n = num(v); if (n === null) return null; if (n > 45) n = (n - 32) * 5 / 9; return n >= 30 && n <= 43 ? Math.round(n * 10) / 10 : null; }
/** Weights above 20 are taken as grams; implausible newborn weights are discarded. */
export function kilograms(v: unknown): number | null { let n = num(v); if (n === null) return null; if (n > 20) n /= 1000; return n >= 0.5 && n <= 10 ? Math.round(n * 100) / 100 : null; }
const count = (v: unknown) => { const n = num(v); return n !== null && n >= 0 && n <= 40 ? Math.round(n) : null; };

/** Reads the extractor's reply. Returns null when nothing usable was extracted (no number and no clear yes/no),
 * so a check-in whose answers could not be read is never silently Routine. */
export function normalizeFacts(raw: unknown): Facts | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>, s = (o['signs'] && typeof o['signs'] === 'object' ? o['signs'] : {}) as Record<string, unknown>, v = (o['vaccination'] && typeof o['vaccination'] === 'object' ? o['vaccination'] : {}) as Record<string, unknown>;
  const signs = Object.fromEntries((Object.keys(SIGNS) as Sign[]).map((k) => [k, tri(s[k])])) as Record<Sign, Tri>;
  const date = typeof o['weightDate'] === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o['weightDate'].trim()) ? o['weightDate'].trim() : null;
  const f: Facts = { temperatureC: celsius(o['temperatureC'] ?? o['temperature']), feeds24h: count(o['feeds24h']), wetDiapers24h: count(o['wetDiapers24h']), weightKg: kilograms(o['weightKg'] ?? o['weight']), weightDate: date, signs, vaccination: { birth: tri(v['birth']), sixWeek: tri(v['sixWeek']) } };
  const usable = [f.temperatureC, f.feeds24h, f.wetDiapers24h, f.weightKg].some((n) => n !== null) || [...Object.values(f.signs), f.vaccination.birth, f.vaccination.sixWeek].some((t) => t !== 'unknown');
  return usable ? f : null;
}

/** Plain words that always count, whatever the extractor makes of them. Fixed patterns, no model: a caregiver who says
 * the baby cannot breathe or asks for urgent help must never depend on a model reading the sentence the right way. */
const SPOKEN: [Sign, RegExp][] = [
  ['cannotBreathe', /\b(?:not able|unable|can ?not|can'?t|could ?n[o']?t|struggl\w+|hard|difficult\w*|trouble|problems?)\b[^.?!\n]{0,24}\bbreath|\b(?:not|isn'?t|no longer) breathing\b(?! (?:fast|quick|heav|hard|loud|nois))|\b(?:choking|gasping|suffocat\w+)\b/i],
  ['breathingPauses', /\b(?:stopped|stops|stop) breathing\b/i],
  ['urgentHelp', /\b(?:urgent|emergency|immediate)\b[^.?!\n]{0,24}\bhelp\b|\bhelp\b[^.?!\n]{0,24}\b(?:urgent\w*|immediately|right now|emergency)\b|\b(?:it'?s|it is|this is) (?:an )?emergency\b/i],
];
const DENIED = /\b(?:no|without|never|any|not having|doesn'?t have|does not have)\s+(?:\w+\s+){0,2}(?:trouble|difficult\w*|problems?|issues?|emergency)\b|\bnot (?:an emergency|urgent|struggling|choking|gasping)\b/i;
/** Danger signs stated outright in the caregiver's own sentences. Sentences that deny a problem are skipped. */
export function spokenSigns(lines: { role: string; content: string }[]): Partial<Record<Sign, 'yes'>> {
  const found: Partial<Record<Sign, 'yes'>> = {};
  for (const line of lines) {
    if (line.role !== 'user') continue;
    for (const sentence of line.content.split(/[.?!\n]+/)) {
      if (DENIED.test(sentence)) continue;
      for (const [sign, pattern] of SPOKEN) if (pattern.test(sentence)) found[sign] = 'yes';
    }
  }
  return found;
}
/** The extractor's facts with the plainly spoken danger signs added; a spoken sign is never downgraded by the model. */
export function factsWithSpoken(raw: unknown, lines: { role: string; content: string }[]): Facts | null {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const signs = (o['signs'] && typeof o['signs'] === 'object' ? o['signs'] : {}) as Record<string, unknown>;
  return normalizeFacts({ ...o, signs: { ...signs, ...spokenSigns(lines) } });
}

type Level = Exclude<CardPriority, 'Routine'>;
export type TriageRule = { id: string; topic: string; level: Level; label: string; when: (f: Facts, c: TriageContext) => boolean };
const P = 'Priority Review', R = 'Review Needed';
const yes = (k: Sign) => (f: Facts) => f.signs[k] === 'yes';
const rule = (id: string, topic: string, level: Level, label: string, when: TriageRule['when']): TriageRule => ({ id, topic, level, label, when });

/** Every Care Plan topic has at least one rule. One Priority match makes the whole check-in Priority. */
export const TRIAGE_RULES: TriageRule[] = [
  // Temperature and warmth
  rule('temp-high', 'Temperature', P, 'Temperature above 37.5 °C', (f) => f.temperatureC !== null && f.temperatureC > 37.5),
  rule('temp-low', 'Temperature', P, 'Temperature below 36.5 °C', (f) => f.temperatureC !== null && f.temperatureC < 36.5),
  rule('feels-hot', 'Temperature', R, 'Feels unusually hot, no normal reading given', (f) => f.signs.feelsHot === 'yes' && f.temperatureC === null),
  rule('feels-cold', 'Temperature', R, 'Feels unusually cold, no normal reading given', (f) => f.signs.feelsCold === 'yes' && f.temperatureC === null),
  // Feeding
  rule('feeding-stopped', 'Feeding', P, 'Stopped feeding completely', yes('stoppedFeeding')),
  rule('feeds-low', 'Feeding', R, 'Fewer than 8 feeds in 24 hours', (f) => f.feeds24h !== null && f.feeds24h < 8),
  rule('feeding-poor', 'Feeding', R, 'Feeding poorly or with difficulty', yes('poorFeeding')),
  rule('feed-intolerance', 'Feeding', R, 'Unable to tolerate feeds', yes('feedIntolerance')),
  // Urine
  rule('no-urine', 'Urine', P, 'No wet diapers in 24 hours', (f) => f.wetDiapers24h === 0),
  rule('diapers-low', 'Urine', R, 'Fewer than 4 wet diapers in 24 hours', (f) => f.wetDiapers24h !== null && f.wetDiapers24h > 0 && f.wetDiapers24h < 4),
  rule('dark-urine', 'Urine', R, 'Unusually dark urine', yes('darkUrine')),
  // Stool and tummy
  rule('blood-stool', 'Stool and tummy', P, 'Blood in the stool', yes('bloodInStool')),
  rule('green-vomit', 'Stool and tummy', P, 'Green-coloured vomit', yes('greenVomit')),
  rule('tummy-swelling', 'Stool and tummy', R, 'Unusual swelling of the tummy', yes('tummySwelling')),
  rule('pale-stool', 'Stool and tummy', R, 'Unusually pale stool', yes('paleStool')),
  rule('constipation', 'Stool and tummy', R, 'Constipation', yes('constipation')),
  // Breathing and colour
  rule('chest-indrawing', 'Breathing and colour', P, 'Chest sinking in beneath the ribs', yes('chestIndrawing')),
  rule('grunting', 'Breathing and colour', P, 'Grunting while breathing', yes('grunting')),
  rule('breathing-pauses', 'Breathing and colour', P, 'Episodes of stopped breathing', yes('breathingPauses')),
  rule('cannot-breathe', 'Breathing and colour', P, 'Not able to breathe or struggling to breathe', yes('cannotBreathe')),
  rule('blue-lips', 'Breathing and colour', P, 'Blue lips or tongue', yes('blueLips')),
  rule('fast-breathing', 'Breathing and colour', P, 'Unusually fast breathing', yes('fastBreathing')),
  rule('pale', 'Breathing and colour', R, 'Unusually pale appearance', yes('pale')),
  // Jaundice
  rule('yellow-palms', 'Jaundice', P, 'Yellow palms or soles', yes('yellowPalmsSoles')),
  rule('jaundice-day1', 'Jaundice', P, 'Yellow skin or eyes in the first 24 hours', (f, c) => f.signs.jaundice === 'yes' && c.day <= 1),
  rule('jaundice-prolonged', 'Jaundice', R, 'Yellow skin or eyes after day 14', (f, c) => f.signs.jaundice === 'yes' && c.day > 14),
  rule('jaundice', 'Jaundice', R, 'Yellow skin or eyes reported', (f, c) => f.signs.jaundice === 'yes' && c.day > 1 && c.day <= 14),
  // Alertness, movement and convulsions
  rule('convulsions', 'Alertness and movement', P, 'Convulsions or fits', yes('convulsions')),
  rule('unresponsive', 'Alertness and movement', P, 'Not responding even when stimulated', yes('unresponsive')),
  rule('no-movement', 'Alertness and movement', P, 'Moves only when touched or stimulated', yes('movesOnlyWhenStimulated')),
  rule('sleepy', 'Alertness and movement', R, 'Unusually sleepy', yes('unusuallySleepy')),
  rule('floppy', 'Alertness and movement', R, 'Body feels unusually floppy', yes('floppy')),
  rule('hoarse-cry', 'Alertness and movement', R, 'Hoarse cry', yes('hoarseCry')),
  // The caregiver's own alarm: someone who says it is an emergency is never asked to wait for a review.
  rule('urgent-help', 'Caregiver concerns', P, 'Caregiver asked for urgent help', yes('urgentHelp')),
  // Umbilical cord
  rule('cord-spreading', 'Umbilical cord', P, 'Cord redness spreading to the skin', yes('cordRednessSpreading')),
  rule('cord-pus', 'Umbilical cord', R, 'Pus from the cord area', yes('cordPus')),
  rule('cord-redness', 'Umbilical cord', R, 'Redness around the cord', (f) => f.signs.cordRedness === 'yes' && f.signs.cordRednessSpreading !== 'yes'),
  rule('cord-substance', 'Umbilical cord', R, 'Substance applied to the cord', yes('substanceOnCord')),
  // Skin
  rule('pustules', 'Skin', R, 'Pus-filled spots on the skin', yes('skinPustules')),
  // Weight and growth
  rule('weight-below-birth', 'Weight and growth', R, 'Weight below birth weight after day 14', (f, c) => f.weightKg !== null && !!c.birthWeight && c.weightAgeDays !== undefined && c.weightAgeDays >= 14 && f.weightKg < c.birthWeight),
  // Vaccination
  rule('vaccine-birth', 'Vaccination', R, 'Birth vaccinations not yet given', (f, c) => !!c.vaccinesDue?.birth && f.vaccination.birth === 'no'),
  rule('vaccine-six-week', 'Vaccination', R, 'Six-week vaccinations not yet given', (f, c) => !!c.vaccinesDue?.sixWeek && f.vaccination.sixWeek === 'no'),
];

const RANK: Record<CardPriority, number> = { Routine: 0, 'Review Needed': 1, 'Priority Review': 2 };
const worse = (a: CardPriority, b: CardPriority) => (RANK[a] >= RANK[b] ? a : b);

export function evaluateTriage(facts: Facts, context: TriageContext) {
  const matched = TRIAGE_RULES.filter((r) => r.when(facts, context)).sort((a, b) => RANK[b.level] - RANK[a.level]);
  return { priority: matched.reduce<CardPriority>((p, r) => worse(p, r.level), 'Routine'), matched };
}

/** Final category for a Svara card. Rules can only raise it: any topic the caregiver flagged as a concern, a worry they
 * raised, or answers that could not be read keep the card at Review Needed even when no rule matched. */
export function triageCard(card: CareCard, facts: Facts | null, context: TriageContext): CareCard {
  const concern = card.topics.some((t) => t.status !== 'Normal');
  if (!facts) return { ...card, priority: worse(card.priority, 'Review Needed'), priorityReason: 'Answers could not be checked against the triage rules', rules: [] };
  const { priority, matched } = evaluateTriage(facts, context);
  const final = worse(priority, concern ? 'Review Needed' : 'Routine');
  const labels = matched.map((r) => r.label);
  const reason = labels.length ? labels.join('; ') : concern ? 'Caregiver reported a concern outside the fixed rules' : 'All discussed topics within the routine limits';
  const vaccination = { ...(facts.vaccination.birth === 'yes' ? { birth: true } : {}), ...(facts.vaccination.sixWeek === 'yes' ? { sixWeek: true } : {}) };
  return {
    ...card, priority: final, priorityReason: reason.slice(0, 300), rules: labels.slice(0, 8).map((l) => l.slice(0, 90)),
    ...(facts.weightKg !== null ? { weightKg: facts.weightKg } : {}),
    ...(facts.weightKg !== null && facts.weightDate ? { weightDate: facts.weightDate } : {}),
    ...(Object.keys(vaccination).length ? { vaccination } : {}),
  };
}

/** Instruction for the extractor: facts only, never a category. */
export const FACTS_PROMPT = `Also extract "facts" from what the caregiver said. Never guess: use null or "unknown" when something was not clearly stated. temperatureC = the measured temperature as a number in Celsius (convert Fahrenheit), else null. feeds24h = number of feeds in the last 24 hours, else null. wetDiapers24h = number of wet diapers in the last 24 hours, else null. weightKg = the baby's stated weight in kilograms (convert grams), else null. weightDate = the date that weight was measured as YYYY-MM-DD, only if the caregiver said when (work out "today", "yesterday" or a weekday from the given today date), else null. signs = for each key, "yes" only if the caregiver clearly reported it now, "no" if they clearly said it is not happening, "unknown" if it was not discussed: ${(Object.entries(SIGNS) as [Sign, string][]).map(([k, d]) => `${k} (${d})`).join('; ')}. vaccination = {"birth": "yes" if the caregiver said the birth vaccinations were given, "no" if they said not yet, else "unknown"; "sixWeek": the same for the six-week vaccinations}.`;
