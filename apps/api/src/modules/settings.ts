import { Router } from 'express';
import { updateSettingsSchema } from '@levelup/shared';
import { prisma } from '../db.js';
import { body, defined, ok } from '../lib/http.js';
import { safeUser } from '../lib/auth.js';
import { ownerId } from '../middleware.js';
import { getSettings } from '../services/common.js';
import { aiConfigured, env } from '../env.js';

export function settingsRoutes() {
  const r = Router();

  r.get('/settings', async (req, res) => {
    const id = ownerId(req);
    const user = await prisma.user.findUniqueOrThrow({ where: { id } });
    const s = await getSettings(id);
    ok(res, {
      user: safeUser(user),
      ...s,
      ai: { configured: aiConfigured(), provider: env.AI_PROVIDER, model: aiConfigured() ? env.AI_MODEL : null, dailyLimit: env.AI_DAILY_REQUEST_LIMIT },
    });
  });

  r.patch('/settings', async (req, res) => {
    const id = ownerId(req);
    const input = body(req, updateSettingsSchema);
    const current = await getSettings(id);
    await prisma.$transaction(async (tx) => {
      const userData = defined({ name: input.name, timezone: input.timezone, theme: input.theme, dailyMinutes: input.dailyMinutes });
      if (Object.keys(userData).length) await tx.user.update({ where: { id }, data: userData });
      if (input.preferences || input.scoreWeights) {
        const preferences = { ...current.preferences, ...(input.preferences ?? {}) };
        const scoreWeights: Record<string, number> = { ...(input.scoreWeights ?? current.scoreWeights) };
        await tx.settings.upsert({
          where: { ownerId: id },
          create: { ownerId: id, preferences, scoreWeights },
          update: { preferences, scoreWeights },
        });
      }
    });
    const user = await prisma.user.findUniqueOrThrow({ where: { id } });
    ok(res, { user: safeUser(user), ...(await getSettings(id)) });
  });

  return r;
}
