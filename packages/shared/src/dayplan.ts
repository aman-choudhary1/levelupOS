/**
 * Smart daily planner (pure, deterministic). All times are minutes from local midnight.
 *
 * - Items are split into focus-sized chunks, then placed by priority.
 * - "deep" work goes into the free slot with the HIGHEST personal energy,
 *   "light" work into the LOWEST-energy slot that fits (earliest on ties).
 * - Fixed (busy) blocks are respected; a short break is kept after each planned block.
 * - Whatever does not fit is returned as overflow — nothing is silently dropped.
 */

export type Intensity = 'deep' | 'light';

export interface PlanItem {
  key: string;
  title: string;
  minutes: number;
  intensity: Intensity;
  /** Higher is scheduled first (0–100). */
  priority: number;
  kind: string;
  category: string;
  taskId?: string | null;
  topicId?: string | null;
  description?: string | null;
  /** Long items may be split into several focus blocks (default true). */
  splittable?: boolean;
}

export interface BusyBlock {
  start: number;
  end: number;
  title: string;
  taskId?: string | null;
}

export interface PlanOptions {
  dayStart: number;
  dayEnd: number;
  /** When planning the rest of today, nothing is placed before this minute. */
  now?: number | null;
  breakMinutes: number;
  maxBlockMinutes: number;
  /** 24 values in 0..1 — how well you focus in each hour. */
  energy: number[];
}

export interface PlannedBlock extends PlanItem {
  start: number;
  end: number;
  part: number;
  parts: number;
}

export interface DayPlanResult {
  blocks: PlannedBlock[];
  overflow: PlanItem[];
  freeMinutes: number;
  plannedMinutes: number;
}

const STEP = 5;
const MIN_CHUNK = 20;

type Interval = [number, number];

function subtract(free: Interval[], [s, e]: Interval): Interval[] {
  const out: Interval[] = [];
  for (const [a, b] of free) {
    if (e <= a || s >= b) out.push([a, b]);
    else {
      if (s > a) out.push([a, s]);
      if (e < b) out.push([e, b]);
    }
  }
  return out.filter(([a, b]) => b - a >= STEP);
}

const roundUp = (n: number) => Math.ceil(n / STEP) * STEP;

/** Mean energy over [start, end). */
export function energyOver(energy: number[], start: number, end: number): number {
  let sum = 0;
  let n = 0;
  for (let m = start; m < end; m += STEP) {
    sum += energy[Math.floor(m / 60) % 24] ?? 0.5;
    n++;
  }
  return n ? sum / n : 0;
}

function chunk(item: PlanItem, max: number): PlanItem[][] {
  const minutes = Math.max(STEP, roundUp(item.minutes));
  if (item.splittable === false || minutes <= max) return [[{ ...item, minutes }]];
  const parts = Math.ceil(minutes / max);
  const size = roundUp(minutes / parts);
  const out: PlanItem[] = [];
  let left = minutes;
  for (let i = 0; i < parts; i++) {
    const m = Math.min(size, left);
    out.push({ ...item, minutes: m });
    left -= m;
  }
  return [out];
}

export function buildDayPlan(items: PlanItem[], busy: BusyBlock[], opts: PlanOptions): DayPlanResult {
  const start = Math.max(opts.dayStart, opts.now != null ? roundUp(opts.now) : opts.dayStart);
  let free: Interval[] = start < opts.dayEnd ? [[start, opts.dayEnd]] : [];
  for (const b of busy) free = subtract(free, [b.start, b.end + opts.breakMinutes]);
  const freeMinutes = free.reduce((s, [a, b]) => s + (b - a), 0);

  const sorted = [...items].sort((a, b) => b.priority - a.priority || (a.intensity === b.intensity ? 0 : a.intensity === 'deep' ? -1 : 1));
  const blocks: PlannedBlock[] = [];
  const overflow: PlanItem[] = [];

  for (const item of sorted) {
    const [chunks] = chunk(item, opts.maxBlockMinutes);
    let placedMinutes = 0;
    chunks.forEach((c, idx) => {
      let need = c.minutes;
      // If the full chunk does not fit anywhere, try a smaller (but still useful) piece.
      while (need >= Math.min(MIN_CHUNK, c.minutes)) {
        let best: { s: number; score: number } | null = null;
        for (const [a, b] of free) {
          for (let s = a; s + need <= b; s += STEP) {
            const e = energyOver(opts.energy, s, s + need);
            const score = c.intensity === 'deep' ? e : -e;
            if (!best || score > best.score + 1e-9) best = { s, score };
          }
        }
        if (best) {
          blocks.push({ ...c, minutes: need, start: best.s, end: best.s + need, part: idx + 1, parts: chunks.length });
          free = subtract(free, [best.s - opts.breakMinutes, best.s + need + opts.breakMinutes]);
          placedMinutes += need;
          break;
        }
        if (c.splittable === false) break;
        need -= STEP * 2;
      }
    });
    const missing = roundUp(item.minutes) - placedMinutes;
    if (missing >= STEP) overflow.push({ ...item, minutes: missing });
  }

  blocks.sort((a, b) => a.start - b.start);
  return { blocks, overflow, freeMinutes, plannedMinutes: blocks.reduce((s, b) => s + b.minutes, 0) };
}

/** Typical focus curve used until enough personal data exists (morning peak, post-lunch dip, evening rebound). */
export const DEFAULT_ENERGY = [
  0.1, 0.05, 0.05, 0.05, 0.1, 0.25, 0.45, 0.7, 0.85, 0.95, 1, 0.95, 0.8, 0.6, 0.5, 0.55, 0.7, 0.8, 0.85, 0.8, 0.7, 0.55, 0.4, 0.2,
];

/**
 * Personal focus curve from finished study sessions (local start minute + length).
 * Needs at least `minSessions` sessions; blends 70% personal with 30% default to stay stable.
 */
export function energyProfile(sessions: { startMinute: number; minutes: number }[], minSessions = 8) {
  const perHour = new Array(24).fill(0);
  for (const s of sessions) {
    let m = s.startMinute;
    let left = s.minutes;
    while (left > 0) {
      const h = Math.floor(m / 60) % 24;
      const inHour = Math.min(left, 60 - (m % 60));
      perHour[h] += inHour;
      left -= inHour;
      m += inHour;
    }
  }
  const max = Math.max(...perHour);
  const personalized = sessions.length >= minSessions && max > 0;
  const curve = personalized ? perHour.map((v, h) => Math.round((0.7 * (v / max) + 0.3 * DEFAULT_ENERGY[h]) * 100) / 100) : [...DEFAULT_ENERGY];
  const ranked = curve.map((v, h) => ({ v, h })).sort((a, b) => b.v - a.v);
  return { curve, personalized, sessions: sessions.length, peakHours: ranked.slice(0, 3).map((x) => x.h).sort((a, b) => a - b), minutesByHour: perHour.map(Math.round) };
}

export const toClock = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
export const fromClock = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
