import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { prisma } from '../src/db.js';
import { ORIGIN, PASSWORD, createUser, getApp, login, resetDb } from './helpers.js';

describe('auth, sessions, CSRF and ownership', () => {
  beforeEach(async () => {
    await resetDb();
    await createUser();
  });

  it('health is public and minimal', async () => {
    const res = await request(getApp()).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { status: 'ok' } });
  });

  it('blocks unauthenticated requests', async () => {
    const res = await request(getApp()).get('/api/v1/dashboard');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('rejects a wrong password without revealing which field was wrong', async () => {
    const res = await request(getApp()).post('/api/v1/auth/login').set('Origin', ORIGIN).send({ email: 'owner@test.local', password: 'nope-nope-nope-1' });
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Email or password is incorrect');
    const unknown = await request(getApp()).post('/api/v1/auth/login').set('Origin', ORIGIN).send({ email: 'ghost@test.local', password: PASSWORD });
    expect(unknown.status).toBe(401);
    expect(unknown.body.error.message).toBe('Email or password is incorrect');
  });

  it('sets HttpOnly, SameSite=Strict session cookie and returns a safe profile', async () => {
    const res = await request(getApp()).post('/api/v1/auth/login').set('Origin', ORIGIN).send({ email: 'OWNER@test.local', password: PASSWORD });
    expect(res.status).toBe(200);
    const cookies = ([] as string[]).concat(res.headers['set-cookie']);
    const session = cookies.find((c) => c.startsWith('lu_session='))!;
    expect(session).toMatch(/HttpOnly/i);
    expect(session).toMatch(/SameSite=Strict/i);
    expect(res.body.data.user.passwordHash).toBeUndefined();
    expect(res.body.data.user.email).toBe('owner@test.local');
    // Token stored hashed, never raw.
    const raw = session.split(';')[0].split('=')[1];
    expect(await prisma.session.count({ where: { tokenHash: raw } })).toBe(0);
  });

  it('requires a CSRF token for mutations and blocks foreign origins', async () => {
    const c = await login();
    const noCsrf = await request(getApp()).post('/api/v1/roadmaps').set('Cookie', c.cookie).set('Origin', ORIGIN).send({ title: 'X' });
    expect(noCsrf.status).toBe(403);
    expect(noCsrf.body.error.code).toBe('CSRF_FAILED');
    const evil = await request(getApp()).post('/api/v1/roadmaps').set('Cookie', c.cookie).set('Origin', 'https://evil.example').set('X-CSRF-Token', c.csrf).send({ title: 'X' });
    expect(evil.status).toBe(403);
    expect(evil.body.error.code).toBe('FORBIDDEN_ORIGIN');
    const good = await c.post('/roadmaps', { title: 'Mine' });
    expect(good.status).toBe(201);
  });

  it('logout revokes the session; expired sessions are rejected', async () => {
    const c = await login();
    expect((await c.get('/auth/me')).status).toBe(200);
    expect((await c.post('/auth/logout')).status).toBe(200);
    expect((await c.get('/auth/me')).status).toBe(401);

    const c2 = await login();
    await prisma.session.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    const res = await c2.get('/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('SESSION_EXPIRED');
  });

  it('changing password revokes other sessions and validates the current password', async () => {
    const a = await login();
    const b = await login();
    const bad = await a.post('/auth/password', { currentPassword: 'wrong-wrong-1', newPassword: 'another-strong-pass-9' });
    expect(bad.status).toBe(400);
    const okRes = await a.post('/auth/password', { currentPassword: PASSWORD, newPassword: 'another-strong-pass-9' });
    expect(okRes.status).toBe(200);
    expect((await a.get('/auth/me')).status).toBe(200);
    expect((await b.get('/auth/me')).status).toBe(401);
  });

  it('enforces owner isolation including nested ids (404, never 403/200)', async () => {
    await createUser('intruder@test.local', 'Other');
    const owner = await login();
    const intruder = await login('intruder@test.local');
    const rm = (await owner.post('/roadmaps', { title: 'Private' })).body.data;
    const subject = (await owner.post(`/roadmaps/${rm.id}/subjects`, { title: 'S' })).body.data;
    const topic = (await owner.post(`/subjects/${subject.id}/topics`, { title: 'T' })).body.data;
    const job = (await owner.post('/jobs', { company: 'Acme', role: 'Dev' })).body.data;
    for (const url of [`/roadmaps/${rm.id}`, `/topics/${topic.id}`, `/jobs/${job.id}`]) {
      expect((await intruder.get(url)).status).toBe(404);
    }
    expect((await intruder.patch(`/topics/${topic.id}`, { status: 'COMPLETED' })).status).toBe(404);
    expect((await intruder.post(`/subjects/${subject.id}/topics`, { title: 'inject' })).status).toBe(404);
    expect((await intruder.del(`/jobs/${job.id}`)).status).toBe(404);
    // Linking someone else's topic from your own task is refused.
    expect((await intruder.post('/tasks', { title: 'x', topicId: topic.id })).status).toBe(404);
    expect((await intruder.get('/roadmaps')).body.data).toHaveLength(0);
    // Malformed ids behave as not found.
    expect((await owner.get('/roadmaps/not-a-uuid')).status).toBe(404);
  });

  it('validates input with field errors', async () => {
    const c = await login();
    const res = await c.post('/jobs', { company: '', role: 'Dev', url: 'javascript:alert(1)' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(Object.keys(res.body.error.fieldErrors)).toEqual(expect.arrayContaining(['company', 'url']));
  });
  it('rate-limits repeated failed logins', async () => {
    let last = 0;
    for (let i = 0; i < 7; i++) {
      last = (await request(getApp()).post('/api/v1/auth/login').set('Origin', ORIGIN).send({ email: 'owner@test.local', password: 'bad-password-123' })).status;
    }
    expect(last).toBe(429);
  });
});

describe('auto-login (personal local mode)', () => {
  it('is disabled unless AUTO_LOGIN=true', async () => {
    const res = await request(getApp()).post('/api/v1/auth/auto-login').set('Origin', ORIGIN);
    expect(res.status).toBe(404);
    const status = await request(getApp()).get('/api/v1/auth/status');
    expect(status.body.data.autoLogin).toBe(false);
  });
});
