/**
 * Date helpers. Instants are stored in UTC; "local dates" are ISO `YYYY-MM-DD`
 * strings computed in the owner's IANA timezone (default Asia/Kolkata).
 */
export const DEFAULT_TIMEZONE = 'Asia/Kolkata';
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();
function partsFormatter(tz: string): Intl.DateTimeFormat {
  let f = formatterCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    formatterCache.set(tz, f);
  }
  return f;
}

function zonedParts(instant: Date, tz: string) {
  const parts = partsFormatter(tz).formatToParts(instant);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return { y: get('year'), m: get('month'), d: get('day'), h: get('hour'), mi: get('minute'), s: get('second') };
}

/** Local calendar date (YYYY-MM-DD) of an instant in the given timezone. */
export function toLocalDate(instant: Date | string | number, tz: string = DEFAULT_TIMEZONE): string {
  const p = zonedParts(new Date(instant), tz);
  return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
}

/** Offset (ms) of the timezone from UTC at a given instant. */
function tzOffsetMs(instant: Date, tz: string): number {
  const p = zonedParts(instant, tz);
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s);
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** UTC instant at which the local date starts (00:00) in the timezone. */
export function startOfLocalDay(date: string, tz: string = DEFAULT_TIMEZONE): Date {
  const guess = new Date(`${date}T00:00:00Z`);
  const offset = tzOffsetMs(guess, tz);
  const candidate = new Date(guess.getTime() - offset);
  // Re-evaluate once to handle DST transitions.
  const offset2 = tzOffsetMs(candidate, tz);
  return offset2 === offset ? candidate : new Date(guess.getTime() - offset2);
}

/** [start, end) UTC range covering local dates from..to inclusive. */
export function localRange(from: string, to: string, tz: string = DEFAULT_TIMEZONE): { start: Date; end: Date } {
  return { start: startOfLocalDay(from, tz), end: startOfLocalDay(addDays(to, 1), tz) };
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Whole days from a to b (b - a). */
export function diffDays(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** 0 = Sunday … 6 = Saturday for an ISO date. */
export function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/** Monday-based start of week for the date. */
export function startOfWeek(date: string): string {
  const wd = weekdayOf(date);
  return addDays(date, wd === 0 ? -6 : 1 - wd);
}

export function startOfMonth(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

export function endOfMonth(date: string): string {
  const [y, m] = date.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${date.slice(0, 7)}-${String(last).padStart(2, '0')}`;
}

export function eachDay(from: string, to: string): string[] {
  const out: string[] = [];
  const n = diffDays(from, to);
  for (let i = 0; i <= n; i++) out.push(addDays(from, i));
  return out;
}

/** Convert a Date that represents a date-only column (UTC midnight) to ISO. */
export function dateOnly(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (typeof value === 'string') return value.slice(0, 10);
  return value.toISOString().slice(0, 10);
}

/** Convert ISO date to Date at UTC midnight for date-only DB columns. */
export function toDbDate(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}
