import type { Topic, TopicStatus } from '@prisma/client';
import { addDays, firstRevision, nextRevision, percent, REVISION_INTERVALS, toDbDate, toLocalDate, type ReviewRating } from '@levelup/shared';
import { prisma, type Tx } from '../db.js';
import { notFound } from '../lib/http.js';

const isDone = (s: TopicStatus) => s === 'COMPLETED' || s === 'MASTERED';

/**
 * Change a topic's status inside a transaction, keeping revisions consistent:
 *  - first completion → completedAt + first revision (due +1 day, local timezone)
 *  - moving back to not-done → clear completedAt and remove open revisions
 */
export async function applyTopicStatus(tx: Tx, topic: Topic, ownerId: string, status: TopicStatus, tz: string) {
  const data: Partial<Topic> = { status };
  if (status === 'LEARNING' && !topic.startedAt) data.startedAt = new Date();
  if (isDone(status) && !isDone(topic.status)) {
    data.completedAt = new Date();
    data.startedAt = topic.startedAt ?? new Date();
    const open = await tx.revision.count({ where: { topicId: topic.id, completedAt: null } });
    // Course roadmaps (e.g. AI Engineering from Scratch) can opt out of spaced revisions per lesson.
    const { roadmap } = await tx.subject.findUniqueOrThrow({ where: { id: topic.subjectId }, select: { roadmap: { select: { meta: true } } } });
    const meta = (roadmap.meta && typeof roadmap.meta === 'object' && !Array.isArray(roadmap.meta) ? roadmap.meta : {}) as Record<string, unknown>;
    const skipRevisions = typeof meta.course === 'string' && meta.autoRevisions !== true;
    if (!open && !skipRevisions) {
      const r = firstRevision(toLocalDate(new Date(), tz));
      await tx.revision.create({
        data: { ownerId, topicId: topic.id, intervalIndex: r.intervalIndex, dueDate: toDbDate(r.dueDate) },
      });
    }
  } else if (!isDone(status) && isDone(topic.status)) {
    data.completedAt = null;
    await tx.revision.deleteMany({ where: { topicId: topic.id, completedAt: null } });
  }
  return tx.topic.update({ where: { id: topic.id }, data });
}

/** Complete a revision (topic or DSA problem) and schedule the next interval. Idempotent. */
export async function completeRevision(ownerId: string, revisionId: string, rating: ReviewRating, tz: string) {
  return prisma.$transaction(async (tx) => {
    const rev = await tx.revision.findFirst({ where: { id: revisionId, ownerId }, include: {
      topic: { select: { completedAt: true, subject: { select: { roadmap: { select: { seedKey: true } } } } } },
    } });
    if (!rev) throw notFound('Revision');
    if (rev.completedAt) return { revision: rev, next: null, alreadyCompleted: true };
    const todayLocal = toLocalDate(new Date(), tz);
    const updated = await tx.revision.updateMany({ where: { id: rev.id, ownerId, completedAt: null }, data: { completedAt: new Date(), rating } });
    const done = await tx.revision.findUniqueOrThrow({ where: { id: rev.id } });
    if (!updated.count) return { revision: done, next: null, alreadyCompleted: true };
    const n = nextRevision(rev.intervalIndex, rating, todayLocal);
    if (n && rev.topic?.completedAt && rev.topic.subject.roadmap.seedKey === 'cspdcl-programmer' && ['GOOD', 'EASY'].includes(rating)) {
      const anchored = addDays(toLocalDate(rev.topic.completedAt, tz), REVISION_INTERVALS[n.intervalIndex]);
      n.dueDate = anchored > todayLocal ? anchored : addDays(todayLocal, 1);
    }
    const next = n
      ? await tx.revision.create({
          data: {
            ownerId,
            topicId: rev.topicId,
            dsaProblemId: rev.dsaProblemId,
            intervalIndex: n.intervalIndex,
            dueDate: toDbDate(n.dueDate),
          },
        })
      : null;
    return { revision: done, next, alreadyCompleted: false };
  });
}

export interface ProgressSummary {
  total: number;
  completed: number;
  mastered: number;
  learning: number;
  percent: number;
}

export function summarise(statuses: TopicStatus[]): ProgressSummary {
  const completed = statuses.filter(isDone).length;
  return {
    total: statuses.length,
    completed,
    mastered: statuses.filter((s) => s === 'MASTERED').length,
    learning: statuses.filter((s) => s === 'LEARNING').length,
    percent: percent(completed, statuses.length),
  };
}

/** Roadmap list with progress rollups (archived subjects/topics excluded from the denominator). */
export async function roadmapsWithProgress(ownerId: string, where: { kind?: string; includeArchived?: boolean } = {}) {
  const roadmaps = await prisma.roadmap.findMany({
    where: {
      ownerId,
      ...(where.kind ? { kind: where.kind as never } : {}),
      ...(where.includeArchived ? {} : { status: { not: 'ARCHIVED' } }),
    },
    orderBy: [{ createdAt: 'asc' }],
    include: {
      subjects: {
        where: { archivedAt: null },
        select: { id: true, topics: { where: { archivedAt: null }, select: { status: true } } },
      },
    },
  });
  return roadmaps.map(({ subjects, ...r }) => ({
    ...r,
    subjectCount: subjects.length,
    progress: summarise(subjects.flatMap((s) => s.topics.map((t) => t.status))),
  }));
}
