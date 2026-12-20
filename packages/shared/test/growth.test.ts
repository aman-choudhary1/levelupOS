import { describe, expect, it } from 'vitest';
import { capacity, fitDay, growthSchema, knowledge, matchSkills } from '../src/growth.js';

const today = '2026-12-19';
const exam = {
  key: 'test',
  kind: 'exam',
  title: 'Test',
  category: 'STUDY',
  priority: 96,
  intensity: 'deep' as const,
  minutes: 60,
  splittable: false,
};
const learn = { ...exam, kind: 'learn', priority: 85, minutes: 35, splittable: true };
describe('growth planning', () => {
  it('keeps a rest day empty and limits recovery to one day', () => {
    const profile = growthSchema.parse({ check: { date: today, energy: 'Minimum', minutes: 150, outcome: '' } });
    expect(capacity(profile, today, 200)).toBe(25);
    expect(capacity(profile, '2026-12-20', 200)).toBe(200);
    expect(capacity({ ...profile, check: { ...profile.check!, energy: 'Rest' } }, today, 200)).toBe(0);
    expect(fitDay([exam, learn], 'Balanced', 0).planned).toEqual([]);
  });
  it('changes order by mode and never shortens a timed assessment', () => {
    expect(fitDay([exam, learn], 'Exam', 60).planned[0]?.kind).toBe('exam');
    const job = fitDay([exam, learn], 'Job switch', 60);
    expect(job.planned[0]?.kind).toBe('learn');
    expect(job.overflow[0]?.minutes).toBe(60);
  });
  it('counts light work and rounding against the budget', () => {
    for (let budget = 0; budget < 160; budget++) {
      const result = fitDay([exam, learn, { ...learn, intensity: 'light', minutes: 22 }], 'Explore', budget);
      expect(result.planned.reduce((s, p) => s + p.minutes, 0)).toBeLessThanOrEqual(budget);
    }
  });
  it('matches whole skills and literal punctuation', () => {
    const hits = matchSkills('JavaScript, C++, nodejs and Postgres.', '');
    expect(hits).toEqual(expect.arrayContaining(['javascript', 'c++', 'node.js', 'postgresql']));
    expect(hits).not.toContain('java');
  });
  it('counts distinct practice days and shortens review after a hint', () => {
    const row = { title: 'SQL', tags: ['practice', 'independent', 'Explain'], createdAt: '2026-12-17' };
    expect(knowledge([row, row], today)[0]).toMatchObject({ successes: 1, due: '2026-12-20' });
    expect(knowledge([row, { ...row, createdAt: '2026-12-18' }], today)[0]?.due).toBe('2026-12-25');
    expect(knowledge([row, { ...row, tags: ['practice', 'hint', 'Solve'], createdAt: '2026-12-18' }], today)[0]).toMatchObject({
      ready: true,
      successes: 0,
    });
  });
});
