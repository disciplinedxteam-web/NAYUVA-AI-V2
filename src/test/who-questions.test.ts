import { describe, expect, it } from 'vitest';
import { todaysCheckin, svaraBrief, conditionQuestions, CHECKIN_QUESTION_LIMIT } from '@/lib/day-protocol';
import { WHO_BANK, dangerScreen } from '@/lib/who-question-bank';
import { vaccinationQuestions } from '@/lib/vaccination';

const at = (iso: string) => new Date(iso).getTime();
const now = at('2026-10-19T10:00:00+05:30');

describe('WHO-based Svara questions', () => {
  it('holds the twelve condition groups of the supplied question bank', () => {
    expect(WHO_BANK).toHaveLength(12);
    expect(WHO_BANK.map((s) => s.questions.length)).toEqual([6, 6, 5, 6, 4, 4, 4, 5, 2, 1, 6, 7]);
  });
  it('asks one lead bank question for each Care Plan day topic', () => {
    const feeding = todaysCheckin({ dob: '2026-10-19' }, now).questions.filter((q) => q.topic === 'Feeding');
    expect(feeding.map((q) => q.text)).toEqual(['How many times has your baby fed during the last 24 hours?']);
  });
  it('screens every universal danger sign in one safety question in every check-in, and asks which one only after a yes', () => {
    for (const dob of ['2026-10-19', '2026-10-05', '2026-09-08']) {
      const danger = todaysCheckin({ dob, neonatalConditions: ['Neonatal Sepsis', 'Neonatal Jaundice'] }, now, [{ title: 'Cord', finding: 'Redness', status: 'Concern' }]).questions.filter((q) => q.source === 'danger');
      expect(danger.map((q) => [q.key, !!q.onlyIfYes]), dob).toEqual([['danger-screen', false], ['danger-detail', true]]);
      for (const sign of ['had fits', 'breathing very fast', 'chest pulling in', 'stopped feeding well', 'moved only when touched', 'very hot or cold', 'yellow palms or soles']) expect(danger[0]?.text, `${dob} ${sign}`).toContain(sign);
    }
    // Yellow skin or eyes is a danger sign in the first 24 hours only.
    expect(dangerScreen(1)[0]?.text).toContain('yellow skin or eyes');
    expect(dangerScreen(2)[0]?.text).not.toContain('yellow skin or eyes');
  });
  it('keeps every check-in to five questions or fewer, whatever the day, conditions or last concern', () => {
    const conditions = ['Neonatal Jaundice', 'Neonatal Sepsis', 'Respiratory Distress Syndrome', 'Neonatal Seizures', 'Umbilical Cord Infection (Omphalitis)'];
    const previous = [{ title: 'Cord', finding: 'Redness', status: 'Concern' }, { title: 'Feeding', finding: 'Fewer feeds', status: 'Concern' }];
    for (let day = 1; day <= 42; day++) {
      const dob = new Date(now - (day - 1) * 86400000).toISOString().slice(0, 10);
      for (const plan of [{ dob }, { dob, neonatalConditions: conditions }]) for (const before of [[], previous]) {
        const t = todaysCheckin(plan, now, before);
        // Day 42 can carry two mandatory vaccination questions, which are never dropped.
        const due = t.questions.filter((q) => q.source === 'vaccination').length;
        expect(t.questions.filter((q) => !q.onlyIfYes).length, `day ${day}`).toBeLessThanOrEqual(Math.max(CHECKIN_QUESTION_LIMIT, due + 2));
        expect(t.questions.at(-1)?.source).toBe('final');
        expect(t.questions.some((q) => q.key === 'danger-screen')).toBe(true);
      }
    }
  });
  it('takes the noted conditions in turn, so each one is asked about across the days', () => {
    const topics = new Set<string>();
    for (let day = 2; day <= 7; day++) { const dob = new Date(now - (day - 1) * 86400000).toISOString().slice(0, 10); for (const q of todaysCheckin({ dob, neonatalConditions: ['Neonatal Jaundice', 'Respiratory Distress Syndrome', 'Umbilical Cord Infection (Omphalitis)'] }, now, [], { birth: true }).questions) if (q.source === 'condition') topics.add(q.topic); }
    for (const topic of ['Breathing', 'Skin and eye colour', 'Umbilical cord']) expect([...topics]).toContain(topic);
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
  it('keeps the safety check, vaccination and the final question in the brief even with many conditions', () => {
    const conditions = ['Neonatal Jaundice', 'Neonatal Sepsis', 'Respiratory Distress Syndrome', 'Neonatal Seizures', 'Necrotizing Enterocolitis (NEC)', 'Congenital Hypothyroidism', 'Umbilical Cord Infection (Omphalitis)'];
    for (const dob of ['2026-10-19', '2026-10-10', '2026-09-08']) {
      const brief = svaraBrief({ dob, babyName: 'Aarav', neonatalConditions: conditions, language: 'हिन्दी' }, now, [], {}, 3760);
      expect(brief.length, dob).toBeLessThanOrEqual(3760);
      expect(brief).toContain('[Safety check] A quick safety check.');
      expect(brief).toContain('[Vaccination]'); expect(brief).toContain('[Caregiver concerns] Before we finish');
      expect(brief).toContain('Never diagnose');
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
