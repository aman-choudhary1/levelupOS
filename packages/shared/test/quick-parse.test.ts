import { describe, expect, it } from 'vitest';
import { parseChatTask, parseQuickTask } from '../src/index.js';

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

describe('parseChatTask', () => {
  const today = '2026-12-07'; // Monday
  const at = (text: string, now = 9 * 60) => {
    const p = parseChatTask(text, today, now);
    return [p.title, p.dueDate, p.startMinute];
  };
  it('understands Hinglish dates and times', () => {
    expect(at('kal 7 baje DBMS revise')).toEqual(['DBMS revise', '2026-12-08', 420]);
    expect(at('kal subah 6:30 baje run')).toEqual(['run', '2026-12-08', 390]);
    expect(at('aaj shaam 7 baje gym')).toEqual(['gym', today, 19 * 60]);
    expect(at('dopahar 2 baje lunch')).toEqual(['lunch', today, 14 * 60]);
    expect(at('parso mock test')).toEqual(['mock test', '2026-12-09', null]);
    expect(at('raat 9 baje recall')).toEqual(['recall', today, 21 * 60]);
    expect(at('aaj raat 12 baje backup')).toEqual(['backup', '2026-12-08', 0]);
  });
  it('supports am/pm and 24-hour clocks together with the normal quick-add tags', () => {
    expect(at('call 5pm')).toEqual(['call', today, 17 * 60]);
    expect(at('12 am check')).toEqual(['check', '2026-12-08', 0]);
    expect(parseChatTask('Mock fri at 19:30 45m !high #study', today, 0)).toEqual({
      title: 'Mock',
      dueDate: '2026-12-11',
      startMinute: 1170,
      estimatedMinutes: 45,
      priority: 'HIGH',
      category: 'STUDY',
    });
  });
  it('resolves times that already passed', () => {
    expect(at('8 baje padhna', 10 * 60)).toEqual(['padhna', today, 20 * 60]);
    expect(at('8 baje padhna', 21 * 60)).toEqual(['padhna', '2026-12-08', 480]);
    expect(at('call 9am', 10 * 60)).toEqual(['call', '2026-12-08', 540]);
    expect(at('kal 8 baje padhna', 21 * 60)).toEqual(['padhna', '2026-12-08', 480]);
  });
  it('defaults to today and leaves ordinary words and numbers alone', () => {
    expect(at('Read OS chapter 3')).toEqual(['Read OS chapter 3', today, null]);
    expect(at('kalman filter notes')).toEqual(['kalman filter notes', today, null]);
  });
});
