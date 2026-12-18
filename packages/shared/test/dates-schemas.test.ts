import { describe, expect, it } from 'vitest';
import { toLocalDate, startOfLocalDay, startOfWeek, endOfMonth, isIsoDate, addDays } from '../src/dates.js';
import { createQuestionSchema, importQuestionsSchema, createJobSchema, preferencesSchema } from '../src/schemas.js';

describe('timezone-aware local dates', () => {
  it('IST midnight boundary', () => {
    // 18:29:59Z = 23:59:59 IST; 18:30Z = 00:00 next day IST
    expect(toLocalDate('2026-12-07T18:29:59Z', 'Asia/Kolkata')).toBe('2026-12-07');
    expect(toLocalDate('2026-12-07T18:30:00Z', 'Asia/Kolkata')).toBe('2026-12-08');
  });
  it('start of local day', () => {
    expect(startOfLocalDay('2026-12-08', 'Asia/Kolkata').toISOString()).toBe('2026-12-07T18:30:00.000Z');
    expect(startOfLocalDay('2026-07-01', 'America/New_York').toISOString()).toBe('2026-07-01T04:00:00.000Z');
  });
  it('helpers', () => {
    expect(startOfWeek('2026-12-13')).toBe('2026-12-07');
    expect(endOfMonth('2028-02-10')).toBe('2028-02-29');
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('schemas', () => {
  it('question requires exactly one correct option', () => {
    const base = { section: 'TECHNICAL', stem: 'What is 2+2?' } as const;
    expect(
      createQuestionSchema.safeParse({ ...base, options: [{ text: '4', isCorrect: true }, { text: '5', isCorrect: true }] }).success,
    ).toBe(false);
    expect(
      createQuestionSchema.safeParse({ ...base, options: [{ text: '4', isCorrect: true }, { text: '5', isCorrect: false }] }).success,
    ).toBe(true);
  });
  it('import rejects out-of-range correctIndex and wrong version', () => {
    const q = { section: 'GENERAL', stem: 'Pick one', options: ['a', 'b'], correctIndex: 2 };
    expect(importQuestionsSchema.safeParse({ payload: { schemaVersion: 1, questions: [q] } }).success).toBe(false);
    expect(importQuestionsSchema.safeParse({ payload: { schemaVersion: 2, questions: [{ ...q, correctIndex: 0 }] } }).success).toBe(false);
  });
  it('rejects javascript: URLs', () => {
    expect(createJobSchema.safeParse({ company: 'X', role: 'Y', url: 'javascript:alert(1)' }).success).toBe(false);
    expect(createJobSchema.safeParse({ company: 'X', role: 'Y', url: '' }).success).toBe(true);
  });
  it('preferences defaults', () => {
    expect(preferencesSchema.parse({}).dailyPracticeTarget).toBe(40);
  });
});
