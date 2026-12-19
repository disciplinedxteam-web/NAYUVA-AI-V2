import { describe, expect, it } from 'vitest';
import { buildReport, checkinSlots, reportMonths, type ReportInput } from '@/lib/report-domain';

const plan = { frequency: 'Daily', customInterval: 1, checkinTime: '18:00', language: 'English', conditions: ['Jaundice'] };
const at = (d: string, t = '18:00') => new Date(`${d}T${t}:00+05:30`).toISOString();
const now = Date.parse(at('2026-12-06', '12:00'));
const card = (day: string, over: Partial<ReportInput['cards'][number]> = {}) => ({ baby_id: 'b1', created_at: at(day, '18:30'), scheduled_for: at(day), priority: 'Routine', triage_status: 'safe', reviewed: true, triaged_at: at(day, '18:50'), summary_text: null, ...over });
const base: ReportInput = { now, babies: [{ id: 'b1', created_at: at('2026-11-28', '10:00'), plan }], cards: [], sessions: [], appointments: [], calls: [] };

describe('monthly outcome report', () => {
  it('counts a scheduled check-in as missed only after its deadline has passed', () => {
    // Daily at 18:00 from 1 Dec; it is noon on 6 Dec, so the 5 Dec check-in is still open until 18:00 today.
    const r = buildReport({ ...base, cards: [card('2026-12-01'), card('2026-12-03')] }, '2026-12');
    expect(r.expected).toBe(4);
    expect(r.completed).toBe(2);
    expect(r.missed).toBe(2);
    expect(r.completionRate).toBe(50);
  });
  it('still counts an open check-in once it is completed', () => {
    const slots = checkinSlots(plan as never, base.babies[0]!.created_at, [Date.parse(at('2026-12-05'))], Date.parse(at('2026-12-01', '00:00')), Date.parse(at('2027-01-01', '00:00')), now);
    expect(slots.filter(s => s.done)).toHaveLength(1);
    expect(slots).toHaveLength(5);
  });
  it('splits check-ins by risk colour and escalations into resolved and pending', () => {
    const r = buildReport({ ...base, cards: [
      card('2026-12-01', { priority: 'Priority Review', triage_status: 'escalated', reviewed: true }),
      card('2026-12-02', { priority: 'Review Needed', triage_status: 'escalated', reviewed: false }),
      card('2026-12-03'),
      card('2026-12-04', { triage_status: 'pending', reviewed: false, triaged_at: null }),
    ] }, '2026-12');
    expect(r.risk).toEqual({ red: 1, yellow: 1, green: 2, total: 4 });
    expect(r.escalations).toEqual({ total: 2, resolved: 1, pending: 1, resolutionRate: 50 });
    expect(r.triage.waiting).toBe(1);
    expect(r.triage.medianMinutes).toBe(20);
  });
  it('counts only follow-up calls and visits that fall inside the month', () => {
    const r = buildReport({ ...base, calls: [{ created_at: at('2026-12-02') }, { created_at: at('2026-11-29') }], appointments: [
      { baby_id: 'b1', starts_at: at('2026-12-02', '10:00'), status: 'Completed', mode: 'online' },
      { baby_id: 'b1', starts_at: at('2026-12-03', '10:00'), status: 'Completed', mode: 'offline' },
      { baby_id: 'b1', starts_at: at('2026-12-04', '10:00'), status: 'Cancelled', mode: 'offline' },
    ] }, '2026-12');
    expect(r.followUpCalls).toBe(1);
    expect(r.visits).toEqual({ inPerson: 1, online: 1, scheduled: 2 });
  });
  it('leaves out babies whose Care Plan started after the month and lists months back to the first Care Plan', () => {
    expect(buildReport(base, '2026-10').monitored).toBe(0);
    expect(buildReport(base, '2026-11').monitored).toBe(1);
    expect(reportMonths(base.babies, now)).toEqual(['2026-12', '2026-11']);
  });
});
