import { Router } from 'express';
import { changePasswordSchema, loginSchema } from '@levelup/shared';
import { prisma } from '../db.js';
import { AppError, body, ok } from '../lib/http.js';
import {
  CSRF_COOKIE,
  SESSION_COOKIE,
  createSession,
  csrfCookieOptions,
  dummyVerify,
  hashPassword,
  safeUser,
  sessionCookieOptions,
  verifyPassword,
} from '../lib/auth.js';
import { randomBytes } from 'node:crypto';
import { env } from '../env.js';
import { seedOwner } from '../services/seed.js';
import { loginLimiter, ownerId } from '../middleware.js';

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

export function authPublicRoutes() {
  const r = Router();

  r.post('/login', loginLimiter, async (req, res) => {
    const { email, password } = body(req, loginSchema);
    const user = await prisma.user.findUnique({ where: { email } });
    const valid = user ? await verifyPassword(user.passwordHash, password) : (await dummyVerify(password), false);
    if (!user || !valid) throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect');
    // Opportunistically purge expired sessions.
    await prisma.session.deleteMany({ where: { userId: user.id, expiresAt: { lt: new Date() } } });
    const s = await createSession(user.id);
    res.cookie(SESSION_COOKIE, s.token, sessionCookieOptions(s.expiresAt));
    res.cookie(CSRF_COOKIE, s.csrfToken, csrfCookieOptions(s.expiresAt));
    ok(res, { user: safeUser(user), csrfToken: s.csrfToken });
  });

  /** Lets the login page know whether an owner exists (no details leaked). */
  r.get('/status', async (_req, res) => {
    const count = await prisma.user.count();
    ok(res, { ownerConfigured: count > 0, autoLogin: env.AUTO_LOGIN });
  });

  /**
   * Personal local mode (AUTO_LOGIN=true): sign in the single owner without a password,
   * but only for connections from this machine (loopback). Creates the owner on first use.
   */
  r.post('/auto-login', async (req, res) => {
    if (!env.AUTO_LOGIN) throw new AppError(404, 'NOT_FOUND', 'Route not found');
    const ip = req.socket.remoteAddress ?? '';
    // Behind a proxy every request looks local, so auto-login is refused there.
    if (!LOOPBACK.has(ip) || env.TRUST_PROXY || req.get('x-forwarded-for')) throw new AppError(403, 'LOCAL_ONLY', 'Auto-login only works on this computer');
    let user = await prisma.user.findFirst({ orderBy: { createdAt: 'asc' } });
    if (!user) {
      user = await prisma.user.create({
        data: { email: 'owner@levelup.local', name: 'Aman', passwordHash: await hashPassword(randomBytes(32).toString('base64url')) },
      });
      await seedOwner(user.id);
    }
    const s = await createSession(user.id);
    res.cookie(SESSION_COOKIE, s.token, sessionCookieOptions(s.expiresAt));
    res.cookie(CSRF_COOKIE, s.csrfToken, csrfCookieOptions(s.expiresAt));
    ok(res, { user: safeUser(user), csrfToken: s.csrfToken });
  });

  return r;
}

export function authRoutes() {
  const r = Router();

  r.get('/me', async (req, res) => {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: ownerId(req) } });
    ok(res, { user: safeUser(user), csrfToken: req.auth!.csrfToken });
  });

  r.post('/logout', async (req, res) => {
    await prisma.session.update({ where: { id: req.auth!.sessionId }, data: { revokedAt: new Date() } });
    res.clearCookie(SESSION_COOKIE, sessionCookieOptions());
    res.clearCookie(CSRF_COOKIE, csrfCookieOptions());
    ok(res, { ok: true });
  });

  r.post('/logout-all', async (req, res) => {
    await prisma.session.updateMany({ where: { userId: ownerId(req), revokedAt: null }, data: { revokedAt: new Date() } });
    res.clearCookie(SESSION_COOKIE, sessionCookieOptions());
    res.clearCookie(CSRF_COOKIE, csrfCookieOptions());
    ok(res, { ok: true });
  });

  r.post('/password', async (req, res) => {
    const { currentPassword, newPassword } = body(req, changePasswordSchema);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: ownerId(req) } });
    if (!(await verifyPassword(user.passwordHash, currentPassword))) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Current password is incorrect', { currentPassword: ['Incorrect password'] });
    }
    await prisma.$transaction([
      prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(newPassword) } }),
      // Revoke every other session after a password change.
      prisma.session.updateMany({
        where: { userId: user.id, id: { not: req.auth!.sessionId }, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    ok(res, { ok: true });
  });

  r.get('/sessions', async (req, res) => {
    const sessions = await prisma.session.findMany({
      where: { userId: ownerId(req), revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, createdAt: true, lastSeenAt: true, expiresAt: true },
      orderBy: { lastSeenAt: 'desc' },
    });
    ok(res, sessions.map((s) => ({ ...s, current: s.id === req.auth!.sessionId })));
  });

  return r;
}
