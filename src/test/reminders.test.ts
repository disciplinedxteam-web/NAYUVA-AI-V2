import { describe, expect, it } from 'vitest';
import { caregiverReminders, staffReminders, checkinSlots } from '@/lib/reminders';
import { svaraOpening, SVARA_OPENING_ENGLISH, SVARA_LANGUAGES } from '@/lib/svara-languages';
import { svaraBrief, todaysCheckin } from '@/lib/day-protocol';

const ist = (d: string, t: string) => new Date(`${d}T${t}:00+05:30`).toISOString();
const baby = { id: 'b1', baby_name: 'Aarav Sharma', caregiver_name: 'Meera Sharma', updated_at: ist('2026-12-03', '06:00'), plan: { frequency: 'Daily', customInterval: 1, checkinTime: '18:00' } };
const card = (date: string, extra: Record<string, unknown> = {}) => ({ id: `c-${date}`, baby_id: 'b1', scheduled_for: ist(date, '18:00'), created_at: ist(date, '18:10'), ...extra });
const appt = (id: string, date: string, time: string, status = 'Scheduled', mode = 'offline') => ({ id, baby_id: 'b1', starts_at: ist(date, time), ends_at: null, status, reason: 'Weight review', location: { mode } });
const now = Date.parse(ist('2026-12-19', '19:00'));
const ids = (r: { id: string }[]) => r.map((x) => x.id);

describe('caregiver reminders', () => {
  it('reminds about today\'s check-in while it is pending and stops once it is done', () => {
    const pending = caregiverReminders({ baby, cards: [card('2026-12-18')], appointments: [], doctor: 'Dr. Ananya Rao', now });
    expect(pending.map((r) => r.title)).toEqual(["Today's check-in is pending"]);
    expect(caregiverReminders({ baby, cards: [card('2026-12-18'), card('2026-12-19')], appointments: [], doctor: 'Dr. Ananya Rao', now })).toEqual([]);
  });
  it('says a check-in is still due the day after it was missed', () => {
    const morning = Date.parse(ist('2026-12-19', '09:00'));
    const r = caregiverReminders({ baby, cards: [card('2026-12-17')], appointments: [], doctor: 'Dr. Ananya Rao', now: morning });
    expect(r.map((x) => x.title)).toEqual(['Your check-in is still due']);
    expect(r[0]?.tone).toBe('missed');
    expect(r[0]?.text).toContain('18 Dec');
  });
  it('reminds one day before an appointment and follows up when it was missed', () => {
    const r = caregiverReminders({ baby, cards: [card('2026-12-18'), card('2026-12-19')], appointments: [appt('tomorrow', '2026-12-20', '10:30'), appt('missed', '2026-12-17', '10:00'), appt('done', '2026-12-16', '10:00', 'Completed'), appt('later', '2026-12-24', '10:00')], doctor: 'Dr. Ananya Rao', now });
    expect(ids(r)).toEqual(['appt-missed-missed', 'appt-tomorrow-tomorrow']);
    expect(r[0]?.title).toBe('You missed an appointment');
    expect(r[1]?.text).toContain('tomorrow at 10:30 am with Dr. Ananya Rao');
  });
});

describe('staff reminders', () => {
  it('lists babies with missed check-ins and missed appointments, never a check-in that only just became due', () => {
    const r = staffReminders({ babies: [baby], cards: [card('2026-12-16')], appointments: [appt('missed', '2026-12-18', '10:00', 'Confirmed', 'online')], role: 'nurse', now });
    expect(r.map((x) => x.title)).toEqual(['2 missed check-ins · Aarav Sharma', 'Missed appointment · Aarav Sharma']);
    expect(r[0]?.text).toContain('17 Dec, 18 Dec');
    expect(checkinSlots(baby, [card('2026-12-16')], now).at(-1)?.done).toBe(false);
  });
  it('shows a doctor the escalations still waiting, and never to a nurse', () => {
    const cards = [card('2026-12-17'), card('2026-12-18', { awaiting: true, priority: 'Priority Review' }), card('2026-12-19')];
    expect(staffReminders({ babies: [baby], cards, appointments: [], role: 'doctor', now }).map((x) => x.title)).toEqual(['Escalated check-in · Aarav Sharma']);
    expect(staffReminders({ babies: [baby], cards, appointments: [], role: 'nurse', now })).toEqual([]);
  });
  it('flags a reschedule request for staff', () => {
    const r = staffReminders({ babies: [baby], cards: [card('2026-12-17'), card('2026-12-18'), card('2026-12-19')], appointments: [appt('r', '2026-12-21', '17:00', 'Reschedule requested')], role: 'nurse', now });
    expect(r.map((x) => x.title)).toEqual(['Reschedule request · Aarav Sharma']);
  });
});

describe('Svara starts in the chosen language', () => {
  it('has a greeting for every offered language and only English stays English', () => {
    for (const l of SVARA_LANGUAGES) { const g = svaraOpening(l.label); expect(g.length).toBeGreaterThan(60); expect(g === SVARA_OPENING_ENGLISH).toBe(l.name === 'English'); }
    expect(svaraOpening('Klingon')).toBe(SVARA_OPENING_ENGLISH);
  });
  it('puts the Hindi greeting in the check-in and the brief, with the rule to open in Hindi', () => {
    const plan = { dob: '2026-12-10', babyName: 'Ananya', language: 'हिन्दी' };
    const t = todaysCheckin(plan, now);
    expect(t.opening).toBe(svaraOpening('Hindi'));
    expect(t.opening).toMatch(/^नमस्ते/);
    const brief = svaraBrief(plan, now, [], {}, 3760);
    expect(brief).toContain(svaraOpening('Hindi'));
    expect(brief).toContain('Your very first sentence, the greeting, must already be in Hindi');
    expect(brief).not.toContain(SVARA_OPENING_ENGLISH);
  });
});
