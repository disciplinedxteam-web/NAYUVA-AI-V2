import { describe, expect, it } from 'vitest';
import { GUIDE_STEPS, guideDue, markGuideSeen, resetGuide } from '@/lib/onboarding';
import { acceptable, brandParts, phraseKey, translatable } from '@/lib/live-translate';

describe('caregiver guide', () => {
  it('has five steps in the agreed order', () => {
    expect(GUIDE_STEPS.map(s => s.key)).toEqual(['welcome', 'svara', 'health-card', 'milan', 'sutra']);
  });
  it('shows on a fresh load, stays away once closed, and returns after a new sign-in', () => {
    resetGuide(); expect(guideDue()).toBe(true);
    markGuideSeen(); expect(guideDue()).toBe(false);
    resetGuide(); expect(guideDue()).toBe(true);
  });
});

describe('live translation rules', () => {
  it('sends real wording, including wording that was never seen before', () => {
    expect(translatable('A brand new sentence added next month')).toBe(true);
    expect(translatable('Open Svara and tap Start Check-in.')).toBe(true);
  });
  it('never sends numbers, links, emails, codes or product names on their own', () => {
    for (const text of ['42', '10:30', 'https://health.nayuva.dev/x', 'meera.sharma@nayuva.care', '01a06c4c-1ad9', 'Svara', 'Nayuva AI', 'नमस्ते baby']) expect(translatable(text)).toBe(false);
  });
  it('keeps product names as written inside a sentence', () => {
    expect(brandParts('Ask Sutra anything')).toEqual(['Ask ', 'Sutra', ' anything']);
    expect(phraseKey('  Ask   Sutra\n anything ')).toBe('Ask Sutra anything');
  });
  it('accepts only the chosen language', () => {
    expect(acceptable('te', 'తదుపరి')).toBe(true);
    expect(acceptable('te', 'अगला')).toBe(false);
    expect(acceptable('hi', 'अगला')).toBe(true);
    expect(acceptable('hi', 'Next')).toBe(false);
    expect(acceptable('hi', '')).toBe(false);
  });
});
