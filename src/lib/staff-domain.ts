// Browser-safe rules for the four roles. Server handlers apply these again; UI access is never authorization.
export type StaffRole = 'doctor' | 'nurse' | 'admin';
export type ClinicalRole = 'doctor' | 'nurse';
export type TriageStatus = 'pending' | 'safe' | 'escalated';
export type TriageDecision = 'safe' | 'escalate';
export const staffRoles = ['doctor', 'nurse', 'admin'] as const;
export const staffRoleLabel: Record<StaffRole, string> = { doctor: 'Doctor', nurse: 'Nurse', admin: 'Hospital Admin' };

/** Doctors and nurses share the care-team capability; admins get their own, so they never reach patient records. */
export function sessionRoleFor(role: StaffRole) { return role === 'admin' ? 'admin' : 'care-team'; }

/** Care Plans are created, edited and deleted by nurses only. */
export function canManageCarePlan(role: StaffRole | null | undefined) { return role === 'nurse'; }

/** A doctor reaches only babies assigned to them; nurses reach every baby; a caregiver only their own; admins none. */
export function canAccessBaby(who: { role: string; staffRole?: StaffRole | null | undefined; staffId?: string | null | undefined; caregiverProfileId?: string | null | undefined }, baby: { id: string; assignedDoctorId: string | null }) {
  if (who.role === 'caregiver') return who.caregiverProfileId === baby.id;
  if (who.role !== 'care-team') return false;
  if (who.staffRole === 'nurse') return true;
  return who.staffRole === 'doctor' && !!who.staffId && baby.assignedDoctorId === who.staffId;
}

/** Whether a check-in still waits on this role: nurses triage first, doctors see only what was escalated. */
export function cardAwaiting(card: { triage_status: string; reviewed: boolean }, role: 'nurse' | 'doctor' | 'caregiver') {
  if (role === 'nurse') return card.triage_status === 'pending';
  if (role === 'doctor') return card.triage_status === 'escalated' && !card.reviewed;
  return !card.reviewed;
}

/** The nurse's decision. "Safe" closes the check-in; "escalate" sends it to the baby's assigned doctor and nobody else. */
export function triagePatch(decision: TriageDecision, nurseId: string, assignedDoctorId: string | null, now: string, note: string) {
  if (decision === 'safe') return { triage_status: 'safe' as const, reviewed: true, review_note: note, triaged_by: nurseId, triaged_at: now, reviewed_by: nurseId, escalated_to: null };
  if (!assignedDoctorId) throw new Error('Assign a doctor to this baby in the Care Plan before escalating.');
  return { triage_status: 'escalated' as const, reviewed: false, review_note: note, triaged_by: nurseId, triaged_at: now, reviewed_by: null, escalated_to: assignedDoctorId };
}

export type DoctorStatus = 'On track' | 'Behind' | 'Needs attention' | 'No escalations yet';
export function doctorStatus(reviewed: number, received: number): DoctorStatus {
  if (!received) return 'No escalations yet';
  return reviewed / received >= .8 ? 'On track' : reviewed / received >= .5 ? 'Behind' : 'Needs attention';
}
export type NurseStatus = 'Active' | 'Quiet' | 'Inactive' | 'No activity yet';
export function nurseStatus(lastActive: string | null, now: number): NurseStatus {
  if (!lastActive) return 'No activity yet';
  const days = (now - Date.parse(lastActive)) / 86400000;
  return days <= 3 ? 'Active' : days <= 7 ? 'Quiet' : 'Inactive';
}

type Staff = { id: string; name: string; role: string; title: string; phone: string; active: boolean; created_at: string };
type Audit = { staff_id: string | null; action: string; created_at: string };
/** Staff workload for the admin, built from counts only: no baby or caregiver detail ever enters this summary. */
export function summarizeStaff(input: { staff: Staff[]; audit: Audit[]; cards: { triage_status: string; triaged_by: string | null; escalated_to: string | null; reviewed: boolean }[]; babies: { id: string; assigned_doctor_id: string | null }[]; appointments: { baby_id: string; status: string }[]; notes: { baby_id: string }[]; now: number }) {
  const { staff, audit, cards, babies, appointments, notes, now } = input; const since = now - 14 * 86400000;
  const activity = (id: string) => { const mine = audit.filter(a => a.staff_id === id); return { lastActive: mine.map(a => a.created_at).sort().at(-1) ?? null, actions14: mine.filter(a => Date.parse(a.created_at) >= since).length, count: (action: string) => mine.filter(a => a.action === action).length }; };
  const doctors = staff.filter(s => s.role === 'doctor').map(s => { const a = activity(s.id); const own = new Set(babies.filter(b => b.assigned_doctor_id === s.id).map(b => b.id)); const esc = cards.filter(c => c.triage_status === 'escalated' && c.escalated_to === s.id); const reviewed = esc.filter(c => c.reviewed).length;
    return { ...s, assigned: own.size, escalations: esc.length, reviewed, waiting: esc.length - reviewed, rate: esc.length ? Math.round(reviewed / esc.length * 100) : null, visits: appointments.filter(x => own.has(x.baby_id) && x.status === 'Completed').length, documents: notes.filter(x => own.has(x.baby_id)).length, lastActive: a.lastActive, actions14: a.actions14, status: doctorStatus(reviewed, esc.length) }; });
  const allTriaged = cards.filter(c => c.triage_status !== 'pending').length;
  const nurses = staff.filter(s => s.role === 'nurse').map(s => { const a = activity(s.id); const mine = cards.filter(c => c.triaged_by === s.id); const escalated = mine.filter(c => c.triage_status === 'escalated').length;
    return { ...s, triaged: mine.length, safe: mine.length - escalated, escalated, share: allTriaged ? Math.round(mine.length / allTriaged * 100) : null, carePlans: a.count('Created a Care Plan'), appointments: a.count('Scheduled an appointment'), lastActive: a.lastActive, actions14: a.actions14, status: nurseStatus(a.lastActive, now) }; });
  const day = now - 86400000, week = now - 7 * 86400000;
  return { doctors, nurses, totals: { doctors: doctors.length, nurses: nurses.length, awaitingTriage: cards.filter(c => c.triage_status === 'pending').length, awaitingDoctor: cards.filter(c => c.triage_status === 'escalated' && !c.reviewed).length, triaged: allTriaged, actionsToday: audit.filter(a => Date.parse(a.created_at) >= day).length, actionsWeek: audit.filter(a => Date.parse(a.created_at) >= week).length } };
}

/** The doctor assigned to a baby, for labels and documents. */
export function doctorName(data: { doctors: { id: string; name: string }[]; babies: { id: string; assigned_doctor_id: string | null }[] }, babyId?: string | null) {
  const baby = data.babies.find(b => b.id === babyId);
  return data.doctors.find(d => d.id === baby?.assigned_doctor_id)?.name ?? 'Care Team';
}

/** Doctors work in two queues only. An escalated check-in keeps its Priority; anything else a nurse escalates is for review. */
export const doctorQueues = ['Priority Review', 'Review Needed'] as const;
export function doctorQueue(priority: string): (typeof doctorQueues)[number] { return priority === 'Priority Review' ? 'Priority Review' : 'Review Needed'; }
