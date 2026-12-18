import { describe, expect, it } from 'vitest';
import { WHO_WEIGHT, ageInDays, nearestReference, referenceSex, weightPoints } from '@/lib/growth-data';

describe('weight-for-age chart data', () => {
  it('keeps the supplied boys and girls reference values', () => {
    expect(WHO_WEIGHT.boys.map((r) => r.day)).toEqual([0, 7, 14, 21, 28, 35, 42]);
    expect(WHO_WEIGHT.boys[0]?.values).toEqual([2.1, 2.5, 2.9, 3.3, 3.9, 4.4, 5.0]);
    expect(WHO_WEIGHT.boys[6]?.values).toEqual([3.3, 3.8, 4.3, 4.9, 5.6, 6.3, 7.2]);
    expect(WHO_WEIGHT.girls[0]?.values).toEqual([2.0, 2.4, 2.8, 3.2, 3.7, 4.2, 4.8]);
    expect(WHO_WEIGHT.girls[6]?.values).toEqual([3.0, 3.5, 4.0, 4.6, 5.2, 6.0, 6.8]);
  });
  it('picks the reference set from the baby’s sex', () => {
    expect(referenceSex('Male')).toBe('boys'); expect(referenceSex('Female')).toBe('girls'); expect(referenceSex('Other')).toBeNull();
  });
  it('counts age from the date of birth as day 0', () => {
    expect(ageInDays('2026-10-01', '2026-10-01')).toBe(0);
    expect(ageInDays('2026-10-01', '2026-10-15')).toBe(14);
  });
  it('compares against a published weekly value, never an interpolated one', () => {
    expect(nearestReference('girls', 10).day).toBe(7);
    expect(nearestReference('girls', 11).day).toBe(14);
  });
  it('plots only recorded weights, oldest first', () => {
    const p = weightPoints({ dob: '2026-10-01', birthWeight: 3.1, checkins: [{ date: '2026-10-12', kg: 3.3 }], log: [{ date: '2026-10-08', kg: 3.0 }, { date: '2026-09-20', kg: 9 }] });
    expect(p.map((x) => [x.day, x.kg, x.source])).toEqual([[0, 3.1, 'Birth'], [7, 3.0, 'Care team'], [11, 3.3, 'Svara check-in']]);
  });
});
