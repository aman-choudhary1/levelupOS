import { Router } from 'express';
import { z } from 'zod';
import { Section, aiRequestSchema } from '@levelup/shared';
import { prisma } from '../db.js';
import { aiConfigured, env } from '../env.js';
import { AppError, body, notFound, ok } from '../lib/http.js';
import { aiLimiter, ownerId, tz } from '../middleware.js';
import { buildContext, buildPrompt, callProvider, parseQuiz, usageToday } from '../services/ai.js';

export function aiRoutes() {
  const r = Router();

  r.get('/ai/status', async (req, res) => {
    ok(res, {
      configured: aiConfigured(),
      provider: env.AI_PROVIDER,
      model: aiConfigured() ? env.AI_MODEL : null,
      usedToday: await usageToday(ownerId(req), tz(req)),
      dailyLimit: env.AI_DAILY_REQUEST_LIMIT,
      maxOutputTokens: env.AI_MAX_OUTPUT_TOKENS,
    });
  });

  /** Shows exactly what would be sent. Works without a key (no external call). */
  r.post('/ai/preview', async (req, res) => {
    const input = body(req, aiRequestSchema);
    if (input.topicId && !(await prisma.topic.count({ where: { id: input.topicId, subject: { roadmap: { ownerId: ownerId(req) } } } }))) throw notFound('Topic');
    const context = await buildContext(ownerId(req), input, tz(req), req.auth!.dailyMinutes);
    const prompt = buildPrompt(input, context);
    ok(res, { ...prompt, characters: prompt.system.length + prompt.user.length });
  });

  /** Sends the previewed request. Returns a draft only — nothing in the app is changed automatically. */
  r.post('/ai/run', aiLimiter, async (req, res) => {
    const owner = ownerId(req);
    const input = body(req, aiRequestSchema.and(z.object({ confirmed: z.literal(true, { errorMap: () => ({ message: 'Confirm the data preview first' }) }) })));
    if (!aiConfigured()) throw new AppError(503, 'AI_DISABLED', 'The AI assistant is not configured. Add AI_PROVIDER, AI_API_KEY and AI_MODEL to .env to enable it.');
    if ((await usageToday(owner, tz(req))) >= env.AI_DAILY_REQUEST_LIMIT) {
      throw new AppError(429, 'AI_DAILY_LIMIT', `Daily AI request limit (${env.AI_DAILY_REQUEST_LIMIT}) reached. It resets at midnight.`);
    }
    if (input.topicId && !(await prisma.topic.count({ where: { id: input.topicId, subject: { roadmap: { ownerId: owner } } } }))) throw notFound('Topic');
    const context = await buildContext(owner, input, tz(req), req.auth!.dailyMinutes);
    const prompt = buildPrompt(input, context);
    let text = '';
    let okCall = false;
    try {
      text = await callProvider(prompt.system, prompt.user);
      okCall = true;
    } finally {
      await prisma.aiUsage.create({
        data: { ownerId: owner, feature: input.feature, provider: env.AI_PROVIDER, model: env.AI_MODEL, inputChars: prompt.system.length + prompt.user.length, outputChars: text.length, ok: okCall },
      });
    }
    ok(res, { text, quiz: input.feature === 'quiz' ? parseQuiz(text) : undefined, provider: env.AI_PROVIDER, model: env.AI_MODEL, draft: true });
  });

  /** Save reviewed AI quiz drafts to the question bank as DRAFT items labelled AI-generated. */
  r.post('/ai/quiz/save', async (req, res) => {
    const owner = ownerId(req);
    const input = body(
      req,
      z.object({
        section: Section.default('TECHNICAL'),
        topicId: z.string().uuid().nullish(),
        questions: z
          .array(
            z.object({
              stem: z.string().trim().min(3).max(5000),
              options: z.array(z.string().trim().min(1).max(2000)).min(2).max(6),
              correctIndex: z.number().int().min(0).max(5),
              explanation: z.string().max(10_000).nullish(),
            }),
          )
          .min(1)
          .max(20),
      }),
    );
    let subjectId: string | null = null;
    if (input.topicId) {
      const t = await prisma.topic.findFirst({ where: { id: input.topicId, subject: { roadmap: { ownerId: owner } } }, select: { subjectId: true } });
      if (!t) throw notFound('Topic');
      subjectId = t.subjectId;
    }
    const created = await prisma.$transaction(
      input.questions
        .filter((q) => q.correctIndex < q.options.length)
        .map((q) =>
          prisma.question.create({
            data: {
              ownerId: owner,
              section: input.section,
              stem: q.stem,
              explanation: q.explanation ?? null,
              sourceLabel: `AI draft (${env.AI_MODEL || 'model'}) — verify before use`,
              provenance: 'AI_DRAFT',
              reviewStatus: 'DRAFT',
              topicId: input.topicId ?? null,
              subjectId,
              options: { create: q.options.map((text, order) => ({ text, order, isCorrect: order === q.correctIndex })) },
            },
          }),
        ),
    );
    ok(res, { created: created.length }, 201);
  });

  return r;
}
