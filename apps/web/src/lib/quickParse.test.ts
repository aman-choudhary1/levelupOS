import { describe, expect, it } from 'vitest';
import { parseQuickTask } from './quickParse';

describe('parseQuickTask', () => {
  const today = '2026-12-07'; // Monday
  it('parses date, priority, category and estimate', () => {
    expect(parseQuickTask('Revise DBMS normalisation tomorrow !high #study 45m', today)).toEqual({
      title: 'Revise DBMS normalisation',
      dueDate: '2026-12-08',
      priority: 'HIGH',
      category: 'STUDY',
      estimatedMinutes: 45,
    });
  });
  it('weekday names resolve to the next occurrence', () => {
    expect(parseQuickTask('Mock test fri', today).dueDate).toBe('2026-12-11');
    expect(parseQuickTask('Gym on monday', today).dueDate).toBe('2026-12-14');
  });
  it('hours and explicit dates', () => {
    const p = parseQuickTask('Build portfolio 1.5h 2027-01-03', today);
    expect(p).toMatchObject({ title: 'Build portfolio', estimatedMinutes: 90, dueDate: '2027-01-03' });
  });
  it('plain text stays untouched', () => {
    expect(parseQuickTask('Read OS chapter 3', today)).toEqual({ title: 'Read OS chapter 3', dueDate: null, priority: null, category: null, estimatedMinutes: null });
  });
});
