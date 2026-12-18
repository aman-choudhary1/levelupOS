import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import type { CookieOptions } from 'express';
import { env } from '../env.js';
import { prisma } from '../db.js';

export const SESSION_COOKIE = 'lu_session';
export const CSRF_COOKIE = 'lu_csrf';
export const CSRF_HEADER = 'x-csrf-token';

// Argon2id (algorithm 2) with OWASP-recommended parameters.
const ARGON = { algorithm: 2 as const, memoryCost: 19_456, timeCost: 2, parallelism: 1 };

export const hashPassword = (password: string) => hash(password, ARGON);
export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

/** A precomputed hash used to equalise timing when the email does not exist. */
let dummyHash: string | null = null;
export async function dummyVerify(password: string) {
  dummyHash ??= await hashPassword('levelup-timing-equaliser-0000');
  await verifyPassword(dummyHash, password);
}

export const tokenHash = (token: string) => createHmac('sha256', env.SESSION_SECRET).update(token).digest('hex');

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export async function createSession(userId: string) {
  const token = randomBytes(32).toString('base64url');
  const csrfToken = randomBytes(24).toString('base64url');
  const expiresAt = new Date(Date.now() + env.SESSION_DAYS * 86_400_000);
  await prisma.session.create({ data: { userId, tokenHash: tokenHash(token), csrfToken, expiresAt } });
  return { token, csrfToken, expiresAt };
}

export function sessionCookieOptions(expiresAt?: Date): CookieOptions {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: 'strict',
    path: '/',
    ...(expiresAt ? { expires: expiresAt } : {}),
  };
}

/** The CSRF cookie is readable by the page (double-submit pattern) but strict same-site. */
export function csrfCookieOptions(expiresAt?: Date): CookieOptions {
  return { httpOnly: false, secure: env.COOKIE_SECURE, sameSite: 'strict', path: '/', ...(expiresAt ? { expires: expiresAt } : {}) };
}

export const safeUser = (u: { id: string; email: string; name: string; timezone: string; theme: string; dailyMinutes: number; createdAt: Date }) => ({
  id: u.id,
  email: u.email,
  name: u.name,
  timezone: u.timezone,
  theme: u.theme,
  dailyMinutes: u.dailyMinutes,
  createdAt: u.createdAt,
});
