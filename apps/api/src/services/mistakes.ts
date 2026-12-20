import type { Mistake } from '@prisma/client';
import { addDays, nextPhraseReview, PHRASE_INTERVALS, toDbDate, type ReviewGrade } from '@levelup/shared';
import { prisma } from '../db.js';
import { today } from './common.js';

/** Grade one spaced review of a mistake. The caller has already checked ownership. */
export function reviewMistake(m: Mistake, grade: ReviewGrade, tz: string) {
  // Fixed for good after the longest interval is recalled again.
  const graduate = grade !== 'again' && m.reviewIndex >= PHRASE_INTERVALS.length - 1;
  const next = nextPhraseReview(m.reviewCount === 0 && grade !== 'again' ? -1 : m.reviewIndex, grade);
  return prisma.mistake.update({
    where: { id: m.id },
    data: {
      reviewIndex: next.intervalIndex,
      nextReviewDate: toDbDate(addDays(today(tz), next.days)),
      reviewCount: { increment: 1 },
      lastReviewedAt: new Date(),
      ...(graduate ? { resolvedAt: new Date() } : {}),
    },
  });
}
