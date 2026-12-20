import { addDays, weekdayOf } from './dates.js';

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

export interface ParsedChatTask extends ParsedTask {
  dueDate: string;
  /** Minutes since local midnight of dueDate, when a time was given. */
  startMinute: number | null;
}

const CHAT_TIME =
  /\s(?:at\s)?(?:(subah|morning|dopahar|afternoon|shaam|sham|evening|raat|night)\s(?:ko\s)?)?(\d{1,2})(?::([0-5]\d))?\s?(am|pm|baje)\b/i;
const CLOCK_TIME = /\s(?:at\s)?([01]?\d|2[0-3]):([0-5]\d)\b/;

/**
 * Chat version of quick-add: everything parseQuickTask knows, plus Hinglish dates (aaj/kal/parso)
 * and times ("kal subah 7 baje", "6:30pm", "19:30"). No date means today, or tomorrow if that time
 * has passed. A bare "baje" reads 1-6 and 12 as afternoon and 7-11 as morning (evening once morning is over).
 */
export function parseChatTask(input: string, today: string, nowMinute: number): ParsedChatTask {
  let text = ` ${input.replace(/\s+/g, ' ')} `
    .replace(/\saaj\b/i, ' today')
    .replace(/\skal\b/i, ' tomorrow')
    .replace(/\sparson?\b/i, ' in 2 days');
  let minute: number | null = null;
  let nextDay = false;
  let bareMorning = false;

  const chat = text.match(CHAT_TIME);
  const clock = chat ? null : text.match(CLOCK_TIME);
  if (chat) {
    const period = chat[1]?.toLowerCase() ?? '';
    const hour = Number(chat[2]);
    const suffix = chat[4]!.toLowerCase();
    let h: number | null = null;
    if (suffix !== 'baje') {
      if (hour >= 1 && hour <= 12) h = (hour % 12) + (suffix === 'pm' ? 12 : 0);
    } else if (hour > 12 || hour === 0) {
      h = hour < 24 ? hour : null;
    } else if (/subah|morning/.test(period)) {
      h = hour % 12;
    } else if (/raat|night/.test(period) && (hour === 12 || hour <= 4)) {
      h = hour % 12;
      nextDay = true;
    } else if (/shaa?m|evening|raat|night/.test(period)) {
      h = (hour % 12) + 12;
    } else if (/dopahar|afternoon/.test(period)) {
      h = hour === 12 || hour >= 11 ? hour : hour + 12;
    } else if (hour <= 6 || hour === 12) {
      h = (hour % 12) + 12;
    } else {
      h = hour;
      bareMorning = true;
    }
    if (h !== null) {
      minute = h * 60 + Number(chat[3] ?? 0);
      text = text.replace(chat[0], ' ');
    }
  } else if (clock) {
    minute = Number(clock[1]) * 60 + Number(clock[2]);
    text = text.replace(clock[0], ' ');
  }

  const parsed = parseQuickTask(text, today);
  let dueDate = parsed.dueDate ?? today;
  if (minute !== null) {
    if (nextDay) dueDate = addDays(dueDate, 1);
    else if (dueDate === today && minute < nowMinute) {
      if (bareMorning && minute + 720 >= nowMinute) minute += 720;
      else if (!parsed.dueDate) dueDate = addDays(today, 1);
    }
  }
  return { ...parsed, dueDate, startMinute: minute };
}
