import { describe, expect, it } from 'vitest';
import { canAccessBaby, canManageCarePlan, cardAwaiting, sessionRoleFor, summarizeStaff, triagePatch } from '@/lib/staff-domain';

const baby = { id: 'baby-1', assignedDoctorId: 'doc-1' };
describe('four roles', () => {
  it('lets only nurses manage Care Plans', () => {
    expect(canManageCarePlan('nurse')).toBe(true);
    expect(canManageCarePlan('doctor')).toBe(false);
    expect(canManageCarePlan('admin')).toBe(false);
  });
  it('gives a doctor only the babies assigned to them', () => {
    expect(canAccessBaby({ role: 'care-team', staffRole: 'doctor', staffId: 'doc-1' }, baby)).toBe(true);
    expect(canAccessBaby({ role: 'care-team', staffRole: 'doctor', staffId: 'doc-2' }, baby)).toBe(false);
    expect(canAccessBaby({ role: 'care-team', staffRole: 'nurse', staffId: 'nurse-1' }, baby)).toBe(true);
  });
  it('keeps caregiver records away from the admin', () => {
    expect(sessionRoleFor('admin')).toBe('admin');
    expect(canAccessBaby({ role: 'admin', staffRole: 'admin', staffId: 'admin-1' }, baby)).toBe(false);
  });
  it('sends every new check-in to nurses first, not to doctors', () => {
    const fresh = { triage_status: 'pending', reviewed: false };
    expect(cardAwaiting(fresh, 'nurse')).toBe(true);
    expect(cardAwaiting(fresh, 'doctor')).toBe(false);
  });
  it('closes a check-in marked safe and removes it from the nurse queue', () => {
    const p = triagePatch('safe', 'nurse-1', 'doc-1', '2026-12-18T00:00:00Z', '');
    expect(p).toMatchObject({ triage_status: 'safe', reviewed: true, escalated_to: null });
    expect(cardAwaiting(p, 'nurse')).toBe(false);
    expect(cardAwaiting(p, 'doctor')).toBe(false);
  });
  it('escalates only to the assigned doctor and removes it from the nurse queue', () => {
    const p = triagePatch('escalate', 'nurse-1', 'doc-1', '2026-12-18T00:00:00Z', 'Please look');
    expect(p).toMatchObject({ triage_status: 'escalated', escalated_to: 'doc-1', triaged_by: 'nurse-1', reviewed: false });
    expect(cardAwaiting(p, 'nurse')).toBe(false);
    expect(cardAwaiting(p, 'doctor')).toBe(true);
  });
  it('refuses to escalate a baby with no assigned doctor', () => {
    expect(() => triagePatch('escalate', 'nurse-1', null, '2026-12-18T00:00:00Z', '')).toThrow(/Assign a doctor/);
  });
  it('counts staff workload per doctor and nurse', () => {
    const now = Date.parse('2026-12-18T12:00:00Z');
    const staff = [{ id: 'doc-1', name: 'Dr. A', role: 'doctor', title: '', phone: '', active: true, created_at: '' }, { id: 'nurse-1', name: 'N', role: 'nurse', title: '', phone: '', active: true, created_at: '' }];
    const r = summarizeStaff({ staff, now, audit: [{ staff_id: 'nurse-1', action: 'Created a Care Plan', created_at: '2026-12-17T12:00:00Z' }], babies: [{ id: 'b1', assigned_doctor_id: 'doc-1' }, { id: 'b2', assigned_doctor_id: null }],
      cards: [{ triage_status: 'escalated', triaged_by: 'nurse-1', escalated_to: 'doc-1', reviewed: true }, { triage_status: 'escalated', triaged_by: 'nurse-1', escalated_to: 'doc-1', reviewed: false }, { triage_status: 'safe', triaged_by: 'nurse-1', escalated_to: null, reviewed: true }, { triage_status: 'pending', triaged_by: null, escalated_to: null, reviewed: false }],
      appointments: [{ baby_id: 'b1', status: 'Completed' }, { baby_id: 'b2', status: 'Completed' }], notes: [{ baby_id: 'b1' }] });
    expect(r.doctors[0]).toMatchObject({ assigned: 1, escalations: 2, reviewed: 1, waiting: 1, rate: 50, visits: 1, documents: 1, status: 'Behind' });
    expect(r.nurses[0]).toMatchObject({ triaged: 3, safe: 1, escalated: 2, carePlans: 1, status: 'Active' });
    expect(r.totals).toMatchObject({ awaitingTriage: 1, awaitingDoctor: 1 });
  });
});
