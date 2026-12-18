import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { hashPassword } from '../src/lib/auth.js';

export const ORIGIN = 'http://localhost:5180';
export const PASSWORD = 'correct-horse-42-battery';
let app: Express | null = null;
export const getApp = () => (app ??= createApp());

export async function resetDb() {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"public"."${t.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`);
}

export async function createUser(email = 'owner@test.local', name = 'Aman') {
  return prisma.user.create({ data: { email, name, passwordHash: await hashPassword(PASSWORD) } });
}

export interface Client {
  get: (url: string) => request.Test;
  post: (url: string, body?: object) => request.Test;
  put: (url: string, body?: object) => request.Test;
  patch: (url: string, body?: object) => request.Test;
  del: (url: string) => request.Test;
  csrf: string;
  cookie: string[];
}

/** Log in and return a client that sends the session cookie, CSRF header and same-origin Origin. */
export async function login(email = 'owner@test.local'): Promise<Client> {
  const res = await request(getApp()).post('/api/v1/auth/login').set('Origin', ORIGIN).send({ email, password: PASSWORD });
  if (res.status !== 200) throw new Error(`login failed ${res.status} ${JSON.stringify(res.body)}`);
  const cookie = ([] as string[]).concat(res.headers['set-cookie'] ?? []).map((c) => c.split(';')[0]);
  const csrf = res.body.data.csrfToken as string;
  const withAuth = (t: request.Test) => t.set('Cookie', cookie).set('Origin', ORIGIN).set('X-CSRF-Token', csrf);
  const a = request(getApp());
  return {
    csrf,
    cookie,
    get: (url) => withAuth(a.get(`/api/v1${url}`)),
    post: (url, body) => withAuth(a.post(`/api/v1${url}`)).send(body ?? {}),
    put: (url, body) => withAuth(a.put(`/api/v1${url}`)).send(body ?? {}),
    patch: (url, body) => withAuth(a.patch(`/api/v1${url}`)).send(body ?? {}),
    del: (url) => withAuth(a.delete(`/api/v1${url}`)),
  };
}
