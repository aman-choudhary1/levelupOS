import type { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { ZodError } from 'zod';
import { env } from './env.js';
import { prisma } from './db.js';
import { AppError, mapPrismaError } from './lib/http.js';
import { CSRF_HEADER, SESSION_COOKIE, safeEqual, tokenHash } from './lib/auth.js';

export interface AuthContext {
  userId: string;
  sessionId: string;
  csrfToken: string;
  timezone: string;
  dailyMinutes: number;
  name: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export const ownerId = (req: Request): string => {
  if (!req.auth) throw new AppError(401, 'UNAUTHENTICATED', 'Please sign in');
  return req.auth.userId;
};
export const tz = (req: Request): string => req.auth?.timezone ?? 'Asia/Kolkata';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Reject cross-origin state-changing requests (defence in depth with SameSite + CSRF token). */
export function originGuard(req: Request, _res: Response, next: NextFunction) {
  if (SAFE_METHODS.has(req.method)) return next();
  const origin = req.get('origin');
  if (!origin) {
    // Non-browser clients (tests/CLI) send no Origin; browsers always send it on CORS-relevant requests.
    const fetchSite = req.get('sec-fetch-site');
    if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') {
      return next(new AppError(403, 'FORBIDDEN_ORIGIN', 'Cross-site request blocked'));
    }
    return next();
  }
  const host = req.get('host');
  const sameHost = host ? [`http://${host}`, `https://${host}`].includes(origin) : false;
  if (origin === env.APP_ORIGIN || sameHost) return next();
  return next(new AppError(403, 'FORBIDDEN_ORIGIN', 'Cross-site request blocked'));
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token || typeof token !== 'string') return next(new AppError(401, 'UNAUTHENTICATED', 'Please sign in'));
  const session = await prisma.session.findUnique({
    where: { tokenHash: tokenHash(token) },
    include: { user: { select: { id: true, timezone: true, dailyMinutes: true, name: true } } },
  });
  if (!session || session.revokedAt || session.expiresAt <= new Date()) {
    return next(new AppError(401, 'SESSION_EXPIRED', 'Your session has expired. Please sign in again.'));
  }
  req.auth = {
    userId: session.user.id,
    sessionId: session.id,
    csrfToken: session.csrfToken,
    timezone: session.user.timezone,
    dailyMinutes: session.user.dailyMinutes,
    name: session.user.name,
  };
  // Touch lastSeenAt at most every 5 minutes.
  if (Date.now() - session.lastSeenAt.getTime() > 300_000) {
    await prisma.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } });
  }
  next();
}

export function requireCsrf(req: Request, _res: Response, next: NextFunction) {
  if (SAFE_METHODS.has(req.method)) return next();
  const header = req.get(CSRF_HEADER);
  if (!req.auth || !header || !safeEqual(header, req.auth.csrfToken)) {
    return next(new AppError(403, 'CSRF_FAILED', 'Security token missing or invalid. Refresh the page and try again.'));
  }
  next();
}

const limiterResponse = (_req: Request, res: Response) =>
  res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many requests. Please wait and try again.' } });

export const loginLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: env.LOGIN_RATE_LIMIT,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  handler: limiterResponse,
});

export const apiLimiter = rateLimit({
  windowMs: 60_000,
  limit: env.NODE_ENV === 'test' ? 100_000 : 900,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: limiterResponse,
});

export const aiLimiter = rateLimit({
  windowMs: 60_000,
  limit: 6,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: limiterResponse,
});

export function notFoundHandler(_req: Request, res: Response) {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } });
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  let appErr: AppError | null = err instanceof AppError ? err : mapPrismaError(err);
  if (!appErr && err instanceof ZodError) appErr = new AppError(400, 'VALIDATION_ERROR', 'Invalid request');
  if (!appErr && err && typeof err === 'object' && 'type' in err && (err as { type: string }).type === 'entity.parse.failed') {
    appErr = new AppError(400, 'INVALID_JSON', 'Malformed JSON body');
  }
  if (!appErr && err && typeof err === 'object' && 'type' in err && (err as { type: string }).type === 'entity.too.large') {
    appErr = new AppError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
  }
  if (!appErr) {
    // Log only method/path and error class/message — never bodies, cookies or personal data.
    const e = err as Error;
    console.error(`[api] ${req.method} ${req.path} → ${e?.name ?? 'Error'}: ${e?.message ?? 'unknown'}`);
    appErr = new AppError(500, 'INTERNAL', 'Something went wrong on our side');
  }
  res.status(appErr.status).json({
    error: {
      code: appErr.code,
      message: appErr.message,
      ...(appErr.fieldErrors ? { fieldErrors: appErr.fieldErrors } : {}),
      ...(appErr.details !== undefined ? { details: appErr.details } : {}),
    },
  });
}
