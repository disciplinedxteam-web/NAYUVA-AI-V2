/** Automatic reminders shown in the dashboard bell. They are worked out from the Care Plan schedule, the submitted
 * check-ins and the appointments each role is already allowed to see, so nothing is stored and nothing can go stale.
 * Browser-safe. A missed check-in or visit is an activity fact, never a clinical judgement. */
import { scheduleHours, type CarePlan } from './care-domain';
import { scheduledWindow } from './taal-domain';
import { doctorQueue } from './staff-domain';
import { isEmergencyCard } from './emergency';

export type ReminderTone = 'missed' | 'due' | 'info';
export type Reminder = { id: string; tone: ReminderTone; title: string; text: string; when: string; section: 'svara' | 'milan' | 'taal' | 'updates' };
type Plan = Pick<CarePlan, 'frequency' | 'customInterval' | 'checkinTime'>;
export type ReminderBaby = { id: string; baby_name: string; caregiver_name: string; plan: unknown; updated_at: string };
export type ReminderCard = { id: string; baby_id: string; created_at: string; scheduled_for: string | null; priority?: string; awaiting?: boolean; scoring_result?: unknown };
export type ReminderAppointment = { id: string; baby_id: string; starts_at: string; ends_at: string | null; status: string; reason: string; location: unknown };

const HOUR = 3600000, DAY = 24 * HOUR;
/** A check-in slot counts as missed for staff only once it is this old; before that it is simply due. */
export const MISSED_AFTER = 6 * HOUR;
const tz = { timeZone: 'Asia/Kolkata' } as const;
const dateOf = (ms: number) => new Date(ms).toLocaleDateString('en-CA', tz);
const dayLabel = (ms: number) => new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...tz });
const timeLabel = (ms: number) => new Date(ms).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', ...tz });
const closed = (status: string) => status === 'Completed' || status === 'Cancelled';
const mode = (a: ReminderAppointment) => ((a.location ?? {}) as Record<string, unknown>)['mode'] === 'online' ? 'online' : 'in-person';
const endOf = (a: ReminderAppointment) => Date.parse(a.ends_at ?? '') || Date.parse(a.starts_at) + HOUR / 2;

/** Scheduled check-in slots of the last `days` days with whether a check-in was submitted for each. */
export function checkinSlots(baby: ReminderBaby, cards: readonly ReminderCard[], now: number, days = 3) {
  const plan = baby.plan as Plan;
  if (!plan?.checkinTime || !plan.frequency) return [];
  const interval = scheduleHours(plan.frequency, plan.customInterval) * HOUR;
  const mine = cards.filter((c) => c.baby_id === baby.id);
  return scheduledWindow(plan, baby.updated_at, now, days).map((slot) => ({
    slot,
    done: mine.some((c) => (c.scheduled_for ? Date.parse(c.scheduled_for) === slot : false) || (Date.parse(c.created_at) >= slot && Date.parse(c.created_at) < slot + interval)),
  }));
}

function appointmentReminders(a: ReminderAppointment, baby: ReminderBaby, now: number, viewer: 'caregiver' | 'staff', doctor: string): Reminder[] {
  if (closed(a.status)) return [];
  const start = Date.parse(a.starts_at), end = endOf(a), when = `${dayLabel(start)} at ${timeLabel(start)}`;
  const first = baby.baby_name.split(' ')[0] ?? baby.baby_name;
  if (end < now) {
    if (end < now - 7 * DAY) return [];
    return [{ id: `appt-missed-${a.id}`, tone: 'missed', section: 'milan', when: a.starts_at, title: viewer === 'caregiver' ? 'You missed an appointment' : `Missed appointment · ${baby.baby_name}`,
      text: viewer === 'caregiver' ? `${first}'s ${a.reason.toLowerCase()} on ${when} was missed. Please ask for a new time in Milan so the follow-up is not delayed.` : `The ${mode(a)} ${a.reason.toLowerCase()} on ${when} was not marked completed. Follow up with ${baby.caregiver_name}.` }];
  }
  if (viewer === 'staff' && a.status === 'Reschedule requested') return [{ id: `appt-resched-${a.id}`, tone: 'due', section: 'milan', when: a.starts_at, title: `Reschedule request · ${baby.baby_name}`, text: `${baby.caregiver_name} asked to move the ${a.reason.toLowerCase()} on ${when}. Approve or decline it in Milan.` }];
  const today = dateOf(now), date = dateOf(start), tomorrow = dateOf(now + DAY);
  if (date !== today && date !== tomorrow) return [];
  const label = date === today ? 'today' : 'tomorrow';
  return [{ id: `appt-${label}-${a.id}`, tone: 'info', section: 'milan', when: a.starts_at, title: viewer === 'caregiver' ? `Appointment ${label}` : `Appointment ${label} · ${baby.baby_name}`,
    text: viewer === 'caregiver' ? `${first} has an ${mode(a)} ${a.reason.toLowerCase()} ${label} at ${timeLabel(start)} with ${doctor}.${a.status === 'Confirmed' ? '' : ' Please confirm it in Milan.'}` : `${mode(a) === 'online' ? 'Online' : 'In-person'} ${a.reason.toLowerCase()} ${label} at ${timeLabel(start)} with ${baby.caregiver_name}.` }];
}

const ORDER: Record<ReminderTone, number> = { missed: 0, due: 1, info: 2 };
const sorted = (list: Reminder[]) => list.sort((a, b) => ORDER[a.tone] - ORDER[b.tone] || b.when.localeCompare(a.when)).slice(0, 20);

/** A family's reminders: today's check-in while it is pending, the previous one if it was missed, an appointment the
 * day before and on the day, and a follow-up when an appointment was missed. */
export function caregiverReminders(input: { baby: ReminderBaby; cards: readonly ReminderCard[]; appointments: readonly ReminderAppointment[]; doctor: string; now: number }): Reminder[] {
  const { baby, cards, appointments, doctor, now } = input, out: Reminder[] = [];
  const first = baby.baby_name.split(' ')[0] ?? baby.baby_name;
  const slots = checkinSlots(baby, cards, now), latest = slots.at(-1), previous = slots.at(-2);
  if (latest && !latest.done) {
    const today = dateOf(latest.slot) === dateOf(now);
    out.push(today
      ? { id: `checkin-due-${baby.id}-${latest.slot}`, tone: 'due', section: 'svara', when: new Date(latest.slot).toISOString(), title: "Today's check-in is pending", text: `${first}'s Svara check-in for today is waiting. It takes about two minutes.` }
      : { id: `checkin-missed-${baby.id}-${latest.slot}`, tone: 'missed', section: 'svara', when: new Date(latest.slot).toISOString(), title: 'Your check-in is still due', text: `${first}'s check-in from ${dayLabel(latest.slot)} was not completed. Please do it today so your care team stays updated.` });
  }
  if (previous && !previous.done) out.push({ id: `checkin-missed-${baby.id}-${previous.slot}`, tone: 'missed', section: 'svara', when: new Date(previous.slot).toISOString(), title: 'You missed a check-in', text: `${first}'s check-in on ${dayLabel(previous.slot)} was missed. Completing today's check-in brings your care team up to date.` });
  for (const a of appointments) if (a.baby_id === baby.id) out.push(...appointmentReminders(a, baby, now, 'caregiver', doctor));
  return sorted(out);
}

/** Staff reminders for the babies they can already see: missed check-ins and visits, reschedule requests,
 * appointments today and tomorrow, and for doctors the escalations still waiting on them. */
export function staffReminders(input: { babies: readonly ReminderBaby[]; cards: readonly ReminderCard[]; appointments: readonly ReminderAppointment[]; role: 'nurse' | 'doctor'; now: number }): Reminder[] {
  const { babies, cards, appointments, role, now } = input, out: Reminder[] = [];
  for (const baby of babies) {
    const missed = checkinSlots(baby, cards, now).filter((s) => !s.done && s.slot <= now - MISSED_AFTER);
    const last = missed.at(-1);
    if (last) out.push({ id: `staff-checkin-${baby.id}-${last.slot}`, tone: 'missed', section: 'taal', when: new Date(last.slot).toISOString(), title: `${missed.length} missed check-in${missed.length === 1 ? '' : 's'} · ${baby.baby_name}`, text: `${baby.caregiver_name} has not completed the check-in${missed.length === 1 ? '' : 's'} due on ${missed.map((s) => dayLabel(s.slot)).join(', ')}.` });
    for (const a of appointments) if (a.baby_id === baby.id) out.push(...appointmentReminders(a, baby, now, 'staff', ''));
    // An emergency Svara ended early reaches the nurse's bell as soon as it is sent.
    if (role === 'nurse') for (const c of cards) if (c.baby_id === baby.id && c.awaiting && isEmergencyCard(c.scoring_result)) out.push({ id: `urgent-${c.id}`, tone: 'missed', section: 'updates', when: c.created_at, title: `Urgent check-in · ${baby.baby_name}`, text: `Svara ended the check-in early because ${baby.caregiver_name} reported a danger sign, and told the family to go to a hospital. The Health Card is waiting for you.` });
    if (role === 'doctor') for (const c of cards) if (c.baby_id === baby.id && c.awaiting) out.push({ id: `escalation-${c.id}`, tone: c.priority === 'Priority Review' ? 'missed' : 'due', section: 'updates', when: c.created_at, title: `Escalated check-in · ${baby.baby_name}`, text: `A nurse escalated a ${doctorQueue(c.priority ?? '')} check-in from ${dayLabel(Date.parse(c.created_at))}. It is waiting for your review.` });
  }
  return sorted(out);
}

export type Lapse = { id: string; kind: 'checkin' | 'appointment'; when: string; text: string; /** Family-safe wording: mode and time only, never the reason. */ plain: string };
export type MissedProfile = { babyId: string; babyName: string; caregiverName: string; phone: string; latest: string; lapses: Lapse[] };

/** The families who most recently missed a Svara check-in or a Milan appointment, newest lapse first, with exactly
 * what each one missed. Shown to nurses so they can call or message straight away; activity facts only. */
export function missedProfiles(input: { babies: readonly ReminderBaby[]; cards: readonly ReminderCard[]; appointments: readonly ReminderAppointment[]; now: number; limit?: number }): MissedProfile[] {
  const { babies, cards, appointments, now, limit = 5 } = input, out: MissedProfile[] = [];
  for (const baby of babies) {
    const lapses: Lapse[] = [];
    for (const s of checkinSlots(baby, cards, now)) if (!s.done && s.slot <= now - MISSED_AFTER) lapses.push({ id: `checkin-${s.slot}`, kind: 'checkin', when: new Date(s.slot).toISOString(), text: `Svara check-in due ${dayLabel(s.slot)} at ${timeLabel(s.slot)}`, plain: `Svara check-in on ${dayLabel(s.slot)}` });
    for (const a of appointments) {
      if (a.baby_id !== baby.id || closed(a.status) || a.status === 'Reschedule requested') continue;
      const end = endOf(a), start = Date.parse(a.starts_at);
      if (end < now && end >= now - 7 * DAY) lapses.push({ id: `appt-${a.id}`, kind: 'appointment', when: a.starts_at, text: `${mode(a) === 'online' ? 'Online' : 'In-person'} Milan appointment (${a.reason}) on ${dayLabel(start)} at ${timeLabel(start)}`, plain: `${mode(a) === 'online' ? 'online' : 'in-person'} appointment on ${dayLabel(start)} at ${timeLabel(start)}` });
    }
    if (!lapses.length) continue;
    lapses.sort((x, y) => y.when.localeCompare(x.when));
    const mobile = (baby.plan as { mobile?: unknown } | null)?.mobile;
    out.push({ babyId: baby.id, babyName: baby.baby_name, caregiverName: baby.caregiver_name, phone: typeof mobile === 'string' ? mobile.replace(/\D/g, '').slice(-10) : '', latest: lapses[0]?.when ?? '', lapses });
  }
  return out.sort((x, y) => y.latest.localeCompare(x.latest)).slice(0, limit);
}

/** A short follow-up message for the family: what was missed and what to do next, never clinical details. */
export function followUpMessage(p: MissedProfile) {
  const baby = p.babyName.split(' ')[0] ?? p.babyName, checkins = p.lapses.filter((l) => l.kind === 'checkin').length, visit = p.lapses.find((l) => l.kind === 'appointment');
  const parts = [`Hello ${p.caregiverName}, this is ${baby}'s care team at Nayuva.`];
  if (checkins) parts.push(`${baby}'s Svara check-in${checkins === 1 ? ' is' : 's are'} still pending. Please open Nayuva and complete today's check-in; it takes about two minutes.`);
  if (visit) parts.push(`We also missed you at your ${visit.plain}. Please pick a new time in Milan or call us.`);
  return parts.join(' ');
}

export type AppointmentNotice = { id: string; label: 'today' | 'tomorrow'; date: string; time: string; online: boolean; reason: string; status: string; place: string };
/** A family's appointments that are today or tomorrow and not yet over, soonest first. */
export function upcomingNotices(input: { babyId: string; appointments: readonly ReminderAppointment[]; now: number }): AppointmentNotice[] {
  const { babyId, appointments, now } = input, today = dateOf(now), tomorrow = dateOf(now + DAY);
  return appointments.filter((a) => a.baby_id === babyId && !closed(a.status) && endOf(a) >= now && [today, tomorrow].includes(dateOf(Date.parse(a.starts_at))))
    .sort((x, y) => x.starts_at.localeCompare(y.starts_at))
    .map((a) => { const start = Date.parse(a.starts_at), l = (a.location ?? {}) as Record<string, unknown>; return { id: a.id, label: dateOf(start) === today ? 'today' as const : 'tomorrow' as const, date: new Date(start).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', ...tz }), time: timeLabel(start), online: mode(a) === 'online', reason: a.reason, status: a.status, place: [l['facilityName'], l['address']].filter((v): v is string => typeof v === 'string' && !!v).join(', ') }; });
}
