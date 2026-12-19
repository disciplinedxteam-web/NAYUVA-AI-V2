import { describe, expect, it } from 'vitest';
import { todaysCheckin, svaraBrief, conditionQuestions } from '@/lib/day-protocol';
import { WHO_BANK } from '@/lib/who-question-bank';
import { vaccinationQuestions } from '@/lib/vaccination';

const at = (iso: string) => new Date(iso).getTime();
const now = at('2026-10-19T10:00:00+05:30');

describe('WHO-based Svara questions', () => {
  it('holds the twelve condition groups of the supplied question bank', () => {
    expect(WHO_BANK).toHaveLength(12);
    expect(WHO_BANK.map((s) => s.questions.length)).toEqual([6, 6, 5, 6, 4, 4, 4, 5, 2, 1, 6, 7]);
  });
  it('asks several bank questions for a Care Plan day topic instead of one', () => {
    const feeding = todaysCheckin({ dob: '2026-10-19' }, now).questions.filter((q) => q.topic === 'Feeding');
    expect(feeding.map((q) => q.text)).toEqual(['How many times has your baby fed during the last 24 hours?', 'Is your baby having difficulty feeding?', 'Has your baby stopped feeding completely?']);
  });
  it('screens the universal danger signs in every check-in', () => {
    for (const dob of ['2026-10-19', '2026-10-05', '2026-09-08']) {
      const keys = todaysCheckin({ dob }, now).questions.map((q) => q.key);
      for (const k of ['feeding-well', 'convulsions', 'fast-breathing', 'chest-indrawing', 'moves-independently', 'hot-cold', 'temp-reading', 'yellow-palms']) expect(keys, `${dob} ${k}`).toContain(k);
    }
  });
  it('never asks an overlapping question twice in one check-in', () => {
    const keys = todaysCheckin({ dob: '2026-10-10', neonatalConditions: ['Neonatal Jaundice', 'Neonatal Sepsis', 'Respiratory Distress Syndrome', 'Congenital Hypothyroidism'] }, now).questions.map((q) => q.key).filter(Boolean);
    expect(new Set(keys).size).toBe(keys.length);
  });
  it('asks the actual weight on a weight topic', () => {
    // Day 10 has the "Weight follow-up" topic.
    expect(todaysCheckin({ dob: '2026-10-10' }, now).questions.some((q) => q.key === 'weight' && /most recent weight/.test(q.text))).toBe(true);
  });
  it('marks follow-up questions as asked only after a yes', () => {
    const q = conditionQuestions(['Neonatal Jaundice']);
    expect(q).toHaveLength(6);
    expect(q.filter((x) => x.onlyIfYes).map((x) => x.key)).toEqual(['yellow-onset', 'yellow-still']);
  });
  it('starts the brief in the language the caregiver chose', () => {
    expect(svaraBrief({ dob: '2026-10-19', language: 'தமிழ்' }, now).startsWith('LANGUAGE: The caregiver chose Tamil.')).toBe(true);
    expect(svaraBrief({ dob: '2026-10-19', language: 'Klingon' }, now)).not.toContain('LANGUAGE:');
  });
  it('never cuts the question list when the brief must fit the agent limit', () => {
    const plan = { dob: '2026-10-10', neonatalConditions: ['Neonatal Sepsis'], language: 'हिन्दी' };
    const brief = svaraBrief(plan, now, [], {}, 3760);
    expect(brief.length).toBeLessThanOrEqual(3760);
    expect(brief).toContain('[Caregiver concerns]');
    expect(brief).toContain('Never diagnose');
  });
  it('keeps the danger signs and the final question even with many conditions', () => {
    for (const conditions of [['Neonatal Jaundice', 'Neonatal Sepsis', 'Respiratory Distress Syndrome', 'Apnea of Prematurity'], ['Neonatal Jaundice', 'Neonatal Sepsis', 'Respiratory Distress Syndrome', 'Neonatal Seizures', 'Necrotizing Enterocolitis (NEC)', 'Congenital Hypothyroidism', 'Umbilical Cord Infection (Omphalitis)', 'Neonatal Anemia']]) for (const dob of ['2026-09-09', '2026-10-10', '2026-10-19']) {
      const brief = svaraBrief({ dob, babyName: 'Aarav', neonatalConditions: conditions, language: 'हिन्दी' }, now, [], {}, 3760);
      expect(brief.length, dob).toBeLessThanOrEqual(3760);
      for (const q of todaysCheckin({ dob, neonatalConditions: conditions }, now).questions.filter((x) => ['feeding-well', 'convulsions', 'fast-breathing', 'chest-indrawing', 'moves-independently', 'hot-cold', 'temp-reading', 'yellow-palms'].includes(x.key ?? ''))) expect(brief, q.key).toContain(q.text.slice(-40));
      expect(brief).toContain('[Vaccination]'); expect(brief).toContain('[Caregiver concerns] Before we finish');
    }
  });
});

describe('vaccination reminders', () => {
  const all = undefined;
  it('asks about the birth doses from the first check-in, every day until confirmed', () => {
    for (const day of [1, 2, 9, 30]) expect(vaccinationQuestions(all, day)[0]).toBe('Has your baby received the birth vaccinations: BCG, Hepatitis B — Birth Dose and OPV-0?');
    expect(vaccinationQuestions(all, 9, { birth: true })).toEqual([]);
  });
  it('reminds on day 41 and follows up from day 42 until confirmed', () => {
    expect(vaccinationQuestions(all, 40, { birth: true })).toEqual([]);
    expect(vaccinationQuestions(all, 41, { birth: true })[0]).toMatch(/^A reminder: tomorrow, on day 42/);
    expect(vaccinationQuestions(all, 42, { birth: true })[0]).toMatch(/six-week vaccinations were due on day 42: OPV-1, Pentavalent-1, RVV-1, fIPV-1 and PCV-1/);
    expect(vaccinationQuestions(all, 42, { birth: true, sixWeek: true })).toEqual([]);
  });
  it('skips vaccines the nurse unticked', () => {
    expect(vaccinationQuestions(['bcg'], 1)).toEqual(['Has your baby received the birth vaccinations: BCG?']);
    expect(vaccinationQuestions([], 42)).toEqual([]);
  });
  it('puts vaccination before the day topics and keeps it outside the question bank', () => {
    const t = todaysCheckin({ dob: '2026-10-19' }, now);
    expect(t.questions[0]).toMatchObject({ source: 'vaccination', topic: 'Vaccination' });
    expect(todaysCheckin({ dob: '2026-10-19' }, now, [], { birth: true }).questions.some((q) => q.source === 'vaccination')).toBe(false);
  });
});
