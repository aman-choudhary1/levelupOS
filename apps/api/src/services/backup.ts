import { z } from 'zod';
import { EXPORT_SCHEMA_VERSION } from '@levelup/shared';
import { prisma, type Tx } from '../db.js';

/**
 * Tables in dependency order. Each entry knows how to read owner rows and insert rows.
 * Secrets (password hash, sessions, CSRF tokens) and AI usage logs are never exported.
 */
type Row = Record<string, unknown>;
interface TableDef {
  name: string;
  read: (db: Tx, ownerId: string) => Promise<Row[]>;
  insert: (db: Tx, rows: Row[]) => Promise<unknown>;
}

const T = (name: string, read: TableDef['read'], insert: TableDef['insert']): TableDef => ({ name, read, insert });

/* eslint-disable @typescript-eslint/no-explicit-any */
export const TABLES: TableDef[] = [
  T('settings', (db, o) => db.settings.findMany({ where: { ownerId: o } }), (db, rows) => db.settings.createMany({ data: rows as any })),
  T('roadmaps', (db, o) => db.roadmap.findMany({ where: { ownerId: o } }), (db, rows) => db.roadmap.createMany({ data: rows as any })),
  T('subjects', (db, o) => db.subject.findMany({ where: { roadmap: { ownerId: o } } }), (db, rows) => db.subject.createMany({ data: rows as any })),
  T(
    'topics',
    (db, o) => db.topic.findMany({ where: { subject: { roadmap: { ownerId: o } } }, orderBy: { parentId: { sort: 'asc', nulls: 'first' } } }),
    async (db, rows) => {
      await db.topic.createMany({ data: rows.filter((r) => !r.parentId) as any });
      await db.topic.createMany({ data: rows.filter((r) => r.parentId) as any });
    },
  ),
  T('topicPrerequisites', (db, o) => db.topicPrerequisite.findMany({ where: { topic: { subject: { roadmap: { ownerId: o } } } } }), (db, rows) => db.topicPrerequisite.createMany({ data: rows as any })),
  T('planDays', (db, o) => db.planDay.findMany({ where: { roadmap: { ownerId: o } } }), (db, rows) => db.planDay.createMany({ data: rows as any })),
  T('examTutorSessions', (db, o) => db.examTutorSession.findMany({ where: { ownerId: o, importedAt: { not: null } } }), (db, rows) => db.examTutorSession.createMany({ data: rows as any })),
  T('planDayTopics', (db, o) => db.planDayTopic.findMany({ where: { planDay: { roadmap: { ownerId: o } } } }), (db, rows) => db.planDayTopic.createMany({ data: rows as any })),
  T('projects', (db, o) => db.project.findMany({ where: { ownerId: o } }), (db, rows) => db.project.createMany({ data: rows as any })),
  T('milestones', (db, o) => db.milestone.findMany({ where: { project: { ownerId: o } } }), (db, rows) => db.milestone.createMany({ data: rows as any })),
  T('goals', (db, o) => db.goal.findMany({ where: { ownerId: o } }), (db, rows) => db.goal.createMany({ data: rows as any })),
  T('jobs', (db, o) => db.jobApplication.findMany({ where: { ownerId: o } }), (db, rows) => db.jobApplication.createMany({ data: rows as any })),
  T('jobEvents', (db, o) => db.jobStatusEvent.findMany({ where: { job: { ownerId: o } } }), (db, rows) => db.jobStatusEvent.createMany({ data: rows as any })),
  T('interviews', (db, o) => db.interviewRound.findMany({ where: { job: { ownerId: o } } }), (db, rows) => db.interviewRound.createMany({ data: rows as any })),
  T('recurring', (db, o) => db.recurringTemplate.findMany({ where: { ownerId: o } }), (db, rows) => db.recurringTemplate.createMany({ data: rows as any })),
  T('tasks', (db, o) => db.task.findMany({ where: { ownerId: o } }), (db, rows) => db.task.createMany({ data: rows as any })),
  T('dsaProblems', (db, o) => db.dsaProblem.findMany({ where: { ownerId: o } }), (db, rows) => db.dsaProblem.createMany({ data: rows as any })),
  T('dsaAttempts', (db, o) => db.dsaAttempt.findMany({ where: { problem: { ownerId: o } } }), (db, rows) => db.dsaAttempt.createMany({ data: rows as any })),
  T('revisions', (db, o) => db.revision.findMany({ where: { ownerId: o } }), (db, rows) => db.revision.createMany({ data: rows as any })),
  T('studySessions', (db, o) => db.studySession.findMany({ where: { ownerId: o } }), (db, rows) => db.studySession.createMany({ data: rows as any })),
  T('questions', (db, o) => db.question.findMany({ where: { ownerId: o } }), (db, rows) => db.question.createMany({ data: rows as any })),
  T('questionOptions', (db, o) => db.questionOption.findMany({ where: { question: { ownerId: o } } }), (db, rows) => db.questionOption.createMany({ data: rows as any })),
  T('tests', (db, o) => db.test.findMany({ where: { ownerId: o } }), (db, rows) => db.test.createMany({ data: rows as any })),
  T('testQuestions', (db, o) => db.testQuestion.findMany({ where: { test: { ownerId: o } } }), (db, rows) => db.testQuestion.createMany({ data: rows as any })),
  T('testAttempts', (db, o) => db.testAttempt.findMany({ where: { ownerId: o } }), (db, rows) => db.testAttempt.createMany({ data: rows as any })),
  T('testAnswers', (db, o) => db.testAnswer.findMany({ where: { attempt: { ownerId: o } } }), (db, rows) => db.testAnswer.createMany({ data: rows as any })),
  T('mistakes', (db, o) => db.mistake.findMany({ where: { ownerId: o } }), (db, rows) => db.mistake.createMany({ data: rows as any })),
  T('checklists', (db, o) => db.checklist.findMany({ where: { ownerId: o } }), (db, rows) => db.checklist.createMany({ data: rows as any })),
  T('checklistItems', (db, o) => db.checklistItem.findMany({ where: { checklist: { ownerId: o } } }), (db, rows) => db.checklistItem.createMany({ data: rows as any })),
  T('habits', (db, o) => db.habit.findMany({ where: { ownerId: o } }), (db, rows) => db.habit.createMany({ data: rows as any })),
  T('habitLogs', (db, o) => db.habitLog.findMany({ where: { habit: { ownerId: o } } }), (db, rows) => db.habitLog.createMany({ data: rows as any })),
  T('notes', (db, o) => db.note.findMany({ where: { ownerId: o } }), (db, rows) => db.note.createMany({ data: rows as any })),
  T('resources', (db, o) => db.resource.findMany({ where: { ownerId: o } }), (db, rows) => db.resource.createMany({ data: rows as any })),
  T('dailyReviews', (db, o) => db.dailyReview.findMany({ where: { ownerId: o } }), (db, rows) => db.dailyReview.createMany({ data: rows as any })),
  T('playlists', (db, o) => db.playlist.findMany({ where: { ownerId: o } }), (db, rows) => db.playlist.createMany({ data: rows as any })),
  T('playlistVideos', (db, o) => db.playlistVideo.findMany({ where: { playlist: { ownerId: o } } }), (db, rows) => db.playlistVideo.createMany({ data: rows as any })),
  T('dayPlans', (db, o) => db.dayPlan.findMany({ where: { ownerId: o } }), (db, rows) => db.dayPlan.createMany({ data: rows as any })),
  T('distractions', (db, o) => db.distraction.findMany({ where: { ownerId: o } }), (db, rows) => db.distraction.createMany({ data: rows as any })),
  T('weeklyReviews', (db, o) => db.weeklyReview.findMany({ where: { ownerId: o } }), (db, rows) => db.weeklyReview.createMany({ data: rows as any })),
  T('englishQuestions', (db, o) => db.englishQuestion.findMany({ where: { ownerId: o } }), (db, rows) => db.englishQuestion.createMany({ data: rows as any })),
  T('speakingAttempts', (db, o) => db.speakingAttempt.findMany({ where: { ownerId: o } }), (db, rows) => db.speakingAttempt.createMany({ data: rows as any })),
  T('englishPhrases', (db, o) => db.englishPhrase.findMany({ where: { ownerId: o } }), (db, rows) => db.englishPhrase.createMany({ data: rows as any })),
];
/* eslint-enable @typescript-eslint/no-explicit-any */

export async function exportOwner(ownerId: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: ownerId }, select: { name: true, timezone: true, theme: true, dailyMinutes: true } });
  const data: Record<string, Row[]> = {};
  for (const t of TABLES) data[t.name] = await t.read(prisma, ownerId);
  return { app: 'levelup-os', schemaVersion: EXPORT_SCHEMA_VERSION, exportedAt: new Date().toISOString(), profile: user, data };
}

const rowSchema = z.record(z.unknown());
export const backupSchema = z.object({
  app: z.literal('levelup-os'),
  schemaVersion: z.literal(EXPORT_SCHEMA_VERSION, { errorMap: () => ({ message: `Unsupported backup version (expected ${EXPORT_SCHEMA_VERSION})` }) }),
  exportedAt: z.string(),
  profile: z.object({ name: z.string().max(80), timezone: z.string().max(80), theme: z.string().max(20), dailyMinutes: z.number().int().min(0).max(1440) }).partial().optional(),
  data: z
    .record(z.array(rowSchema).max(200_000))
    .refine((d) => Object.keys(d).every((k) => TABLES.some((t) => t.name === k)), 'Backup contains unknown tables'),
});
export type Backup = z.infer<typeof backupSchema>;

const DATE_KEY = /(At|Date)$/;
const DATE_KEYS = new Set(['date', 'weekStart', 'offerDeadline']);
const ISO = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2}))?$/;

/** Restore types: ISO strings → Date for date columns; owner ids → current owner. */
function hydrate(row: Row, ownerId: string): Row {
  const out: Row = {};
  for (const [k, v] of Object.entries(row)) {
    if (k === 'ownerId') out[k] = ownerId;
    else if ((DATE_KEY.test(k) || DATE_KEYS.has(k)) && typeof v === 'string' && ISO.test(v)) out[k] = new Date(v.length === 10 ? `${v}T00:00:00Z` : v);
    else out[k] = v;
  }
  return out;
}

export function previewBackup(b: Backup) {
  return {
    schemaVersion: b.schemaVersion,
    exportedAt: b.exportedAt,
    tables: TABLES.map((t) => ({ name: t.name, rows: b.data[t.name]?.length ?? 0 })),
    totalRows: Object.values(b.data).reduce((s, rows) => s + rows.length, 0),
  };
}

/** Replace all owner data with the backup inside one transaction (all-or-nothing). */
export async function restoreBackup(ownerId: string, b: Backup) {
  await prisma.$transaction(
    async (tx) => {
      // Remove existing owner data (children cascade from these roots).
      await tx.roadmap.deleteMany({ where: { ownerId } });
      await tx.task.deleteMany({ where: { ownerId } });
      await tx.recurringTemplate.deleteMany({ where: { ownerId } });
      await tx.project.deleteMany({ where: { ownerId } });
      await tx.goal.deleteMany({ where: { ownerId } });
      await tx.jobApplication.deleteMany({ where: { ownerId } });
      await tx.studySession.deleteMany({ where: { ownerId } });
      await tx.revision.deleteMany({ where: { ownerId } });
      await tx.mistake.deleteMany({ where: { ownerId } });
      await tx.testAttempt.deleteMany({ where: { ownerId } });
      await tx.test.deleteMany({ where: { ownerId } });
      await tx.question.deleteMany({ where: { ownerId } });
      await tx.dsaProblem.deleteMany({ where: { ownerId } });
      await tx.checklist.deleteMany({ where: { ownerId } });
      await tx.habit.deleteMany({ where: { ownerId } });
      await tx.note.deleteMany({ where: { ownerId } });
      await tx.resource.deleteMany({ where: { ownerId } });
      await tx.dailyReview.deleteMany({ where: { ownerId } });
      await tx.weeklyReview.deleteMany({ where: { ownerId } });
      await tx.settings.deleteMany({ where: { ownerId } });
      await tx.playlist.deleteMany({ where: { ownerId } });
      await tx.dayPlan.deleteMany({ where: { ownerId } });
      await tx.distraction.deleteMany({ where: { ownerId } });
      await tx.speakingAttempt.deleteMany({ where: { ownerId } });
      await tx.englishQuestion.deleteMany({ where: { ownerId } });
      await tx.englishPhrase.deleteMany({ where: { ownerId } });
      for (const t of TABLES) {
        const rows = b.data[t.name];
        if (rows?.length) await t.insert(tx, rows.map((r) => hydrate(r, ownerId)));
      }
      if (b.profile) {
        const p = b.profile;
        await tx.user.update({
          where: { id: ownerId },
          data: {
            ...(p.name ? { name: p.name } : {}),
            ...(p.timezone ? { timezone: p.timezone } : {}),
            ...(p.theme ? { theme: p.theme } : {}),
            ...(p.dailyMinutes !== undefined ? { dailyMinutes: p.dailyMinutes } : {}),
          },
        });
      }
    },
    { timeout: 180_000, maxWait: 10_000 },
  );
}

/* ───── CSV ───── */
function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  let s = v instanceof Date ? v.toISOString() : Array.isArray(v) ? v.join('; ') : typeof v === 'object' ? JSON.stringify(v) : String(v);
  // Neutralise spreadsheet formula injection.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export function toCsv(rows: Row[], columns: string[]): string {
  return [columns.join(','), ...rows.map((r) => columns.map((c) => csvCell(r[c])).join(','))].join('\r\n');
}

export const CSV_EXPORTS: Record<string, { table: string; columns: string[] }> = {
  tasks: { table: 'tasks', columns: ['title', 'status', 'priority', 'category', 'dueDate', 'estimatedMinutes', 'completedAt', 'tags', 'createdAt'] },
  jobs: {
    table: 'jobs',
    columns: ['company', 'role', 'status', 'location', 'workMode', 'url', 'salaryText', 'appliedDate', 'followUpDate', 'resumeRef', 'source', 'recruiterName', 'rejectionReason', 'offerAmount', 'notes'],
  },
  dsa: { table: 'dsaProblems', columns: ['sheetSection', 'title', 'url', 'links', 'platform', 'difficulty', 'patterns', 'status', 'timeComplexity', 'spaceComplexity', 'solvedAt'] },
  sessions: { table: 'studySessions', columns: ['kind', 'category', 'label', 'startedAt', 'endedAt', 'activeSeconds', 'notes'] },
  habits: { table: 'habitLogs', columns: ['habitId', 'date', 'status', 'value', 'note'] },
  topics: { table: 'topics', columns: ['title', 'status', 'details', 'provenance', 'completedAt', 'confidence'] },
  notes: { table: 'notes', columns: ['title', 'kind', 'category', 'tags', 'url', 'createdAt', 'updatedAt'] },
  attempts: { table: 'testAttempts', columns: ['id', 'status', 'startedAt', 'submittedAt', 'scoreQuarters', 'maxScore', 'correctCount', 'wrongCount', 'skippedCount'] },
};
