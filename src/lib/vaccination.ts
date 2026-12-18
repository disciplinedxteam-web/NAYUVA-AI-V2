/** India Universal Immunization Programme doses from birth to Day 42, and when Svara asks about them. Browser-safe. */
export const VACCINES = [
  { id: 'bcg', name: 'BCG', group: 'birth' },
  { id: 'hepb-birth', name: 'Hepatitis B — Birth Dose', group: 'birth' },
  { id: 'opv-0', name: 'OPV-0 (Oral Polio Vaccine)', group: 'birth' },
  { id: 'opv-1', name: 'OPV-1 (Oral Polio Vaccine)', group: 'sixWeek' },
  { id: 'penta-1', name: 'Pentavalent-1', group: 'sixWeek' },
  { id: 'rvv-1', name: 'RVV-1 (Rotavirus Vaccine)', group: 'sixWeek' },
  { id: 'fipv-1', name: 'fIPV-1 (Fractional Inactivated Polio Vaccine)', group: 'sixWeek' },
  { id: 'pcv-1', name: 'PCV-1 (Pneumococcal Conjugate Vaccine)', group: 'sixWeek' },
] as const;
export type VaccineId = (typeof VACCINES)[number]['id'];
export type VaccineGroup = 'birth' | 'sixWeek';
export const VACCINE_IDS = VACCINES.map((v) => v.id) as [VaccineId, ...VaccineId[]];
export const VACCINE_GROUPS: Record<VaccineGroup, { label: string; dueDay: number }> = {
  birth: { label: 'Day 0 — Birth', dueDay: 1 },
  sixWeek: { label: 'Day 42 — 6 weeks', dueDay: 42 },
};
/** What the caregiver has already confirmed in an earlier check-in. */
export type Vaccinated = { birth?: boolean | undefined; sixWeek?: boolean | undefined };

const join = (n: string[]) => (n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n.at(-1)}` : n[0] ?? '');
/** Plans saved before the checklist existed follow the full schedule. */
export const selectedVaccines = (selected: readonly string[] | undefined) => VACCINES.filter((v) => !selected || selected.includes(v.id));
const names = (selected: readonly string[] | undefined, group: VaccineGroup) => selectedVaccines(selected).filter((v) => v.group === group).map((v) => v.name.replace(/\s*\(.*\)$/, ''));

/** Which groups are due (and not yet confirmed) on this day of the check-in schedule. */
export function vaccinesDue(selected: readonly string[] | undefined, day: number, done: Vaccinated = {}) {
  return {
    birth: names(selected, 'birth').length > 0 && !done.birth,
    sixWeek: names(selected, 'sixWeek').length > 0 && !done.sixWeek && day >= VACCINE_GROUPS.sixWeek.dueDay,
    sixWeekReminder: names(selected, 'sixWeek').length > 0 && !done.sixWeek && day === VACCINE_GROUPS.sixWeek.dueDay - 1,
  };
}

/** Mandatory vaccination questions, separate from the question bank. Birth doses are asked from the first check-in
 * and every day until confirmed; Day 42 doses get a reminder the day before, then a daily follow-up until confirmed. */
export function vaccinationQuestions(selected: readonly string[] | undefined, day: number, done: Vaccinated = {}): string[] {
  const due = vaccinesDue(selected, day, done), out: string[] = [];
  if (due.birth) out.push(`Has your baby received the birth vaccinations: ${join(names(selected, 'birth'))}?`);
  if (due.sixWeekReminder) out.push(`A reminder: tomorrow, on day 42, your baby is due for the six-week vaccinations: ${join(names(selected, 'sixWeek'))}. Will you be able to take your baby for them?`);
  if (due.sixWeek) out.push(`Your baby's six-week vaccinations were due on day 42: ${join(names(selected, 'sixWeek'))}. Has your baby received them?`);
  return out;
}
