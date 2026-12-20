import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { orderCourse, reviewSchedule, developerKeys, developerPath, type StudyQuestion } from '../src/ai-path.js';

const course = JSON.parse(readFileSync(new URL('../../../data/ai-from-scratch.json', import.meta.url), 'utf8')) as {
  phases: { number: number; slug: string; lessons: { slug: string }[] }[];
};
const reader = JSON.parse(readFileSync(new URL('../../../data/ai-reader.json', import.meta.url), 'utf8')) as {
  license: string;
  docs: Record<string, { body: string; quiz?: StudyQuestion[] | { questions: StudyQuestion[] } }>;
};
it('maps every lesson and all developer stages to pinned material', () => {
  const keys = new Set<string>();
  for (const phase of course.phases)
    for (const l of phase.lessons) {
      keys.add(phase.number + '/' + l.slug);
      const doc = reader.docs[phase.slug + '/' + l.slug]!;
      expect(doc.body.trim().length).toBeGreaterThan(100);
      const qs = Array.isArray(doc.quiz) ? doc.quiz : (doc.quiz?.questions ?? []);
      for (const q of qs) expect(q.options[q.correct]?.length).toBeGreaterThan(0);
    }
  expect(reader.license).toContain('Rohit Ghumare');
  expect(keys.size).toBe(542);
  expect(developerKeys.length).toBe(100);
  expect(new Set(developerKeys).size).toBe(100);
  expect(developerKeys.every((k) => keys.has(k))).toBe(true);
  expect(developerKeys[0]).toBe('2/what-is-machine-learning');
  expect(developerKeys.at(-1)).toBe('19/personal-ai-tutor');
  expect(developerPath.every((u) => u.tests.includes('assert') && u.build.length > 20)).toBe(true);
});

it('starts deep study with ML and maths, keeping all capstones and skipping setup', () => {
  const all = course.phases.flatMap((p) => p.lessons.map((l) => ({ key: p.number + '/' + l.slug, inJobPath: false })));
  const deep = orderCourse(all, 'deep');
  expect(new Set(deep.map((l) => l.key)).size).toBe(529);
  expect(deep[0]?.key).toBe('2/what-is-machine-learning');
  expect(deep[1]?.key).toMatch(/^1\//);
  expect(deep.filter((l) => l.key.startsWith('19/'))).toHaveLength(85);
  expect(orderCourse(all, 'developer').map((l) => l.key)).toEqual(developerKeys);
});
it('uses the last recall each day and resets after a retry', () => {
  const first = { date: '2026-12-31', pass: true };
  const second = { date: '2027-01-03', pass: true };
  expect(reviewSchedule([first, first]).due).toBe('2027-01-03');
  expect(reviewSchedule([first, second]).due).toBe('2027-01-10');
  expect(reviewSchedule([first, second, { ...second, pass: false }])).toMatchObject({ due: '2027-01-04', reviews: 0 });
});
