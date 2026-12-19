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

import { localNames } from '@/lib/live-translate';
import { documentSpeech, needsTranslation, speechChunks, speechLanguage } from '@/lib/read-aloud';

describe('product names in the chosen language', () => {
  it('writes product names in Telugu or Hindi script and leaves English alone', () => {
    expect(localNames('te', 'Milan')).toBe('మిలన్');
    expect(localNames('hi', 'Ask Sutra anything')).toBe('Ask सूत्र anything');
    expect(localNames('en', 'Svara')).toBe('Svara');
  });
});

describe('read aloud', () => {
  it('reads in the language chosen for the website', () => {
    expect(speechLanguage('te')).toBe('te-IN'); expect(speechLanguage('hi')).toBe('hi-IN'); expect(speechLanguage('en')).toBe('en-IN');
  });
  it('translates only wording that is not already in that language', () => {
    expect(needsTranslation('Feeding is going well.', 'te-IN')).toBe(true);
    expect(needsTranslation('పాలు బాగా తాగుతోంది.', 'te-IN')).toBe(false);
    expect(needsTranslation('Feeding is going well.', 'en-IN')).toBe(false);
    expect(needsTranslation('बच्चा ठीक है', 'en-IN')).toBe(true);
  });
  it('splits a long document into short pieces without losing or cutting any sentence', () => {
    const sentences = Array.from({ length: 30 }, (_, i) => `Sentence number ${i} is here.`);
    const chunks = speechChunks([sentences.join(' ')], 120);
    expect(chunks.every(c => c.length <= 120 && c.endsWith('.'))).toBe(true);
    expect(chunks.join(' ')).toBe(sentences.join(' '));
  });
  it('reads the category and concerns before the topics, and includes the caregiver’s own words', () => {
    const card = { priority: 'Priority Review', priorityReason: 'Fever reported', summary: 'Baby has a fever', topics: [{ title: 'Feeding', status: 'Normal', finding: 'Feeding well', quote: 'She drinks well' }, { title: 'Temperature', status: 'Concern', finding: 'Fever of 38.5', quote: 'She feels hot' }] } as Parameters<typeof documentSpeech>[1];
    const parts = documentSpeech({ kind: 'svara', babyName: 'Ananya', caregiverName: 'Lakshmi', reason: 'Svara voice check-in', when: '14 Dec 2026', clinician: 'Dr. Rao' }, card, true);
    expect(parts[1]).toContain('Priority Review');
    expect(parts[2]).toBe('Concerns raised: Temperature.');
    expect(parts[3]).toContain('Temperature'); expect(parts[3]).toContain('The caregiver said: She feels hot.');
    expect(parts[4]).toContain('Feeding');
    expect(parts.join(' ')).toContain('Summary. Baby has a fever.');
  });
});
