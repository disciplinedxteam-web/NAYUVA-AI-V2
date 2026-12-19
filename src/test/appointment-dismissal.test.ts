import { describe, expect, it } from 'vitest';
import { createAppointmentDismissals } from '@/components/care/appointment-dismissal';

describe('appointment popup page session', () => {
  it('keeps a caregiver dismissed across remounts and later notices in the same page session', () => {
    const page = createAppointmentDismissals();
    expect(page.has('parent-a')).toBe(false);
    page.dismiss('parent-a');
    expect(page.has('parent-a')).toBe(true);
    page.dismiss('parent-a');
    expect(page.has('parent-a')).toBe(true);
  });
  it('does not dismiss a different caregiver', () => {
    const page = createAppointmentDismissals();
    page.dismiss('parent-a');
    expect(page.has('parent-b')).toBe(false);
  });
  it('shows reminders again in a new page session after reload or on another device', () => {
    const previousPage = createAppointmentDismissals();
    previousPage.dismiss('parent-a');
    expect(createAppointmentDismissals().has('parent-a')).toBe(false);
    expect(previousPage.has('parent-a')).toBe(true);
  });
});