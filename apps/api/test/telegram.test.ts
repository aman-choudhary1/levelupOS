import { beforeEach, describe, expect, it } from 'vitest';
import { addDays, startOfLocalDay, toDbDate, toLocalDate } from '@levelup/shared';
import { prisma } from '../src/db.js';
import { handleUpdate, sendDueReminders, type Screen, type Telegram, type Update } from '../src/services/telegram-bot.js';
import { createUser, resetDb } from './helpers.js';

const TZ = 'Asia/Kolkata';
const ME = 42;
const date = toLocalDate(new Date(), TZ);
/** An instant on today's local date at hh:mm. */
const at = (h: number, m = 0) => new Date(startOfLocalDay(date, TZ).getTime() + (h * 60 + m) * 60_000);

interface Call {
  method: string;
  params: Record<string, unknown> & { text?: string; reply_markup?: { inline_keyboard?: { text: string; callback_data: string }[][] } };
}
function fakeTelegram() {
  const calls: Call[] = [];
  let failNext = false;
  const tg: Telegram = async (method, params = {}) => {
    if (failNext && method === 'sendMessage') {
      failNext = false;
      throw new Error('network down');
    }
    calls.push({ method, params: params as Call['params'] });
    return { message_id: calls.length };
  };
  const sent = () => calls.filter((c) => c.method === 'sendMessage' || c.method === 'editMessageText');
  return {
    tg,
    calls,
    failOnce: () => (failNext = true),
    last: () => sent().at(-1)!.params,
    buttons: () => (sent().at(-1)!.params.reply_markup?.inline_keyboard ?? []).flat(),
    clear: () => calls.splice(0),
  };
}

let nextId = 1;
const text = (t: string, from = ME, type = 'private', reply?: string): Update => ({
  update_id: nextId++,
  message: { message_id: nextId, date: Math.floor(Date.now() / 1000), chat: { id: from, type }, from: { id: from }, text: t, ...(reply ? { reply_to_message: { text: reply } } : {}) },
});
const tap = (data: string, shown: Pick<Screen, 'text'> = { text: '' }): Update => ({
  update_id: nextId++,
  callback_query: { id: `cb${nextId}`, from: { id: ME }, data, message: { message_id: nextId, date: 0, chat: { id: ME, type: 'private' }, text: shown.text } },
});

describe('Telegram bot', () => {
  let ownerId: string;
  let t: ReturnType<typeof fakeTelegram>;
  beforeEach(async () => {
    await resetDb();
    ownerId = (await createUser()).id;
    t = fakeTelegram();
  });

  it('answers only the configured user in a private chat, and shares no data before setup', async () => {
    await prisma.task.create({ data: { ownerId, title: 'Secret task', dueDate: toDbDate(date) } });
    await handleUpdate(t.tg, text('/today', 999), ME);
    await handleUpdate(t.tg, text('/today', ME, 'group'), ME);
    expect(t.calls).toHaveLength(0);

    await handleUpdate(t.tg, text('/today', 999), null);
    expect(t.calls).toHaveLength(0);
    await handleUpdate(t.tg, text('/start', 999), null);
    expect(t.last().text).toContain('TELEGRAM_USER_ID=999');
    expect(t.last().text).not.toContain('Secret task');
  });

  it('adds a task from Hinglish text, lists it in /today and marks it done from a button', async () => {
    await handleUpdate(t.tg, text('/add kal shaam 7 baje DBMS revise 45m !high #study'), ME);
    expect(t.last().text).toContain('Task jud gaya: DBMS revise');
    const task = await prisma.task.findFirstOrThrow({ where: { ownerId } });
    expect(task).toMatchObject({ title: 'DBMS revise', priority: 'HIGH', category: 'STUDY', estimatedMinutes: 45, tags: ['telegram'] });
    expect(task.dueDate).toEqual(toDbDate(addDays(date, 1)));
    expect(task.plannedStart).toEqual(new Date(startOfLocalDay(addDays(date, 1), TZ).getTime() + 19 * 3600_000));

    await prisma.task.update({ where: { id: task.id }, data: { dueDate: toDbDate(date), plannedStart: null } });
    await prisma.task.create({ data: { ownerId, title: 'Follow up · Acme Corp', autoKind: 'follow:123', dueDate: toDbDate(date) } });
    await handleUpdate(t.tg, text('/today'), ME);
    expect(t.last().text).toContain('DBMS revise');
    expect(t.last().text).toContain('Job follow-up');
    expect(t.last().text).not.toContain('Acme');
    const done = t.buttons().find((b) => b.callback_data === `dt:${task.id}`)!;
    await handleUpdate(t.tg, tap(done.callback_data), ME);
    expect((await prisma.task.findUniqueOrThrow({ where: { id: task.id } })).status).toBe('DONE');
    expect(t.last().text).not.toContain('DBMS revise');

    // The undo button on a fresh /add removes only that task.
    await handleUpdate(t.tg, text('/add buy notebook'), ME);
    const added = await prisma.task.findFirstOrThrow({ where: { title: 'buy notebook' } });
    expect(added.dueDate).toEqual(toDbDate(date));
    await handleUpdate(t.tg, tap(`x:${added.id}`), ME);
    expect(await prisma.task.count({ where: { id: added.id } })).toBe(0);
  });

  it('runs a quiz that saves wrong answers as mistakes and grades due mistakes on a right answer', async () => {
    const q = await prisma.question.create({
      data: {
        ownerId,
        section: 'TECHNICAL',
        stem: 'Which normal form removes transitive dependencies?',
        sourceLabel: 'Starter set',
        explanation: '3NF removes them.',
        options: { create: ['1NF', '2NF', '3NF', 'BCNF'].map((text, order) => ({ text, order, isCorrect: order === 2 })) },
      },
    });
    await handleUpdate(t.tg, text('/quiz'), ME);
    expect(t.last().text).toContain('transitive');
    expect(t.last().text).toContain('draft');
    expect(t.buttons().map((b) => b.text)).toEqual(['A', 'B', 'C', 'D']);

    await handleUpdate(t.tg, tap(`q:${q.id}:0`), ME);
    expect(t.last().text).toContain('Galat');
    const mistake = await prisma.mistake.findFirstOrThrow({ where: { ownerId, questionId: q.id } });
    expect(mistake).toMatchObject({ source: 'EXAM', yourAnswer: 'A. 1NF', correctAnswer: 'C. 3NF', resolvedAt: null });

    await prisma.mistake.update({ where: { id: mistake.id }, data: { nextReviewDate: toDbDate(date) } });
    await handleUpdate(t.tg, tap(`q:${q.id}:2`), ME);
    expect(t.last().text).toContain('Sahi jawab');
    const reviewed = await prisma.mistake.findUniqueOrThrow({ where: { id: mistake.id } });
    expect(reviewed.reviewCount).toBe(1);
    expect(reviewed.nextReviewDate!.getTime()).toBeGreaterThan(toDbDate(date).getTime());
    expect(await prisma.mistake.count()).toBe(1);

    await handleUpdate(t.tg, text('/quiz no-such-subject'), ME);
    expect(t.last().text).toContain('koi question nahi mila');
  });

  it('sends each reminder once, and retries one that could not be delivered', async () => {
    const block = await prisma.task.create({ data: { ownerId, title: 'Deep work', dueDate: toDbDate(date), plannedStart: at(10), estimatedMinutes: 50 } });
    const job = await prisma.jobApplication.create({ data: { ownerId, company: 'Acme Corp', role: 'Developer' } });
    await prisma.interviewRound.create({ data: { jobId: job.id, name: 'Tech round', scheduledAt: at(10, 45) } });

    await sendDueReminders(t.tg, ME, at(10, 2));
    const texts = t.calls.map((c) => c.params.text ?? '');
    expect(texts.some((x) => x.includes('Good morning') && x.includes('Deep work'))).toBe(true);
    expect(texts.some((x) => x.startsWith('⏰') && x.includes('Deep work'))).toBe(true);
    expect(texts.some((x) => x.includes('Interview'))).toBe(true);
    expect(texts.join('\n')).not.toContain('Acme');
    const count = t.calls.length;
    await sendDueReminders(t.tg, ME, at(10, 3));
    expect(t.calls).toHaveLength(count);

    // Snooze moves the block 15 minutes, which brings a fresh reminder.
    await handleUpdate(t.tg, tap(`s:${block.id}`, { text: '⏰ Deep work' }), ME, at(10, 4));
    const snoozed = await prisma.task.findUniqueOrThrow({ where: { id: block.id } });
    expect(snoozed.plannedStart).toEqual(at(10, 19));
    t.clear();
    t.failOnce();
    await expect(sendDueReminders(t.tg, ME, at(10, 20))).rejects.toThrow('network down');
    await sendDueReminders(t.tg, ME, at(10, 21));
    expect(t.calls.filter((c) => c.params.text?.startsWith('⏰'))).toHaveLength(1);

    // The evening check-in arrives after the shutdown time unless the shutdown is already done.
    t.clear();
    await sendDueReminders(t.tg, ME, at(21, 40));
    expect(t.calls.some((c) => c.params.text?.includes('Din ka check-in'))).toBe(true);
  });

  it('ticks habits, saves the mood and turns a reply into tomorrow’s top 3', async () => {
    const habit = await prisma.habit.create({ data: { ownerId, title: 'Gym' } });
    await handleUpdate(t.tg, text('/review'), ME);
    const shown = { text: t.last().text! };
    expect(shown.text).toContain('Din ka check-in');
    await handleUpdate(t.tg, tap(`h:${habit.id}:${date}`, shown), ME);
    expect(await prisma.habitLog.count({ where: { habitId: habit.id, status: 'DONE' } })).toBe(1);
    expect(t.buttons()[0]!.text).toBe('✅ Gym');
    await handleUpdate(t.tg, tap(`h:${habit.id}:${date}`, shown), ME);
    expect(await prisma.habitLog.count({ where: { habitId: habit.id } })).toBe(0);
    await handleUpdate(t.tg, tap(`h:${habit.id}:${addDays(date, 1)}`, shown), ME);
    expect(await prisma.habitLog.count({ where: { habitId: habit.id } })).toBe(0);

    await handleUpdate(t.tg, tap(`m:${date}:4`), ME);
    expect((await prisma.dailyReview.findFirstOrThrow({ where: { ownerId } })).mood).toBe(4);
    const prompt = t.last();
    expect(prompt.reply_markup).toEqual({ force_reply: true });

    await handleUpdate(t.tg, text('1. DSA graphs\n2. Resume update\n- Mock test\nextra line', ME, 'private', prompt.text), ME);
    await handleUpdate(t.tg, text('DSA graphs\nResume update\nMock test', ME, 'private', prompt.text), ME);
    const top = await prisma.task.findMany({ where: { ownerId, tags: { has: 'top-3' } }, orderBy: { title: 'asc' } });
    expect(top.map((x) => x.title)).toEqual(['DSA graphs', 'Mock test', 'Resume update']);
    expect(top.every((x) => x.dueDate!.getTime() === toDbDate(addDays(date, 1)).getTime())).toBe(true);
    expect((await prisma.dailyReview.findFirstOrThrow({ where: { ownerId } })).nextSteps).toBe('1. DSA graphs\n2. Resume update\n3. Mock test');
  });

  // The planner always plans from the real current time, so the last half hour of a day has no room left.
  it.skipIf(new Date().getTime() > at(23, 15).getTime())('previews the rest of the day and saves exactly that plan', async () => {
    await prisma.settings.create({ data: { ownerId, preferences: { dayStartTime: '00:00', dayEndTime: '23:59' } } });
    await prisma.task.create({ data: { ownerId, title: 'Write resume', dueDate: toDbDate(date), estimatedMinutes: 30, category: 'CAREER' } });
    const morning = new Date();
    await handleUpdate(t.tg, text('/plan'), ME, morning);
    expect(t.last().text).toContain('Write resume');
    expect(await prisma.dayPlan.count()).toBe(0);
    const apply = t.buttons().find((b) => b.callback_data.startsWith('pa:'))!;

    await handleUpdate(t.tg, tap('pa:stale'), ME, morning);
    expect(await prisma.dayPlan.count()).toBe(0);
    const fresh = t.buttons().find((b) => b.callback_data.startsWith('pa:'))!;
    expect(fresh.callback_data).not.toBe(apply.callback_data);

    await handleUpdate(t.tg, tap(fresh.callback_data), ME, morning);
    expect(t.last().text).toContain('Plan save ho gaya');
    expect(await prisma.dayPlan.count()).toBe(1);
    const resume = await prisma.task.findFirstOrThrow({ where: { title: 'Write resume' } });
    expect(resume.plannedStart!.getTime()).toBeGreaterThanOrEqual(Math.floor(morning.getTime() / 60_000) * 60_000);
  });
});
