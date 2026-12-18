import { addDays, weekdayOf } from '@levelup/shared';

/**
 * Natural quick-add for tasks, e.g.
 *   "Revise DBMS normalisation tomorrow !high #study 45m"
 * Recognises: today/tomorrow/tonight/weekday names/"in N days"/YYYY-MM-DD,
 * !low/!medium/!high/!urgent, #study/#practice/#career/#project/#personal/#health,
 * durations like 30m, 1h, 1.5h.
 */
export interface ParsedTask {
  title: string;
  dueDate: string | null;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT' | null;
  category: 'STUDY' | 'PRACTICE' | 'CAREER' | 'PROJECT' | 'PERSONAL' | 'HEALTH' | null;
  estimatedMinutes: number | null;
}

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const SHORT = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export function parseQuickTask(input: string, today: string): ParsedTask {
  let text = ` ${input} `;
  let dueDate: string | null = null;
  let priority: ParsedTask['priority'] = null;
  let category: ParsedTask['category'] = null;
  let estimatedMinutes: number | null = null;

  const take = (re: RegExp, fn: (m: RegExpMatchArray) => void) => {
    const m = text.match(re);
    if (m) {
      fn(m);
      text = text.replace(m[0], ' ');
    }
  };

  take(/\s!(low|medium|med|high|urgent)\b/i, (m) => {
    const v = m[1].toLowerCase();
    priority = v === 'med' ? 'MEDIUM' : (v.toUpperCase() as ParsedTask['priority']);
  });
  take(/\s#(study|practice|career|project|personal|health)\b/i, (m) => (category = m[1].toUpperCase() as ParsedTask['category']));
  take(/\s(\d+(?:\.\d+)?)\s?(h|hr|hrs|hours?)\b/i, (m) => (estimatedMinutes = Math.round(parseFloat(m[1]) * 60)));
  if (estimatedMinutes === null) take(/\s(\d{1,3})\s?(m|min|mins|minutes?)\b/i, (m) => (estimatedMinutes = parseInt(m[1], 10)));
  take(/\s(\d{4}-\d{2}-\d{2})\b/, (m) => (dueDate = m[1]));
  if (!dueDate) take(/\s(today|tonight)\b/i, () => (dueDate = today));
  if (!dueDate) take(/\s(tomorrow|tmrw|tmr)\b/i, () => (dueDate = addDays(today, 1)));
  if (!dueDate) take(/\sin\s(\d{1,3})\s?days?\b/i, (m) => (dueDate = addDays(today, parseInt(m[1], 10))));
  if (!dueDate) take(/\snext week\b/i, () => (dueDate = addDays(today, 7)));
  if (!dueDate)
    take(/\s(?:on\s)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tue|wed|thu|fri|sat)\b/i, (m) => {
      const w = m[1].toLowerCase();
      const target = DAYS.indexOf(w) >= 0 ? DAYS.indexOf(w) : SHORT.indexOf(w);
      const diff = (target - weekdayOf(today) + 7) % 7 || 7;
      dueDate = addDays(today, diff);
    });

  return { title: text.replace(/\s+/g, ' ').trim(), dueDate, priority, category, estimatedMinutes };
}
