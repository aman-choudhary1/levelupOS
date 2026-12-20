/**
 * "AI Engineering from Scratch" (free, MIT-licensed course) as its own trackable section.
 * Installed per owner as a CUSTOM roadmap: one subject per phase, one topic per lesson.
 * Installing is idempotent and additive: new lessons in the data file are added, nothing is overwritten.
 */
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { orderCourse, reviewSchedule, type CourseEvidence, addDays, toLocalDate, type CoursePath, type Reading } from '@levelup/shared';
import { prisma } from '../db.js';
import { DATA_DIR } from './seed.js';

export const COURSE_KEY = 'aiefs';

const courseSchema = z.object({
  schemaVersion: z.literal(1),
  key: z.literal(COURSE_KEY),
  title: z.string(),
  source: z.object({ site: z.string().url(), repo: z.string().url(), licence: z.string(), author: z.string(), checkedOn: z.string() }),
  baseUrl: z.string().url(),
  jobPath: z.array(z.string()),
  phases: z.array(
    z.object({
      slug: z.string().regex(/^[a-z0-9-]+$/),
      number: z.number().int(),
      title: z.string(),
      lessons: z.array(
        z.object({
          slug: z.string().regex(/^[a-z0-9-]+$/),
          title: z.string().min(1),
          kind: z.string(),
          minutes: z.number().int().positive().nullable(),
        }),
      ),
    }),
  ),
});
export type CourseFile = z.infer<typeof courseSchema>;

let cached: CourseFile | null = null;
export function loadCourse(dataDir = DATA_DIR): CourseFile {
  if (cached && dataDir === DATA_DIR) return cached;
  const parsed = courseSchema.parse(JSON.parse(fs.readFileSync(path.join(dataDir, 'ai-from-scratch.json'), 'utf8')));
  if (dataDir === DATA_DIR) cached = parsed;
  return parsed;
}

export const lessonUrl = (c: CourseFile, phase: string, lesson: string) => `${c.baseUrl}${phase}/${lesson}`;

export interface CourseMeta {
  course: typeof COURSE_KEY;
  autoRevisions: boolean;
  path: CoursePath;
}
const readMeta = (m: Prisma.JsonValue): CourseMeta => {
  const o = (m && typeof m === 'object' && !Array.isArray(m) ? m : {}) as Record<string, unknown>;
  return {
    course: COURSE_KEY,
    autoRevisions: o.autoRevisions === true,
    path: o.path === 'deep' || o.path === 'developer' || o.path === 'all' ? o.path : 'job',
  };
};

export async function findCourseRoadmap(ownerId: string) {
  return prisma.roadmap.findUnique({ where: { ownerId_seedKey: { ownerId, seedKey: COURSE_KEY } } });
}

export async function installCourse(ownerId: string, dataDir = DATA_DIR) {
  const c = loadCourse(dataDir);
  let added = 0;
  await prisma.$transaction(
    async (tx) => {
      let rm = await tx.roadmap.findUnique({ where: { ownerId_seedKey: { ownerId, seedKey: COURSE_KEY } } });
      if (!rm) {
        rm = await tx.roadmap.create({
          data: {
            ownerId,
            seedKey: COURSE_KEY,
            title: c.title,
            kind: 'CUSTOM',
            color: '#8B5CF6',
            description: `Free, open-source course by ${c.source.author} (${c.source.licence} licence). ${c.phases.length} phases, ${c.phases.reduce((s, p) => s + p.lessons.length, 0)} lessons. ${c.source.site}`,
            meta: { course: COURSE_KEY, autoRevisions: false, path: 'deep' },
          },
        });
      }
      for (const p of c.phases) {
        let s = await tx.subject.findUnique({ where: { roadmapId_seedKey: { roadmapId: rm.id, seedKey: p.slug } } });
        if (!s) s = await tx.subject.create({ data: { roadmapId: rm.id, seedKey: p.slug, title: `${p.number}. ${p.title}`, order: p.number } });
        const r = await tx.topic.createMany({
          data: p.lessons.map((l, i) => ({
            subjectId: s.id,
            seedKey: l.slug,
            title: l.title,
            order: i,
            estimatedMinutes: l.minutes,
            details: `${l.kind} · ~${l.minutes ?? '?'} min · ${lessonUrl(c, p.slug, l.slug)}`,
            provenance: 'AI Engineering from Scratch (MIT)',
          })),
          skipDuplicates: true,
        });
        added += r.count;
      }
    },
    { timeout: 60_000 },
  );
  return { added };
}

export async function updateCourseSettings(ownerId: string, input: { autoRevisions?: boolean; path?: CoursePath }) {
  const rm = await findCourseRoadmap(ownerId);
  if (!rm) return null;
  const meta = { ...readMeta(rm.meta), ...Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)) };
  await prisma.roadmap.update({ where: { id: rm.id }, data: { meta } });
  return meta;
}

export async function courseView(ownerId: string, tz: string) {
  const c = loadCourse();
  const rm = await findCourseRoadmap(ownerId);
  if (!rm || rm.status === 'ARCHIVED')
    return {
      installed: false as const,
      title: c.title,
      source: c.source,
      phases: c.phases.length,
      lessons: c.phases.reduce((s, p) => s + p.lessons.length, 0),
    };
  const meta = readMeta(rm.meta);
  const subjects = await prisma.subject.findMany({
    where: { roadmapId: rm.id, archivedAt: null },
    orderBy: { order: 'asc' },
    include: {
      topics: {
        where: { archivedAt: null, parentId: null },
        orderBy: { order: 'asc' },
        select: { id: true, seedKey: true, title: true, status: true, estimatedMinutes: true, completedAt: true, startedAt: true, notes: true },
      },
    },
  });
  const lessonMeta = new Map(c.phases.flatMap((p) => p.lessons.map((l) => [`${p.slug}/${l.slug}`, l] as const)));
  const today = toLocalDate(new Date(), tz);
  const since14 = addDays(today, -13);
  const isDone = (s: string) => s === 'COMPLETED' || s === 'MASTERED';
  const evidence = await prisma.note.findMany({
    where: { ownerId, category: 'AI studio', archivedAt: null, topicId: { not: null } },
    select: { topicId: true, tags: true, projectId: true, createdAt: true },
    orderBy: { createdAt: 'asc' },
  });
  const records = new Map<string, CourseEvidence>();
  const attempts = new Map<string, { date: string; pass: boolean }[]>();
  for (const n of evidence) {
    if (!n.topicId) continue;
    const row = records.get(n.topicId) ?? {};
    for (const tag of n.tags) {
      if (/^quiz-([0-9]{1,2}|100)$/.test(tag)) row.score = Number(tag.slice(5));
      if (tag === 'python-pass') row.lab = true;
      if (tag === 'assignment') row.assignment = true;
      if (tag === 'recall-pass' || tag === 'recall-retry') {
        const list = attempts.get(n.topicId) ?? [];
        list.push({ date: toLocalDate(n.createdAt, tz), pass: tag === 'recall-pass' });
        attempts.set(n.topicId, list);
      }
      if (tag === 'explained') row.explain = true;
      if (tag === 'portfolio' && n.projectId) row.projectId = n.projectId;
    }
    records.set(n.topicId, row);
  }
  const phases = subjects.map((s) => {
    const lessons = s.topics.map((t) => {
      const m = s.seedKey && t.seedKey ? lessonMeta.get(`${s.seedKey}/${t.seedKey}`) : undefined;
      return {
        id: t.id,
        slug: t.seedKey,
        key: String(c.phases.find((p) => p.slug === s.seedKey)?.number) + '/' + t.seedKey,
        evidence: { ...records.get(t.id), ...reviewSchedule(attempts.get(t.id) ?? []) },
        quizCount: questionsFor(s.seedKey + '/' + t.seedKey).length,
        title: t.title,
        kind: m?.kind ?? 'Lesson',
        minutes: t.estimatedMinutes,
        url: s.seedKey && t.seedKey && m ? lessonUrl(c, s.seedKey, t.seedKey) : null,
        status: t.status,
        done: isDone(t.status),
        completedAt: t.completedAt,
        hasNotes: Boolean(t.notes),
      };
    });
    const done = lessons.filter((l) => l.done);
    return {
      id: s.id,
      slug: s.seedKey,
      title: s.title,
      inJobPath: Boolean(s.seedKey && c.jobPath.includes(s.seedKey)),
      total: lessons.length,
      done: done.length,
      minutesTotal: lessons.reduce((a, l) => a + (l.minutes ?? 0), 0),
      minutesDone: done.reduce((a, l) => a + (l.minutes ?? 0), 0),
      lessons,
    };
  });
  const all = phases.flatMap((p) => p.lessons.map((l) => ({ ...l, phaseId: p.id, phaseTitle: p.title, inJobPath: p.inJobPath })));
  const scoped = orderCourse(all, meta.path);
  const doneDates = scoped.flatMap((l) => (l.done && l.completedAt ? [toLocalDate(l.completedAt, tz)] : []));
  const next = scoped.find((l) => l.status === 'LEARNING') ?? scoped.find((l) => !l.done) ?? null;
  const last14 = doneDates.filter((d) => d >= since14).length;
  const left = scoped.filter((l) => !l.done);
  const perDay = last14 / 14;
  return {
    installed: true as const,
    roadmapId: rm.id,
    title: rm.title,
    source: c.source,
    meta,
    phases,
    next,
    today,
    stats: {
      total: scoped.length,
      done: scoped.length - left.length,
      minutesTotal: scoped.reduce((a, l) => a + (l.minutes ?? 0), 0),
      minutesLeft: left.reduce((a, l) => a + (l.minutes ?? 0), 0),
      doneToday: doneDates.filter((d) => d === today).length,
      doneLast7: doneDates.filter((d) => d >= addDays(today, -6)).length,
      perDay: Math.round(perDay * 10) / 10,
      etaDate: last14 >= 5 && left.length ? addDays(today, Math.ceil(left.length / perDay)) : null,
      allDone: all.filter((l) => l.done).length,
      allTotal: phases.reduce((a, p) => a + p.total, 0),
    },
  };
}

type SourceQuiz = Reading['questions'];
type Library = {
  commit: string;
  root: string;
  license: string;
  docs: Record<string, { body: string; folder: string; quiz?: SourceQuiz | { questions: SourceQuiz } }>;
};
let library: Library | undefined;
function getLibrary() {
  library ??= JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'ai-reader.json'), 'utf8')) as Library;
  return library;
}
function questionsFor(key: string) {
  const quiz = getLibrary().docs[key]?.quiz;
  return Array.isArray(quiz) ? quiz : (quiz?.questions ?? []);
}
export async function ownedLesson(ownerId: string, id: string) {
  return prisma.topic.findFirst({
    where: { id, archivedAt: null, subject: { archivedAt: null, roadmap: { ownerId, seedKey: COURSE_KEY, status: { not: 'ARCHIVED' } } } },
    select: { title: true, seedKey: true, subject: { select: { seedKey: true } } },
  });
}
export async function readLesson(ownerId: string, id: string): Promise<Reading | null> {
  const topic = await ownedLesson(ownerId, id);
  if (!topic) return null;
  const library = getLibrary();
  const doc = library.docs[topic.subject.seedKey + '/' + topic.seedKey];
  if (!doc) return null;
  const source = library.root + '/tree/' + library.commit + '/' + doc.folder;
  const questions = Array.isArray(doc.quiz) ? doc.quiz : (doc.quiz?.questions ?? []);
  return { body: doc.body, questions, source, license: library.license };
}
