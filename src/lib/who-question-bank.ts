/** Svara question bank: parent-friendly adaptations of WHO newborn assessment indicators, as supplied by the team.
 * Observation collection and danger-sign screening only, never diagnosis. Browser-safe.
 * `key` identifies what a question asks, so overlapping questions are asked once per check-in.
 * `ifYes` names the question this one follows up; it is asked only after a "yes" to that question. */
export type BankQuestion = { key: string; text: string; ifYes?: string };
export type BankSection = { id: string; title: string; topic: string; match: RegExp; questions: BankQuestion[] };

const q = (key: string, text: string, ifYes?: string): BankQuestion => (ifYes ? { key, text, ifYes } : { key, text });

export const WHO_BANK: BankSection[] = [
  { id: 'jaundice', title: 'Jaundice / Hyperbilirubinemia', topic: 'Skin and eye colour', match: /jaundice|hyperbilirubin|cholestasis/i, questions: [
    q('yellow', "Have you noticed any yellow colour in your baby's skin or eyes?"),
    q('yellow-onset', 'When did you first notice the yellow colour?', 'yellow'),
    q('yellow-palms', "Have the palms of your baby's hands or soles of their feet become yellow?"),
    q('dark-urine', "Has your baby's urine become unusually dark?"),
    q('pale-stool', "Has your baby's stool become unusually pale?"),
    q('yellow-still', 'Is the yellow colour still present since you last noticed it?', 'yellow'),
  ] },
  { id: 'infection', title: 'Sepsis / Infection / Pneumonia', topic: 'Temperature and activity', match: /sepsis|pneumonia|meningitis|herpes|hsv|syphilis|tetanus|rsv|syncytial|urinary|uti|infection/i, questions: [
    q('hot-cold', 'Has your baby felt unusually hot or cold?'),
    q('temp-reading', "If you measured your baby's temperature, what was the reading?"),
    q('feeding-well', 'Has your baby stopped feeding well?'),
    q('moves-only-touched', 'Does your baby move only when touched or stimulated?'),
    q('pustules', "Have you noticed any pus-filled spots on your baby's skin?"),
    q('fast-breathing', 'Have you noticed your baby breathing unusually fast?'),
  ] },
  { id: 'respiratory', title: 'Respiratory Conditions / Apnea / BPD', topic: 'Breathing', match: /respiratory|apnea|pneumonia|dysplasia|bpd|heart|rsv|syncytial/i, questions: [
    q('fast-breathing', 'Is your baby breathing unusually fast?'),
    q('chest-indrawing', "Does your baby's chest sink inward beneath the ribs when breathing?"),
    q('grunting', 'Have you noticed your baby making grunting sounds while breathing?'),
    q('apnea', 'Has your baby had any episodes of stopped breathing?'),
    q('blue-lips', "Have your baby's lips or tongue appeared blue?"),
  ] },
  { id: 'feeding', title: 'Hypoglycemia / Dehydration / Feeding Concerns', topic: 'Feeding and wet diapers', match: /hypoglycemia|dehydration|hypocalcemia|polycythemia/i, questions: [
    q('feed-count', 'How many times has your baby fed during the last 24 hours?'),
    q('feeding-difficulty', 'Is your baby having difficulty feeding?'),
    q('stopped-feeding', 'Has your baby stopped feeding completely?'),
    q('wet-diapers', 'How many wet diapers has your baby had during the last 24 hours?'),
    q('sleepy', 'Has your baby been unusually sleepy?'),
    q('convulsions', 'Have you noticed any episodes of convulsions?'),
  ] },
  { id: 'hypothermia', title: 'Hypothermia', topic: 'Warmth', match: /hypothermia/i, questions: [
    q('hot-cold', 'Has your baby felt unusually cold?'),
    q('temp-reading', "Have you measured your baby's temperature? If yes, what was the reading?"),
    q('warm-clothing', 'Are you keeping your baby warm with appropriate clothing?'),
    q('skin-to-skin', 'If your baby is small or premature, are you providing skin-to-skin contact as advised by your care team?'),
  ] },
  { id: 'neuro', title: 'Seizures / Encephalopathy / IVH', topic: 'Movements and responsiveness', match: /seizure|encephalopathy|hemorrhage|ivh|meningitis|tetanus|hypocalcemia/i, questions: [
    q('convulsions', 'Has your baby experienced any convulsions or fits?'),
    q('moves-independently', 'Is your baby moving independently without being touched?'),
    q('moves-only-touched', 'Does your baby move only when touched or stimulated?'),
    q('unresponsive', 'Has your baby stopped responding even when stimulated?'),
  ] },
  { id: 'anemia-heart', title: 'Anemia / Congenital Heart Conditions', topic: 'Colour and feeding effort', match: /anemia|polycythemia|heart/i, questions: [
    q('pale', 'Has your baby appeared unusually pale?'),
    q('blue-lips', "Have your baby's lips or tongue appeared blue?"),
    q('feeding-difficulty', 'Has your baby developed difficulty feeding?'),
    q('fast-breathing', 'Have you noticed unusually fast breathing?'),
  ] },
  { id: 'cord', title: 'Omphalitis / Umbilical Cord Issues', topic: 'Umbilical cord', match: /omphalitis|umbilical|cord/i, questions: [
    q('cord-redness', "Have you noticed any redness around your baby's umbilical cord?"),
    q('cord-spread', 'Has the redness spread to the surrounding skin?', 'cord-redness'),
    q('cord-pus', 'Have you noticed any pus coming from the cord area?'),
    q('cord-clean', 'Are you keeping the umbilical cord clean and dry?'),
    q('cord-ointment', 'Have you applied any ointment or other substance to the cord?'),
  ] },
  { id: 'eyes', title: 'Eye Conditions / Conjunctivitis / ROP', topic: 'Eyes', match: /conjunctivitis|retinopathy|rop/i, questions: [
    q('eye-exam', 'Has your baby undergone the recommended eye examination?'),
    q('vision-assessment', "Has your baby's recommended vision assessment been completed?"),
  ] },
  { id: 'thrush', title: 'Oral Thrush (Candidiasis)', topic: 'Mouth and feeding comfort', match: /candidiasis|thrush/i, questions: [
    q('feeding-difficulty', 'Is your baby experiencing difficulty feeding?'),
  ] },
  { id: 'abdomen', title: 'Abdominal Distension / NEC', topic: 'Tummy and stools', match: /enterocolitis|nec/i, questions: [
    q('tummy-swelling', "Have you noticed any unusual swelling of your baby's tummy?"),
    q('tummy-increasing', "Has your baby's tummy become increasingly swollen?", 'tummy-swelling'),
    q('feed-intolerance', 'Has your baby been unable to tolerate feeds?'),
    q('green-vomit', 'Has your baby vomited green-coloured fluid?'),
    q('blood-stool', "Have you noticed any blood in your baby's stool?"),
    q('sleepy', 'Has your baby become unusually sleepy or unresponsive?'),
  ] },
  { id: 'thyroid', title: 'Congenital Hypothyroidism', topic: 'Alertness and tone', match: /hypothyroidism/i, questions: [
    q('sleepy', 'Has your baby been sleeping excessively?'),
    q('feeding-well', 'Has your baby been feeding poorly?'),
    q('floppy', "Have you noticed that your baby's body feels unusually floppy?"),
    q('hoarse-cry', "Has your baby's cry become hoarse?"),
    q('constipation', 'Has your baby experienced constipation?'),
    q('yellow', 'Has your baby continued to have yellow skin or eyes?'),
    q('hot-cold', 'Has your baby felt unusually cold?'),
  ] },
];

/** First wording of each question key across the bank. */
const BY_KEY = new Map<string, BankQuestion>();
for (const s of WHO_BANK) for (const x of s.questions) if (!BY_KEY.has(x.key)) BY_KEY.set(x.key, x);
const WEIGHT = q('weight', "What is your baby's most recent weight, and on which date was it measured?");
BY_KEY.set(WEIGHT.key, WEIGHT);
const pick = (...keys: string[]) => keys.map((k) => BY_KEY.get(k)).filter((x): x is BankQuestion => !!x);

/** Universal danger-sign screening, asked in every check-in. Jaundice in the first 24 hours is asked on day 1 only. */
export function dangerSignQuestions(day: number): BankQuestion[] {
  return pick('feeding-well', 'convulsions', 'fast-breathing', 'chest-indrawing', 'moves-independently', 'hot-cold', 'temp-reading', ...(day <= 1 ? ['yellow'] : []), 'yellow-palms');
}

/** The short daily check-in asks about every universal danger sign in one question, then asks which one only after a yes. */
export function dangerScreen(day: number): BankQuestion[] {
  const signs = ['had fits', 'been breathing very fast or with the chest pulling in', 'stopped feeding well', 'moved only when touched', 'felt very hot or cold', ...(day <= 1 ? ['had yellow skin or eyes'] : []), 'had yellow palms or soles'];
  return [
    q('danger-screen', `A quick safety check. Has your baby ${signs.slice(0, -1).join(', ')}, or ${signs.at(-1)}?`),
    q('danger-detail', 'Which of these did you notice, and when did it start?', 'danger-screen'),
  ];
}

/** Which bank questions belong to a Care Plan day topic. Order matters only within a topic. */
const TOPIC_MAP: { match: RegExp; keys: string[] }[] = [
  { match: /feed/i, keys: ['feed-count', 'feeding-difficulty', 'stopped-feeding'] },
  { match: /urine|elimination/i, keys: ['wet-diapers', 'dark-urine'] },
  { match: /stool|elimination/i, keys: ['pale-stool', 'blood-stool', 'constipation'] },
  { match: /jaundice/i, keys: ['yellow', 'yellow-onset', 'yellow-palms', 'dark-urine', 'pale-stool', 'yellow-still'] },
  { match: /temperature/i, keys: ['hot-cold', 'temp-reading', 'warm-clothing'] },
  { match: /breathing/i, keys: ['fast-breathing', 'chest-indrawing', 'grunting', 'apnea', 'blue-lips'] },
  { match: /alert|responsive|activity|behaviour|(?<!safe )sleep(?! practice)/i, keys: ['sleepy', 'moves-independently', 'moves-only-touched'] },
  { match: /umbilical|cord/i, keys: ['cord-redness', 'cord-spread', 'cord-pus', 'cord-clean', 'cord-ointment'] },
  { match: /skin/i, keys: ['pustules'] },
  { match: /vomit/i, keys: ['green-vomit', 'feed-intolerance'] },
  { match: /weight|growth/i, keys: ['weight'] },
];
/** Parts of a day topic the bank does not cover; the original protocol question is kept for them. */
const NON_CLINICAL = /safe sleep|follow-up|review|appointment|immunisation|care |caregiver|support|confidence|concern|development|interaction|overall|comfort|crying|settling|relationship|task|continuity|general|symptom|well-being|prescribed|outstanding/i;

export function topicBankQuestions(topic: string): { questions: BankQuestion[]; keepOriginal: boolean } {
  if (/safe sleep/i.test(topic)) return { questions: [], keepOriginal: true };
  const keys = [...new Set(TOPIC_MAP.filter((m) => m.match.test(topic)).flatMap((m) => m.keys))];
  const questions = pick(...keys);
  return { questions, keepOriginal: !questions.length || NON_CLINICAL.test(`${topic} `) };
}

/** Removes questions already asked in this check-in, and follow-ups whose lead question is not in the same group. */
export function takeNew(questions: readonly BankQuestion[], asked: Set<string>): BankQuestion[] {
  const out: BankQuestion[] = [];
  for (const x of questions) {
    if (asked.has(x.key)) continue;
    if (x.ifYes && !out.some((p) => p.key === x.ifYes)) continue;
    asked.add(x.key); out.push(x);
  }
  return out;
}
