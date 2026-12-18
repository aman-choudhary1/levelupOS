import {
  DEFAULT_SCORE_WEIGHTS,
  preferencesSchema,
  scoreWeightsSchema,
  toDbDate,
  toLocalDate,
  type Preferences,
  type ScoreWeights,
} from '@levelup/shared';
import { prisma, type Tx } from '../db.js';

export async function getSettings(ownerId: string, db: Tx = prisma): Promise<{ preferences: Preferences; scoreWeights: ScoreWeights }> {
  const s = await db.settings.findUnique({ where: { ownerId } });
  const prefs = preferencesSchema.safeParse(s?.preferences ?? {});
  const weights = scoreWeightsSchema.safeParse(s?.scoreWeights ?? {});
  return {
    preferences: prefs.success ? prefs.data : preferencesSchema.parse({}),
    scoreWeights: weights.success ? weights.data : DEFAULT_SCORE_WEIGHTS,
  };
}

/** Convert optional ISO date input to a DB date while preserving undefined (= unchanged) and null (= clear). */
export function dbDate(v: string | null | undefined): Date | null | undefined {
  if (v === undefined) return undefined;
  if (v === null) return null;
  return toDbDate(v);
}

export const today = (tz: string) => toLocalDate(new Date(), tz);

export const DONE_TOPIC = ['COMPLETED', 'MASTERED'] as const;
