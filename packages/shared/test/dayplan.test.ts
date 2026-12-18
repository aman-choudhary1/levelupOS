import { describe, expect, it } from 'vitest';
import { DEFAULT_ENERGY, buildDayPlan, energyProfile, type PlanItem } from '../src/dayplan.js';

const opts = { dayStart: 7 * 60, dayEnd: 22 * 60, breakMinutes: 10, maxBlockMinutes: 90, energy: DEFAULT_ENERGY };
const item = (key: string, minutes: number, intensity: 'deep' | 'light', priority: number, extra: Partial<PlanItem> = {}): PlanItem => ({
  key,
  title: key,
  minutes,
  intensity,
  priority,
  kind: 'task',
  category: 'STUDY',
  ...extra,
});

describe('buildDayPlan', () => {
  it('puts deep work in peak hours and light work in low-energy slots', () => {
    const r = buildDayPlan([item('dsa', 60, 'deep', 90), item('gk', 30, 'light', 50)], [], opts);
    const dsa = r.blocks.find((b) => b.key === 'dsa')!;
    const gk = r.blocks.find((b) => b.key === 'gk')!;
    expect(dsa.start).toBeGreaterThanOrEqual(9 * 60);
    expect(dsa.end).toBeLessThanOrEqual(12 * 60);
    // Lowest-energy window inside 07:00–22:00 on the default curve is the 14:00 post-lunch dip.
    expect(gk.start).toBe(14 * 60);
    expect(r.overflow).toEqual([]);
  });

  it('respects busy blocks, breaks and never overlaps', () => {
    const r = buildDayPlan(
      [item('a', 90, 'deep', 90), item('b', 90, 'deep', 80), item('c', 60, 'deep', 70)],
      [{ start: 9 * 60, end: 11 * 60, title: 'Interview' }],
      opts,
    );
    const all = [...r.blocks].sort((x, y) => x.start - y.start);
    for (const b of all) expect(b.end <= 9 * 60 || b.start >= 11 * 60 + 10).toBe(true);
    for (let i = 1; i < all.length; i++) expect(all[i].start).toBeGreaterThanOrEqual(all[i - 1].end + 10);
  });

  it('splits long items into focus-sized blocks', () => {
    const r = buildDayPlan([item('study', 200, 'deep', 90)], [], opts);
    expect(r.blocks.length).toBe(3);
    expect(r.blocks.every((b) => b.minutes <= 90)).toBe(true);
    expect(r.plannedMinutes).toBe(200);
  });

  it('plans only the rest of the day and reports what does not fit', () => {
    const r = buildDayPlan([item('mock', 130, 'deep', 95, { splittable: false }), item('rev', 30, 'light', 60)], [], { ...opts, now: 20 * 60 + 13 });
    expect(r.blocks.every((b) => b.start >= 20 * 60 + 15)).toBe(true);
    expect(r.overflow.map((o) => o.key)).toContain('mock');
    expect(r.blocks.map((b) => b.key)).toContain('rev');
  });
});

describe('energyProfile', () => {
  it('uses the default curve without enough data', () => {
    const p = energyProfile([{ startMinute: 600, minutes: 30 }]);
    expect(p.personalized).toBe(false);
    expect(p.curve).toEqual(DEFAULT_ENERGY);
  });
  it('learns personal peak hours from sessions', () => {
    const night = Array.from({ length: 10 }, () => ({ startMinute: 21 * 60, minutes: 60 }));
    const p = energyProfile(night);
    expect(p.personalized).toBe(true);
    expect(p.peakHours).toContain(21);
    expect(p.curve[21]).toBeGreaterThan(p.curve[10]);
  });
});
