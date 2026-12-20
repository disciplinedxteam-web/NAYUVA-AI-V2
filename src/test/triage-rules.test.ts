import { describe, expect, it } from 'vitest';
import { TRIAGE_RULES, celsius, evaluateTriage, kilograms, normalizeFacts, triageCard, type Facts } from '@/lib/triage-rules';
import { normalizeCard, parseCard } from '@/lib/care-card';

// A reply always carries at least one clear answer; an empty one is "not extracted".
const facts = (o: Record<string, unknown> = {}): Facts => normalizeFacts({ ...o, signs: { hoarseCry: 'no', ...((o['signs'] as object) ?? {}) } })!;
const ctx = { day: 5 };
const priority = (o: Record<string, unknown>, c = ctx) => evaluateTriage(facts(o), c).priority;
const normal = () => normalizeCard({ priority: 'Routine', topics: [{ title: 'Feeding', finding: '9 feeds', status: 'Normal' }] });

describe('Svara triage rules', () => {
  it('is Routine only when nothing is outside the limits', () => {
    expect(priority({ temperatureC: 37, feeds24h: 9, wetDiapers24h: 6 })).toBe('Routine');
  });
  it('sends temperature above 37.5 °C or below 36.5 °C to Priority Review', () => {
    expect(priority({ temperatureC: 37.5 })).toBe('Routine');
    expect(priority({ temperatureC: 37.6 })).toBe('Priority Review');
    expect(priority({ temperatureC: 36.5 })).toBe('Routine');
    expect(priority({ temperatureC: 36.4 })).toBe('Priority Review');
    expect(priority({ temperatureC: 100.4 })).toBe('Priority Review'); // Fahrenheit reading
    expect(celsius(98.6)).toBe(37);
  });
  it('sends fewer than 8 feeds or fewer than 4 wet diapers to Review Needed', () => {
    expect(priority({ feeds24h: 8 })).toBe('Routine');
    expect(priority({ feeds24h: 7 })).toBe('Review Needed');
    expect(priority({ wetDiapers24h: 4 })).toBe('Routine');
    expect(priority({ wetDiapers24h: 3 })).toBe('Review Needed');
    expect(priority({ wetDiapers24h: 0 })).toBe('Priority Review');
  });
  it('treats each danger sign as Priority Review', () => {
    for (const sign of ['convulsions', 'chestIndrawing', 'grunting', 'breathingPauses', 'blueLips', 'fastBreathing', 'stoppedFeeding', 'movesOnlyWhenStimulated', 'unresponsive', 'yellowPalmsSoles', 'bloodInStool', 'greenVomit', 'cordRednessSpreading'])
      expect(priority({ signs: { [sign]: 'yes' } }), sign).toBe('Priority Review');
  });
  it('treats lesser findings as Review Needed', () => {
    for (const sign of ['poorFeeding', 'darkUrine', 'paleStool', 'constipation', 'tummySwelling', 'pale', 'unusuallySleepy', 'floppy', 'hoarseCry', 'cordRedness', 'cordPus', 'skinPustules', 'feelsHot', 'feelsCold'])
      expect(priority({ signs: { [sign]: 'yes' } }), sign).toBe('Review Needed');
  });
  it('makes the whole check-in Priority when one topic is Priority, however many are normal', () => {
    expect(priority({ temperatureC: 37, feeds24h: 10, wetDiapers24h: 7, signs: { grunting: 'yes', jaundice: 'no' } })).toBe('Priority Review');
  });
  it('grades jaundice by the day of life', () => {
    const j = { signs: { jaundice: 'yes' } };
    expect(priority(j, { day: 1 })).toBe('Priority Review');
    expect(priority(j, { day: 5 })).toBe('Review Needed');
    expect(evaluateTriage(facts(j), { day: 20 }).matched[0]?.id).toBe('jaundice-prolonged');
  });
  it('flags a missed vaccination and weight below birth weight after day 14', () => {
    expect(evaluateTriage(facts({ vaccination: { birth: 'no' } }), { day: 3, vaccinesDue: { birth: true, sixWeek: false } }).priority).toBe('Review Needed');
    expect(evaluateTriage(facts({ weightKg: 2.9 }), { day: 15, birthWeight: 3.1, weightAgeDays: 14 }).priority).toBe('Review Needed');
    expect(evaluateTriage(facts({ weightKg: 2.9 }), { day: 15, birthWeight: 3.1, weightAgeDays: 5 }).priority).toBe('Routine');
    // Without a measurement date the weight's age is unknown, so the rule does not fire.
    expect(evaluateTriage(facts({ weightKg: 2.9 }), { day: 15, birthWeight: 3.1 }).priority).toBe('Routine');
    expect(kilograms(3200)).toBe(3.2);
  });
  it('ignores things the caregiver denied or did not mention', () => {
    expect(priority({ signs: { convulsions: 'no', grunting: 'unknown', blueLips: 'maybe' } })).toBe('Routine');
  });
  it('has a rule for every Care Plan topic area', () => {
    expect([...new Set(TRIAGE_RULES.map((r) => r.topic))]).toEqual(['Temperature', 'Feeding', 'Urine', 'Stool and tummy', 'Breathing and colour', 'Jaundice', 'Alertness and movement', 'Caregiver concerns', 'Umbilical cord', 'Skin', 'Weight and growth', 'Vaccination']);
  });
});

describe('card category from the rules', () => {
  it('names the rules that decided the category and keeps the stated weight and vaccination', () => {
    const c = triageCard(normal(), facts({ temperatureC: 38.2, weightKg: 3.4, weightDate: '2026-10-12', vaccination: { birth: 'yes' } }), ctx);
    expect(c).toMatchObject({ priority: 'Priority Review', priorityReason: 'Temperature above 37.5 °C', rules: ['Temperature above 37.5 °C'], weightKg: 3.4, weightDate: '2026-10-12', vaccination: { birth: true } });
    expect(parseCard(JSON.stringify(c))).toMatchObject({ weightKg: 3.4, vaccination: { birth: true } });
  });
  it('stays Routine when all is normal, and never when a concern was reported or the answers could not be read', () => {
    expect(triageCard(normal(), facts({ feeds24h: 9 }), ctx).priority).toBe('Routine');
    const worried = normalizeCard({ priority: 'Routine', topics: [{ title: 'Caregiver concerns', finding: 'Worried about crying', status: 'Concern' }] });
    expect(triageCard(worried, facts(), ctx).priority).toBe('Review Needed');
    expect(triageCard(normal(), null, ctx).priority).toBe('Review Needed');
    // An empty or unreadable facts reply counts as not extracted.
    for (const empty of [{}, { signs: {} }, { signs: { chest_indrawing: 'yes' } }, { temperatureC: null, signs: { grunting: 'maybe' } }]) expect(triageCard(normal(), normalizeFacts(empty), ctx).priority).toBe('Review Needed');
  });
});
