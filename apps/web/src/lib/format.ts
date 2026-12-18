import { toLocalDate, addDays, diffDays } from '@levelup/shared';

export const browserTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
export const todayIso = (tz = 'Asia/Kolkata') => toLocalDate(new Date(), tz);

export function minutesLabel(min: number): string {
  if (!min) return '0m';
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
}

export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

const dateFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const shortFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const weekdayFmt = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

/** Format a YYYY-MM-DD (date-only) value without timezone drift. */
export function fmtDate(d: string | null | undefined, short = false): string {
  if (!d) return '—';
  const iso = d.length === 10 ? `${d}T00:00:00Z` : d;
  if (d.length !== 10) return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: short ? undefined : 'numeric' });
  return (short ? shortFmt : dateFmt).format(new Date(iso));
}
export const fmtLongDay = (d: string) => weekdayFmt.format(new Date(`${d}T00:00:00Z`));

export function fmtDateTime(d: string | null | undefined): string {
  if (!d) return '—';
  return new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

export function relativeDay(d: string | null | undefined, today: string): string {
  if (!d) return '';
  const n = diffDays(today, d.slice(0, 10));
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

export function greeting(hour = new Date().getHours()): string {
  if (hour < 5) return 'Burning the midnight oil';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export const pct = (n: number) => `${Math.round(n)}%`;
export { addDays, diffDays };

export const humanize = (s: string) => s.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
