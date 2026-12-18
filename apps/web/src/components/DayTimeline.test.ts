import { describe, expect, it } from 'vitest';
import { findConflicts, firstFreeSlot } from './DayTimeline';

describe('timeline helpers', () => {
  it('finds overlapping blocks only', () => {
    const c = findConflicts([
      { id: 'a', start: 540, minutes: 60 },
      { id: 'b', start: 590, minutes: 30 },
      { id: 'c', start: 620, minutes: 30 },
      { id: 'd', start: 700, minutes: 10 },
    ]);
    expect([...c].sort()).toEqual(['a', 'b']);
  });
  it('finds the first free snapped slot with a gap, or null', () => {
    const busy = [{ start: 540, minutes: 60 }];
    expect(firstFreeSlot(busy, 30, 523, 1000, 5)).toBe(605);
    expect(firstFreeSlot(busy, 30, 480, 1000, 5)).toBe(480);
    expect(firstFreeSlot(busy, 120, 480, 620, 0)).toBeNull();
  });
});
