/** Weight-for-age reference, birth to 42 days, kept locally (source: WHO Child Growth Standards, birth to 13 weeks).
 * Values are the weekly figures supplied by the team and are provisional until verified against the official WHO tables.
 * They are drawn as reference curves only: no z-score is calculated from values between the weekly points. Browser-safe. */
export const SD_KEYS = ['-3 SD', '-2 SD', '-1 SD', 'Median', '+1 SD', '+2 SD', '+3 SD'] as const;
export type GrowthRow = { day: number; values: [number, number, number, number, number, number, number] };
export const WHO_WEIGHT: Record<'boys' | 'girls', GrowthRow[]> = {
  boys: [
    { day: 0, values: [2.1, 2.5, 2.9, 3.3, 3.9, 4.4, 5.0] }, { day: 7, values: [2.2, 2.6, 3.0, 3.5, 4.0, 4.6, 5.3] },
    { day: 14, values: [2.4, 2.8, 3.2, 3.8, 4.3, 4.9, 5.6] }, { day: 21, values: [2.6, 3.1, 3.5, 4.1, 4.7, 5.3, 6.0] },
    { day: 28, values: [2.9, 3.3, 3.8, 4.4, 5.0, 5.7, 6.4] }, { day: 35, values: [3.1, 3.5, 4.1, 4.7, 5.3, 6.0, 6.8] },
    { day: 42, values: [3.3, 3.8, 4.3, 4.9, 5.6, 6.3, 7.2] },
  ],
  girls: [
    { day: 0, values: [2.0, 2.4, 2.8, 3.2, 3.7, 4.2, 4.8] }, { day: 7, values: [2.1, 2.5, 2.9, 3.3, 3.9, 4.4, 5.1] },
    { day: 14, values: [2.3, 2.7, 3.1, 3.6, 4.1, 4.7, 5.4] }, { day: 21, values: [2.5, 2.9, 3.3, 3.8, 4.4, 5.0, 5.7] },
    { day: 28, values: [2.7, 3.1, 3.6, 4.1, 4.7, 5.4, 6.1] }, { day: 35, values: [2.9, 3.3, 3.8, 4.3, 5.0, 5.7, 6.5] },
    { day: 42, values: [3.0, 3.5, 4.0, 4.6, 5.2, 6.0, 6.8] },
  ],
};
export type GrowthSex = 'boys' | 'girls';
/** The reference set follows the baby's recorded sex; "Other" has no set of its own, so the viewer chooses one. */
export const referenceSex = (sex: unknown): GrowthSex | null => (sex === 'Male' ? 'boys' : sex === 'Female' ? 'girls' : null);
/** Age in whole days in India time: the date of birth is day 0. */
export function ageInDays(dob: string, date: string) {
  const d = (v: string) => Math.floor((new Date(`${v.slice(0, 10)}T00:00:00+05:30`).getTime() + 5.5 * 3600000) / 86400000);
  const n = d(date) - d(dob);
  return Number.isFinite(n) ? n : NaN;
}
/** India calendar date (YYYY-MM-DD) of a timestamp. */
export const indiaDate = (iso: string | number) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
/** The published weekly reference point closest to an age; never an interpolated value. */
export function nearestReference(sex: GrowthSex, day: number): GrowthRow {
  const rows = WHO_WEIGHT[sex];
  return rows.reduce((best, r) => (Math.abs(r.day - day) < Math.abs(best.day - day) ? r : best), rows[0]!);
}
export type WeightPoint = { date: string; day: number; kg: number; source: 'Birth' | 'Svara check-in' | 'Care team' };
/** Recorded weights only, oldest first, one per date and source; nothing is filled in between. */
export function weightPoints(input: { dob: string; birthWeight?: number | undefined; checkins: { date: string; kg: number }[]; log: { date: string; kg: number }[] }): WeightPoint[] {
  const raw: Omit<WeightPoint, 'day'>[] = [
    ...(input.dob && input.birthWeight && input.birthWeight > 0 ? [{ date: input.dob, kg: input.birthWeight, source: 'Birth' as const }] : []),
    ...input.checkins.map((c) => ({ ...c, source: 'Svara check-in' as const })),
    ...input.log.map((c) => ({ ...c, source: 'Care team' as const })),
  ];
  const seen = new Set<string>();
  return raw.map((p) => ({ ...p, date: p.date.slice(0, 10), day: ageInDays(input.dob, p.date) }))
    .filter((p) => Number.isFinite(p.day) && p.day >= 0 && p.kg > 0 && !seen.has(`${p.date}|${p.source}`) && !!seen.add(`${p.date}|${p.source}`))
    .sort((a, b) => a.day - b.day);
}
