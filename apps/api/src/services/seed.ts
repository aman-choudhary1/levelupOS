import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import type { Priority, Prisma, ResourceType, RoadmapKind } from '@prisma/client';
import { BASE_MCQ, addDays, dateOnly, toDbDate, toLocalDate } from '@levelup/shared';
import { prisma } from '../db.js';
import { EXAM_ROADMAP_KEY } from './exam.js';

/**
 * Idempotent starter-content import keyed by stable seed keys.
 *  - Creates missing items.
 *  - Updates metadata (title/details/order) only where the user has not customised it.
 *  - NEVER changes status, completion dates, notes, plan-day dates or other user activity.
 */

const here = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.resolve(here, '../../../../data');

function readJson<T>(dir: string, file: string, schema: z.ZodType<T>): T {
  const full = path.join(dir, file);
  const raw = JSON.parse(fs.readFileSync(full, 'utf8'));
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`Seed file ${file} is malformed: ${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  }
  return parsed.data;
}

/* ───── seed file schemas ───── */
const syllabusSchema = z.object({
  schemaVersion: z.literal(1),
  key: z.string(),
  title: z.string(),
  kind: z.literal('EXAM'),
  officialSyllabusVerified: z.boolean(),
  source: z.string(),
  examRules: z.record(z.unknown()),
  subjects: z.array(
    z.object({
      key: z.string(),
      title: z.string(),
      section: z.enum(['technical', 'general']),
      priority: z.string().nullable().optional(),
      originalPriority: z.string().nullable().optional(),
      topics: z.array(z.object({ key: z.string(), title: z.string(), details: z.string().optional(), provenance: z.string().optional() })),
    }),
  ),
});
const planSchema = z.object({
  schemaVersion: z.literal(3),
  roadmapKey: z.string(),
  startDate: z.string().nullable(),
  durationDays: z.literal(60),
  targetNet: z.number(),
  note: z.string(),
  structure: z.object({ learningDays: z.literal(40), checkpointDays: z.literal(6), finalDays: z.literal(14) }),
  defaultDailyMinutes: z.number().int().positive(),
  diagnostic: z.record(z.unknown()),
  cumulativeTest: z.object({ questionCount: z.number().int(), durationMinutes: z.number().int(), generalShare: z.number() }),
  revisionIntervalsDays: z.array(z.number()),
  days: z
    .array(
      z.object({
        day: z.number().int().min(1).max(60),
        phase: z.enum(['learning', 'checkpoint', 'final']),
        kind: z.enum(['diagnostic', 'study', 'checkpoint', 'revision', 'mock']),
        title: z.string().min(1),
        objective: z.string().min(1),
        topics: z.array(z.string()),
        generalTopic: z.string().nullable(),
        generalTopics: z.array(z.string()),
        checkpoint: z.number().int().nullable(),
        revisionSubjects: z.array(z.string()).optional(),
      }),
    )
    .length(60),
});
const topicMetaSchema = z.object({
  schemaVersion: z.literal(1),
  note: z.string(),
  topics: z.record(
    z.object({
      estimatedMinutes: z.number().int().positive(),
      difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']),
      depth: z.string().min(1),
      prerequisites: z.array(z.string()),
      resources: z.array(z.object({ title: z.string().min(1), url: z.string().url().optional() })),
    }),
  ),
});
const roadmapSchema = z.object({
  schemaVersion: z.literal(1),
  key: z.string(),
  kind: z.enum(['DSA', 'SYSTEM_DESIGN', 'AI', 'CUSTOM']),
  title: z.string(),
  description: z.string().optional(),
  subjects: z.array(
    z.object({
      key: z.string(),
      title: z.string(),
      topics: z.array(z.object({ key: z.string(), title: z.string(), details: z.string().optional() })),
    }),
  ),
});
const problemsSchema = z.array(
  z.object({ key: z.string(), title: z.string(), url: z.string().url(), difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']), patterns: z.array(z.string()) }),
);
const resourcesSchema = z.array(z.object({ title: z.string(), url: z.string().url(), category: z.string() }));
const topicLinksSchema = z.object({
  schemaVersion: z.literal(1),
  note: z.string(),
  topics: z.record(z.array(z.object({ title: z.string().min(1), url: z.string().url() }))),
});
const checklistsSchema = z.object({
  schemaVersion: z.literal(1),
  checklists: z.array(z.object({ key: z.string(), scope: z.string(), title: z.string(), items: z.array(z.object({ key: z.string(), title: z.string(), details: z.string().optional() })) })),
});
const questionBankSchema = z.object({
  schemaVersion: z.literal(1),
  note: z.string().optional(),
  sourceLabel: z.string().optional(),
  provenance: z.enum(['STARTER', 'SAMPLE']).optional(),
  questions: z.array(
    z.object({
      key: z.string(),
      section: z.enum(['TECHNICAL', 'GENERAL']),
      stem: z.string(),
      options: z.array(z.string()).min(2).max(6),
      correctIndex: z.number().int().min(0),
      explanation: z.string().optional(),
      sourceLabel: z.string().optional(),
      reviewStatus: z.enum(['DRAFT', 'REVIEWED']).optional(),
      subjectKey: z.string().optional(),
      topicKey: z.string().optional(),
      difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).optional(),
    }),
  ),
});

const PRIORITY: Record<string, Priority> = { high: 'HIGH', medium: 'MEDIUM', low: 'LOW' };

const allocationsSchema = z.object({
  schemaVersion: z.literal(1), source: z.string(), allocations: z.record(z.record(z.string().min(1))),
});

export function compileCurriculum(syllabus: z.infer<typeof syllabusSchema>, allocations: z.infer<typeof allocationsSchema>, meta: z.infer<typeof topicMetaSchema>) {
  const used = new Set<string>();
  const units = syllabus.subjects.flatMap((subject) => subject.topics.flatMap((topic) => {
    const short = topic.key.replace(/^exam-subject-(\d+)-topic-/, '$1-');
    const schedule = allocations.allocations[short];
    const metadata = meta.topics[topic.key];
    if (!schedule || !metadata || !Object.keys(schedule).length) throw new Error(`Missing curriculum for ${topic.key}`);
    used.add(short);
    return Object.entries(schedule).flatMap(([day, list]) => list.split('|').map((name) => {
      const title = name.trim();
      const slug = title.toLowerCase().normalize('NFKD').replaceAll('+', ' plus ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      if (!slug || !/^(?:[1-9]|[1-5][0-9]|60)$/.test(day)) throw new Error(`Invalid curriculum unit ${topic.key}: ${day} ${title}`);
      const difficulty = metadata.difficulty;
      const minutes = subject.section === 'general' ? 7 : difficulty === 'HARD' ? 13 : difficulty === 'MEDIUM' ? 10 : 7;
      return {
        id: `${topic.key}:${slug}`, topicId: topic.key, topic: topic.title, title, subject: subject.title,
        subjectId: subject.key, section: subject.section, day: Number(day), minutes, difficulty, depth: metadata.depth,
        provenance: topic.provenance ?? 'working preparation syllabus', prerequisites: metadata.prerequisites,
      };
    }));
  }));
  if (used.size !== Object.keys(allocations.allocations).length) throw new Error('Unknown syllabus topic in atomic curriculum');
  if (new Set(units.map((u) => u.id)).size !== units.length) throw new Error('Duplicate atomic syllabus IDs');
  return units;
}

export function readCurriculum(dir = DATA_DIR) {
  const syllabus = readJson(dir, 'exam-syllabus.json', syllabusSchema);
  const plan = readJson(dir, 'exam-roadmap.json', planSchema);
  const meta = readJson(dir, 'exam-topic-meta.json', topicMetaSchema);
  const units = compileCurriculum(syllabus, readJson(dir, 'exam-curriculum.json', allocationsSchema), meta);
  validatePlan(syllabus, plan, meta, units);
  return { syllabus, plan, meta, units };
}

const EXAM_FACTS = {
  notice: 'Recruitment notice dated 05 Nov 2026 — CSPDCL Programmer (post code 23)',
  vacancies: '3 advertised (2 UR, 1 OBC)',
  pay: 'Pay level O-1: ₹56,100 – 1,44,300',
  pattern: 'CBT: 100 MCQs in 120 minutes — 80 professional/technical + 20 general',
  marking: '+1 correct, −0.25 wrong, 0 unanswered',
  qualifying: 'Minimum 40% for UR/OBC, 30% for SC/ST',
  selection: 'CBT → document verification → 10-mark interview for shortlisted candidates',
  eligibility: 'Four-year engineering degree in CS/IT or MCA. Lateral-entry eligibility needs written confirmation.',
  examDate: 'Not confirmed in the supplied notice — set it in Settings when announced.',
  official: 'https://cspc.co.in/',
};

/**
 * Structural audit of the 60-day plan. Runs on every seed so a bad edit to the data files
 * fails loudly instead of silently dropping topics.
 */
export function validatePlan(syllabus: z.infer<typeof syllabusSchema>, plan: z.infer<typeof planSchema>, meta: z.infer<typeof topicMetaSchema>, units: ReturnType<typeof compileCurriculum>) {
  const problems: string[] = [];
  const topics = syllabus.subjects.flatMap((s) => s.topics.map((t) => ({ key: t.key, section: s.section })));
  const keys = new Set(topics.map((t) => t.key));
  const count = (p: string) => plan.days.filter((d) => d.phase === p).length;
  if (count('learning') !== 40 || count('checkpoint') !== 6 || count('final') !== 14) problems.push('plan must have 40 learning, 6 checkpoint and 14 final days');
  const numbers = plan.days.map((d) => d.day).sort((a, b) => a - b);
  if (numbers.some((n, i) => n !== i + 1)) problems.push('days must be numbered 1..60 without gaps');
  const mockDays = plan.days.filter((d) => d.kind === 'mock').map((d) => d.day);
  const revisionDays = plan.days.filter((d) => d.kind === 'revision').map((d) => d.day);
  if (mockDays.length !== 10 || revisionDays.length !== 4 || [...mockDays, ...revisionDays].some((n) => n < 47)) problems.push('Days 47–60 need ten mocks and four revisions');
  if (plan.days.filter((d) => d.phase === 'checkpoint').map((d) => d.day).join() !== '7,14,21,28,35,42') problems.push('Checkpoints must be weekly');
  for (const d of plan.days) {
    for (const [section, assigned] of [['technical', d.topics], ['general', d.generalTopics]] as const) {
      const expected = new Set(units.filter((u) => u.day === d.day && u.section === section).map((u) => u.topicId));
      if (assigned.length !== expected.size || assigned.some((k) => !expected.has(k)) || new Set(assigned).size !== assigned.length) problems.push(`Day ${d.day}: ${section} assignments differ from atomic curriculum`);
    }
    if (d.phase === 'learning' && d.topics.length === 0) problems.push(`learning day ${d.day} has no topics`);
    if (d.phase === 'learning' && d.generalTopics.length === 0) problems.push(`learning day ${d.day} has no general preparation`);
    if (d.generalTopic !== (d.generalTopics[0] ?? null)) problems.push(`day ${d.day}: inconsistent general focus`);
    if (d.phase === 'final' && (d.topics.length || d.generalTopics.length)) problems.push(`day ${d.day}: final days cannot introduce new material`);
  }
  for (const t of topics) {
    const m = meta.topics[t.key];
    if (!m) problems.push(`no metadata for ${t.key}`);
    else
      for (const p of m.prerequisites) {
        if (!keys.has(p)) problems.push(`${t.key}: unknown prerequisite ${p}`);
      }
  }
  if (problems.length) throw new Error(`Seed file exam-roadmap.json is malformed: ${problems.slice(0, 5).join('; ')}`);
}

export interface SeedReport {
  roadmaps: number;
  subjects: number;
  topics: number;
  planDays: number;
  problems: number;
  resources: number;
  questions: number;
  checklists: number;
}

async function upsertRoadmapTree(
  tx: Prisma.TransactionClient,
  ownerId: string,
  r: { key: string; kind: RoadmapKind; title: string; description?: string; meta?: Prisma.InputJsonValue; startDate?: string; targetDate?: string; color?: string },
  subjects: { key: string; title: string; order: number; priority?: Priority | null; section?: 'TECHNICAL' | 'GENERAL' | null; meta?: Prisma.InputJsonValue; topics: { key: string; title: string; details?: string; provenance?: string; order: number }[] }[],
  report: SeedReport,
) {
  let roadmap = await tx.roadmap.findUnique({ where: { ownerId_seedKey: { ownerId, seedKey: r.key } } });
  if (!roadmap) {
    roadmap = await tx.roadmap.create({
      data: {
        ownerId,
        seedKey: r.key,
        kind: r.kind,
        title: r.title,
        description: r.description ?? null,
        meta: r.meta ?? {},
        startDate: r.startDate ? toDbDate(r.startDate) : null,
        targetDate: r.targetDate ? toDbDate(r.targetDate) : null,
        color: r.color ?? null,
      },
    });
    report.roadmaps++;
  } else if (!roadmap.customized) {
    roadmap = await tx.roadmap.update({ where: { id: roadmap.id }, data: { title: r.title, description: r.description ?? roadmap.description, meta: r.meta ?? roadmap.meta ?? {} } });
  } else if (r.meta) {
    // Meta (rules/sources) is reference data; keep it current even when the user renamed the roadmap.
    roadmap = await tx.roadmap.update({ where: { id: roadmap.id }, data: { meta: r.meta } });
  }

  const topicIdByKey = new Map<string, string>();
  for (const s of subjects) {
    let subject = await tx.subject.findUnique({ where: { roadmapId_seedKey: { roadmapId: roadmap.id, seedKey: s.key } } });
    if (!subject) {
      subject = await tx.subject.create({
        data: { roadmapId: roadmap.id, seedKey: s.key, title: s.title, order: s.order, priority: s.priority ?? null, section: s.section ?? null, meta: s.meta ?? {} },
      });
      report.subjects++;
    } else if (!subject.customized) {
      subject = await tx.subject.update({ where: { id: subject.id }, data: { title: s.title, order: s.order, meta: s.meta ?? subject.meta ?? {} } });
    }
    const existing = await tx.topic.findMany({ where: { subjectId: subject.id, seedKey: { not: null } } });
    const byKey = new Map(existing.map((t) => [t.seedKey!, t]));
    for (const t of s.topics) {
      const cur = byKey.get(t.key);
      if (!cur) {
        const created = await tx.topic.create({
          data: { subjectId: subject.id, seedKey: t.key, title: t.title, details: t.details ?? null, provenance: t.provenance ?? null, order: t.order },
        });
        topicIdByKey.set(t.key, created.id);
        report.topics++;
      } else {
        topicIdByKey.set(t.key, cur.id);
        if (!cur.customized && (cur.title !== t.title || cur.details !== (t.details ?? null) || cur.order !== t.order || cur.provenance !== (t.provenance ?? null))) {
          await tx.topic.update({ where: { id: cur.id }, data: { title: t.title, details: t.details ?? null, order: t.order, provenance: t.provenance ?? null } });
        }
      }
    }
  }
  return { roadmap, topicIdByKey };
}

export async function seedOwner(ownerId: string, dataDir: string = DATA_DIR): Promise<SeedReport> {
  const report: SeedReport = { roadmaps: 0, subjects: 0, topics: 0, planDays: 0, problems: 0, resources: 0, questions: 0, checklists: 0 };

  const { syllabus, plan, meta: topicMeta } = readCurriculum(dataDir);
  const { timezone } = await prisma.user.findUniqueOrThrow({ where: { id: ownerId }, select: { timezone: true } });
  const newStart = plan.startDate ?? toLocalDate(new Date(), timezone);
  const careerRoadmaps = ['dsa-roadmap.json', 'system-design-roadmap.json', 'ai-roadmap.json'].map((f) => readJson(dataDir, f, roadmapSchema));
  const problems = readJson(dataDir, 'dsa-problems.json', problemsSchema);
  const resources = readJson(dataDir, 'resources.json', resourcesSchema);
  const topicLinks = fs.existsSync(path.join(dataDir, 'career-topic-resources.json')) ? readJson(dataDir, 'career-topic-resources.json', topicLinksSchema) : null;
  const checklistFile = fs.existsSync(path.join(dataDir, 'checklists.json')) ? readJson(dataDir, 'checklists.json', checklistsSchema) : { schemaVersion: 1 as const, checklists: [] };
  const banks = ['question-bank-example.json', 'question-bank-starter.json']
    .filter((f) => fs.existsSync(path.join(dataDir, f)))
    .map((f) => ({ file: f, bank: readJson(dataDir, f, questionBankSchema) }));

  await prisma.$transaction(
    async (tx) => {
      /* ── CSPDCL exam roadmap + 60-day plan ── */
      const { roadmap: exam, topicIdByKey } = await upsertRoadmapTree(
        tx,
        ownerId,
        {
          key: EXAM_ROADMAP_KEY,
          kind: 'EXAM',
          title: syllabus.title,
          description: 'CSPDCL Programmer preparation. Topic list is user-prepared plus clearly labelled recommended additions — not a verified official syllabus.',
          meta: {
            examRules: syllabus.examRules,
            officialSyllabusVerified: syllabus.officialSyllabusVerified,
            source: syllabus.source,
            targetNet: plan.targetNet,
            planNote: plan.note,
            planVersion: plan.schemaVersion,
            structure: plan.structure,
            diagnostic: plan.diagnostic,
            cumulativeTest: plan.cumulativeTest,
            revisionIntervalsDays: plan.revisionIntervalsDays,
            facts: EXAM_FACTS,
          } as Prisma.InputJsonValue,
          startDate: newStart,
          targetDate: addDays(newStart, plan.durationDays - 1),
          color: '#6366F1',
        },
        syllabus.subjects.map((s, i) => ({
          key: s.key,
          title: s.title,
          order: i,
          priority: s.priority ? PRIORITY[s.priority.toLowerCase()] ?? null : null,
          section: s.section === 'general' ? 'GENERAL' : 'TECHNICAL',
          meta: { originalPriority: s.originalPriority ?? null, priorityNote: 'Provisional study priority, not official weightage' },
          topics: s.topics.map((t, j) => ({ key: t.key, title: t.title, details: t.details, provenance: t.provenance, order: j })),
        })),
        report,
      );

      /* ── Topic metadata: time, difficulty, depth, prerequisites, resources (never overwrites your values) ── */
      const allExamTopics = await tx.topic.findMany({ where: { subject: { roadmapId: exam.id } }, select: { id: true, seedKey: true, estimatedMinutes: true, difficulty: true, depth: true, customized: true } });
      const examTopicByKey = new Map(allExamTopics.filter((t) => t.seedKey).map((t) => [t.seedKey!, t]));
      for (const [key, m] of Object.entries(topicMeta.topics)) {
        const t = examTopicByKey.get(key);
        if (!t) continue;
        const data = {
          ...(t.estimatedMinutes == null ? { estimatedMinutes: m.estimatedMinutes } : {}),
          ...(t.difficulty == null ? { difficulty: m.difficulty } : {}),
          ...(t.depth == null ? { depth: m.depth } : {}),
        };
        if (Object.keys(data).length) await tx.topic.update({ where: { id: t.id }, data });
        if (m.prerequisites.length && !t.customized && !(await tx.topicPrerequisite.count({ where: { topicId: t.id } }))) {
          const ids = m.prerequisites.map((k) => examTopicByKey.get(k)?.id).filter((x): x is string => Boolean(x));
          if (ids.length) await tx.topicPrerequisite.createMany({ data: ids.map((prerequisiteId) => ({ topicId: t.id, prerequisiteId })), skipDuplicates: true });
        }
        for (const [i, r] of m.resources.entries()) {
          const seedKey = `meta:${key}:${i}`;
          if (await tx.resource.findUnique({ where: { ownerId_seedKey: { ownerId, seedKey } } })) continue;
          await tx.resource.create({ data: { ownerId, seedKey, title: r.title, url: r.url ?? null, type: r.url ? 'ARTICLE' : 'BOOK', category: 'exam', topicId: t.id, tags: ['reference'] } });
          report.resources++;
        }
      }

      /* ── 60-day plan v2: explicit day → topic mapping by stable seed keys ──
       * Create missing days. Upgrade PENDING days you have not edited. DONE / SKIPPED / edited days are
       * history and are never rewritten. Backlog topics carried into checkpoints are kept. */
      const syllabusSubject = new Map(syllabus.subjects.map((s) => [s.key, s]));
      const topicTitle = new Map(syllabus.subjects.flatMap((s) => s.topics.map((t) => [t.key, t.title] as const)));
      const subjectOfTopic = (k: string) => syllabusSubject.get(k.replace(/-topic-\d+$/, ''))?.title ?? '';
      const existingDays = await tx.planDay.findMany({ where: { roadmapId: exam.id }, orderBy: { dayNumber: 'asc' } });
      const dayBySeed = new Map(existingDays.map((d) => [d.seedKey, d]));
      const anchor = existingDays.find((d) => d.seedKey === 'day-1');
      const startDate = anchor ? dateOnly(anchor.date)! : newStart;
      for (const d of plan.days) {
        const seedKey = `day-${d.day}`;
        const subjects = [...new Set(d.topics.map(subjectOfTopic))].filter(Boolean);
        const revisionTopicKeys = (d.revisionSubjects ?? []).flatMap((sk) => syllabusSubject.get(sk)?.topics.map((t) => t.key) ?? []);
        const content = {
          title: d.title,
          objective: d.objective,
          phase: d.phase,
          kind: d.kind,
          checkpoint: d.checkpoint ?? null,
          subjectLabel: d.phase === 'learning' ? subjects.join(' · ') : d.phase === 'checkpoint' ? 'Cumulative test & backlog' : (d.revisionSubjects ?? []).map((k) => syllabusSubject.get(k)?.title).filter(Boolean).join(' · ') || 'Final revision',
          practiceTarget: d.kind === 'mock' ? 100 : d.phase === 'checkpoint' ? 50 : d.topics.reduce((s, k) => s + BASE_MCQ[(topicMeta.topics[k]?.difficulty ?? 'MEDIUM') as 'EASY'], 0),
          generalFocus: d.generalTopic ? topicTitle.get(d.generalTopic) ?? null : null,
          generalMinutes: null,
          dailyMinutes: null,
        };
        const links = [
          ...d.topics.map((k) => ({ key: k, role: 'core' })),
          ...d.generalTopics.map((key) => ({ key, role: 'general' })),
          ...revisionTopicKeys.map((k) => ({ key: k, role: 'revision' })),
        ]
          .map((l) => ({ topicId: topicIdByKey.get(l.key), role: l.role }))
          .filter((l): l is { topicId: string; role: string } => Boolean(l.topicId));
        const cur = dayBySeed.get(seedKey);
        if (!cur) {
          await tx.planDay.create({ data: { roadmapId: exam.id, seedKey, dayNumber: d.day, date: toDbDate(addDays(startDate, d.day - 1)), ...content, topics: { create: links } } });
          report.planDays++;
          continue;
        }
        if (cur.status !== 'PENDING' || cur.customized) continue;
        await tx.planDay.update({ where: { id: cur.id }, data: content });
        await tx.planDayTopic.deleteMany({ where: { planDayId: cur.id, role: { not: 'backlog' } } });
        if (links.length) await tx.planDayTopic.createMany({ data: links.map((l) => ({ planDayId: cur.id, ...l })), skipDuplicates: true });
      }

      /* ── Career roadmaps ── */
      const colors: Record<string, string> = { DSA: '#14B8A6', SYSTEM_DESIGN: '#F59E0B', AI: '#A855F7' };
      const careerTopicIds = new Map<string, Map<string, string>>();
      for (const rm of careerRoadmaps) {
        const { topicIdByKey: ids } = await upsertRoadmapTree(
          tx,
          ownerId,
          { key: rm.key, kind: rm.kind, title: rm.title, description: rm.description, color: colors[rm.kind] },
          rm.subjects.map((s, i) => ({
            key: s.key,
            title: s.title,
            order: i,
            topics: s.topics.map((t, j) => ({ key: t.key, title: t.title, details: t.details, order: j })),
          })),
          report,
        );
        careerTopicIds.set(rm.key, ids);
      }

      /* ── Lesson links on career-roadmap topics: added once by stable seed key, never overwritten ── */
      if (topicLinks) {
        const idByTopicKey = new Map([...careerTopicIds.values()].flatMap((m) => [...m.entries()]));
        for (const [key, links] of Object.entries(topicLinks.topics)) {
          const topicId = idByTopicKey.get(key);
          if (!topicId) continue;
          for (const l of links) {
            const seedKey = `link:${key}:${l.url}`;
            if (await tx.resource.findUnique({ where: { ownerId_seedKey: { ownerId, seedKey } } })) continue;
            await tx.resource.create({ data: { ownerId, seedKey, title: l.title, url: l.url, type: 'COURSE', category: 'ai', topicId, tags: ['starter', 'lesson'] } });
            report.resources++;
          }
        }
      }

      /* ── DSA problems linked to DSA topics by pattern ── */
      const dsa = careerRoadmaps.find((r) => r.kind === 'DSA');
      const dsaTopics = dsa ? dsa.subjects.flatMap((s) => s.topics) : [];
      const dsaIds = careerTopicIds.get(dsa?.key ?? '') ?? new Map<string, string>();
      const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
      for (const p of problems) {
        const exists = await tx.dsaProblem.findUnique({ where: { ownerId_seedKey: { ownerId, seedKey: p.key } } });
        if (exists) continue;
        const pat = norm(p.patterns[0] ?? '');
        const match = dsaTopics.find((t) => norm(t.title).includes(pat) || pat.includes(norm(t.title).slice(0, 6)));
        await tx.dsaProblem.create({
          data: {
            ownerId,
            seedKey: p.key,
            title: p.title,
            url: p.url,
            platform: new URL(p.url).hostname.includes('leetcode') ? 'LeetCode' : null,
            difficulty: p.difficulty,
            patterns: p.patterns,
            topicId: match ? dsaIds.get(match.key) ?? null : null,
          },
        });
        report.problems++;
      }

      /* ── Resources ── */
      const roadmapByCategory: Record<string, string | undefined> = {
        exam: exam.id,
        general: exam.id,
        official: exam.id,
      };
      for (const rm of careerRoadmaps) {
        const row = await tx.roadmap.findUnique({ where: { ownerId_seedKey: { ownerId, seedKey: rm.key } }, select: { id: true } });
        if (rm.kind === 'DSA') roadmapByCategory.dsa = row?.id;
        if (rm.kind === 'AI') roadmapByCategory.ai = row?.id;
        if (rm.kind === 'SYSTEM_DESIGN') roadmapByCategory['system-design'] = row?.id;
      }
      for (const r of resources) {
        const seedKey = `res:${r.url}`;
        const exists = await tx.resource.findUnique({ where: { ownerId_seedKey: { ownerId, seedKey } } });
        if (exists) continue;
        const type: ResourceType = r.category === 'official' ? 'OFFICIAL' : r.url.includes('youtube.com') ? 'VIDEO' : 'PRACTICE';
        await tx.resource.create({ data: { ownerId, seedKey, title: r.title, url: r.url, category: r.category, type, roadmapId: roadmapByCategory[r.category] ?? null, tags: ['starter'] } });
        report.resources++;
      }

      /* ── Checklists (interview prep, documents, verification) ── */
      for (const c of checklistFile.checklists) {
        let list = await tx.checklist.findUnique({ where: { ownerId_seedKey: { ownerId, seedKey: c.key } } });
        if (!list) {
          list = await tx.checklist.create({ data: { ownerId, seedKey: c.key, scope: c.scope, title: c.title } });
          report.checklists++;
        }
        const have = new Set((await tx.checklistItem.findMany({ where: { checklistId: list.id }, select: { seedKey: true } })).map((i) => i.seedKey));
        const missing = c.items.map((it, order) => ({ ...it, order })).filter((it) => !have.has(it.key));
        if (missing.length) {
          await tx.checklistItem.createMany({ data: missing.map((it) => ({ checklistId: list!.id, seedKey: it.key, title: it.title, details: it.details ?? null, order: it.order })) });
        }
      }

      /* ── Question banks (starter items are DRAFT: review before they count for full mocks) ── */
      const subjects = await tx.subject.findMany({ where: { roadmapId: exam.id }, select: { id: true, seedKey: true } });
      const subjectByKey = new Map(subjects.map((s) => [s.seedKey, s.id]));
      for (const { bank } of banks) {
        const existingQ = await tx.question.findMany({ where: { ownerId, seedKey: { in: bank.questions.map((q) => q.key) } }, select: { id: true, seedKey: true, topicId: true } });
        const haveKeys = new Map(existingQ.map((q) => [q.seedKey, q]));
        for (const q of bank.questions) {
          const have = haveKeys.get(q.key);
          // Tag existing starter questions with their topic, but never replace a topic you chose.
          if (have) {
            const topicId = q.topicKey ? topicIdByKey.get(q.topicKey) : undefined;
            if (!have.topicId && topicId) await tx.question.update({ where: { id: have.id }, data: { topicId } });
            continue;
          }
          if (q.correctIndex >= q.options.length) continue;
          await tx.question.create({
            data: {
              ownerId,
              seedKey: q.key,
              section: q.section,
              stem: q.stem,
              explanation: q.explanation ?? null,
              sourceLabel: q.sourceLabel ?? bank.sourceLabel ?? 'Starter set',
              provenance: bank.provenance ?? 'SAMPLE',
              reviewStatus: q.reviewStatus ?? 'DRAFT',
              difficulty: q.difficulty ?? null,
              subjectId: q.subjectKey ? subjectByKey.get(q.subjectKey) ?? null : null,
              topicId: q.topicKey ? topicIdByKey.get(q.topicKey) ?? null : null,
              options: { create: q.options.map((text, order) => ({ text, order, isCorrect: order === q.correctIndex })) },
            },
          });
          report.questions++;
        }
      }

      /* ── Settings row ── */
      await tx.settings.upsert({ where: { ownerId }, create: { ownerId }, update: {} });
    },
    { timeout: 180_000, maxWait: 20_000 },
  );
  return report;
}
