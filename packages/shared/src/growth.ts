import { z } from 'zod';
import type { PlanItem } from './dayplan.js';
import { addDays } from './dates.js';

export const modes = ['Balanced', 'Job switch', 'Interview', 'Exam', 'Explore'] as const;
export const growthSchema = z.object({
  mode: z.enum(modes).default('Balanced'),
  role: z.string().trim().max(100).default(''),
  skills: z.string().max(1500).default(''),
  targets: z.string().max(1500).default(''),
  deadline: z.string().date().or(z.literal('')).default(''),
  goal: z.string().trim().max(160).default(''),
  check: z
    .object({
      date: z.string().date(),
      energy: z.enum(['Minimum', 'Normal', 'High', 'Rest']),
      minutes: z.number().int().min(0).max(1440),
      outcome: z.string().trim().max(160),
    })
    .optional(),
});
export type Growth = z.infer<typeof growthSchema>;

export function capacity(profile: Growth, date: string, fallback: number) {
  const check = profile.check;
  if (!check || check.date !== date) return fallback;
  if (check.energy === 'Rest') return 0;
  return check.energy === 'Minimum' ? Math.min(25, check.minutes) : check.minutes;
}

// Reserve the first slot for the chosen goal. Never truncate a real task or a timed test.
export function fitDay(items: PlanItem[], mode: Growth['mode'], available: number) {
  const planned: PlanItem[] = [];
  const overflow: PlanItem[] = [];
  const priorities: Record<Growth['mode'], string[]> = {
    Balanced: ['outcome', 'recall', 'learn'],
    'Job switch': ['outcome', 'follow', 'learn', 'dsa', 'recall', 'english'],
    Interview: ['outcome', 'mock', 'recall', 'english', 'dsa', 'learn'],
    Exam: ['outcome', 'exam', 'revision'],
    Explore: ['outcome', 'learn', 'recall', 'playlist'],
  };
  const ranked = items
    .map((item) => {
      const index = priorities[mode].indexOf(item.kind);
      const secondaryExam = item.kind === 'exam' && !['Balanced', 'Exam'].includes(mode);
      const priority = index < 0 ? (secondaryExam ? item.priority - 15 : item.priority) : Math.max(item.priority, 100 - index);
      return { ...item, priority };
    })
    .sort((a, b) => b.priority - a.priority);
  let left = Math.max(0, Math.floor(available / 5) * 5);
  for (const item of ranked) {
    const minutes = Math.ceil(item.minutes / 5) * 5;
    const flexible = item.kind !== 'task' && item.splittable !== false;
    const take = minutes <= left ? minutes : flexible && left >= 5 ? left : 0;
    if (take) planned.push({ ...item, minutes: take, splittable: flexible });
    if (take < minutes) overflow.push({ ...item, minutes: minutes - take });
    left -= take;
  }
  return { planned, overflow };
}

export const splitSkills = (s: string) => [
  ...new Set(
    s
      .toLowerCase()
      .split(/[,;\n]/)
      .map((x) => x.trim())
      .filter(Boolean),
  ),
];
const vocabulary =
  'typescript,javascript,react,angular,vue,node.js,express,java,spring boot,python,fastapi,django,c#,c++,go,rust,.net,sql,postgresql,mysql,mongodb,redis,kafka,aws,azure,gcp,docker,kubernetes,terraform,linux,git,ci/cd,rest,graphql,system design,microservices,data structures,algorithms,machine learning,pytorch,excel,power bi,communication,leadership,testing';
export function matchSkills(text: string, custom: string) {
  const words = text
    .toLowerCase()
    .replace(/nodejs/g, 'node.js')
    .replace(/postgres\b/g, 'postgresql');
  return splitSkills(vocabulary + ',' + custom).filter((skill) => {
    const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp('(?:^|[^a-z0-9])' + escaped + '(?=$|[^a-z0-9])').test(words);
  });
}

export type Evidence = { title: string; tags: string[]; createdAt: string };
export function knowledge(records: Evidence[], today: string) {
  const groups = new Map<string, Evidence[]>();
  for (const r of records) {
    if (!r.tags.includes('practice')) continue;
    const key = r.title.trim().toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.values()]
    .map((rows) => {
      rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const last = rows[0]!;
      const days = new Set<string>();
      for (const row of rows) {
        if (!row.tags.includes('independent')) break;
        days.add(row.createdAt.slice(0, 10));
      }
      const retained = rows.some(
        (row, index) =>
          row.tags.includes('independent') &&
          rows
            .slice(index + 1)
            .some((older) => older.tags.includes('independent') && addDays(older.createdAt.slice(0, 10), 7) <= row.createdAt.slice(0, 10)),
      );
      const interval = [1, 3, 7, 14, 30][Math.min(4, days.size)]!;
      const due = addDays(last.createdAt.slice(0, 10), interval);
      return {
        retained,
        title: last.title,
        successes: days.size,
        due,
        ready: due <= today,
        attempts: rows.length,
        stages: [...new Set(rows.filter((r) => r.tags.includes('independent')).map((r) => r.tags[2]))],
      };
    })
    .sort((a, b) => a.due.localeCompare(b.due));
}
