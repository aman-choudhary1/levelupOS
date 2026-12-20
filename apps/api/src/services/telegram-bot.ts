/**
 * What the personal Telegram bot says and does. Every query is scoped to the single owner, and only the
 * configured Telegram user in a private chat gets past the first check. Company names, saved notes and
 * other job details are left out of messages because they pass through Telegram's servers.
 */
import { randomUUID } from 'node:crypto';
import {
  addDays,
  capacity,
  createNoteSchema,
  createTaskSchema,
  fromClock,
  growthSchema,
  isIsoDate,
  localRange,
  parseChatTask,
  startOfLocalDay,
  toDbDate,
  toLocalDate,
  weekdayOf,
} from '@levelup/shared';
import type { Prisma, TaskCategory } from '@prisma/client';
import { prisma } from '../db.js';
import { materializeRecurring } from '../modules/planner.js';
import { getSettings } from './common.js';
import { courseView } from './course.js';
import { applyDayPlan, localMinute, previewDayPlan } from './dayplan.js';
import { studyMinutesByDay } from './metrics.js';
import { reviewMistake } from './mistakes.js';
import { mistakesDueWhere } from './readiness.js';

export type Telegram = (method: string, params?: Record<string, unknown>) => Promise<unknown>;

interface Message {
  message_id: number;
  date: number;
  chat: { id: number; type: string };
  from?: { id: number };
  text?: string;
  reply_to_message?: { text?: string };
}
export interface Update {
  update_id: number;
  message?: Message;
  callback_query?: { id: string; from: { id: number }; data?: string; message?: Message };
}
interface Button {
  text: string;
  callback_data: string;
}
export interface Screen {
  text: string;
  buttons?: Button[][];
  forceReply?: boolean;
}
interface Owner {
  id: string;
  timezone: string;
  dailyMinutes: number;
}

export const COMMANDS = [
  { command: 'today', description: 'Aaj ka plan' },
  { command: 'plan', description: 'Baaki din ka time-blocked plan' },
  { command: 'add', description: 'Task jodo: /add kal 7 baje DBMS revise' },
  { command: 'note', description: 'Note save karo' },
  { command: 'quiz', description: 'Ek MCQ: /quiz ya /quiz dbms' },
  { command: 'habits', description: 'Aaj ki habits tick karo' },
  { command: 'review', description: 'Raat ka check-in' },
  { command: 'help', description: 'Sab commands' },
];
const HELP = `Main LevelUp bot hoon. Yeh sab kar sakta hoon:

${COMMANDS.map((c) => `/${c.command} - ${c.description}`).join('\n')}

/add mein yeh bhi chalta hai: aaj, kal, parso, friday, shaam 6 baje, 19:30, 45m, !high, #study

Subah ka plan, block shuru hone par reminder aur raat ka check-in main khud bhejunga, jab PC par app chal rahi ho.`;

const OPEN = ['TODO', 'IN_PROGRESS'] as const;
const LETTERS = 'ABCDEFGH';
const MAX_TEXT = 4000; // Telegram allows 4096
const REMINDER_KEEP_DAYS = 14;
const PLAN_TTL_MS = 30 * 60_000;

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const chunk = <T,>(list: T[], size: number) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
const clock = (d: Date, tz: string) => new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: tz }).format(d);
const dayLabel = (date: string) => new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(toDbDate(date));
const markup = (s: Screen) => (s.forceReply ? { force_reply: true } : { inline_keyboard: s.buttons ?? [] });
/** Planner-made follow-up blocks carry the company name. */
const taskTitle = (t: { title: string; autoKind: string | null }) => (t.autoKind?.startsWith('follow:') ? 'Job follow-up' : clip(t.title, 150));

const findOwner = () => prisma.user.findFirst({ orderBy: { createdAt: 'asc' }, select: { id: true, timezone: true, dailyMinutes: true } });

const send = (tg: Telegram, chatId: number, s: Screen) =>
  tg('sendMessage', { chat_id: chatId, text: clip(s.text, MAX_TEXT), reply_markup: markup(s), link_preview_options: { is_disabled: true } });

async function edit(tg: Telegram, m: Message, s: Screen) {
  try {
    await tg('editMessageText', {
      chat_id: m.chat.id,
      message_id: m.message_id,
      text: clip(s.text, MAX_TEXT),
      reply_markup: { inline_keyboard: s.buttons ?? [] },
      link_preview_options: { is_disabled: true },
    });
  } catch (e) {
    // Tapping the same button twice produces an identical message, which Telegram reports as an error.
    if (!(e instanceof Error && e.message.includes('not modified'))) throw e;
  }
}

/* ───────────── today ───────────── */
async function todayScreen(owner: Owner, now: Date, greeting = '📋 Aaj ka plan'): Promise<Screen> {
  const tz = owner.timezone;
  const date = toLocalDate(now, tz);
  const { start, end } = localRange(date, date, tz);
  await materializeRecurring(owner.id, date, date, tz);
  const [tasks, revisions, mistakes, interviews, followUps, plan, course] = await Promise.all([
    prisma.task.findMany({
      where: { ownerId: owner.id, status: { in: [...OPEN] }, OR: [{ dueDate: { lte: toDbDate(date) } }, { plannedStart: { gte: start, lt: end } }] },
      orderBy: [{ plannedStart: { sort: 'asc', nulls: 'last' } }, { priority: 'desc' }, { createdAt: 'asc' }],
      select: { id: true, title: true, autoKind: true, plannedStart: true, estimatedMinutes: true },
    }),
    prisma.revision.count({
      where: { ownerId: owner.id, completedAt: null, dueDate: { lte: toDbDate(date) }, OR: [{ topic: { archivedAt: null } }, { dsaProblem: { archivedAt: null } }] },
    }),
    prisma.mistake.count({ where: mistakesDueWhere(owner.id, date, start) }),
    prisma.interviewRound.findMany({
      where: { job: { ownerId: owner.id, archivedAt: null }, outcome: 'PENDING', scheduledAt: { gte: start, lt: end } },
      orderBy: { scheduledAt: 'asc' },
      select: { scheduledAt: true },
    }),
    prisma.jobApplication.count({
      where: { ownerId: owner.id, archivedAt: null, status: { in: ['APPLIED', 'SCREENING', 'INTERVIEW'] }, followUpDate: { lte: toDbDate(date) } },
    }),
    prisma.dayPlan.findUnique({ where: { ownerId_date: { ownerId: owner.id, date: toDbDate(date) } }, select: { id: true } }),
    courseView(owner.id, tz),
  ]);

  const shown = tasks.slice(0, 10);
  const lines = shown.map((t, i) => {
    const planned = t.plannedStart && t.plannedStart >= start && t.plannedStart < end ? `${clock(t.plannedStart, tz)} · ` : '';
    return `${i + 1}. ${planned}${taskTitle(t)}${t.estimatedMinutes ? ` (${t.estimatedMinutes} min)` : ''}`;
  });
  if (tasks.length > shown.length) lines.push(`… aur ${tasks.length - shown.length} task app mein`);
  const extra = [
    ...interviews.map((i) => `🎤 Interview ${clock(i.scheduledAt!, tz)} (details app mein)`),
    revisions ? `🔁 ${revisions} revision due` : '',
    mistakes ? `🧾 ${mistakes} mistake review due (/quiz)` : '',
    followUps ? `💼 ${followUps} job follow-up due` : '',
    course.installed && course.next ? `🤖 Next AI lesson: ${course.next.title}` : '',
  ].filter(Boolean);
  return {
    text: [`${greeting} · ${dayLabel(date)}`, lines.length ? lines.join('\n') : 'Koi task pending nahi hai.', extra.join('\n')].filter(Boolean).join('\n\n'),
    buttons: [
      ...chunk(
        shown.map((t, i) => ({ text: `✅ ${i + 1}`, callback_data: `dt:${t.id}` })),
        5,
      ),
      [{ text: plan ? '🗓 Baaki din re-plan' : '🗓 Plan banao', callback_data: 'p' }],
    ],
  };
}

/* ───────────── day plan ───────────── */
let pendingPlan: { token: string; ownerId: string; at: number; preview: Awaited<ReturnType<typeof previewDayPlan>> } | null = null;

async function planScreen(owner: Owner, now: Date): Promise<Screen> {
  const tz = owner.timezone;
  const date = toLocalDate(now, tz);
  await materializeRecurring(owner.id, date, date, tz);
  const preview = await previewDayPlan(owner.id, tz, owner.dailyMinutes, { date, mode: 'rest' });
  if (!preview.blocks.length) return { text: 'Aaj ke liye naya block nahi ban raha: din ka time ya daily limit khatam hai, ya kuch pending nahi hai.' };
  pendingPlan = { token: randomUUID().slice(0, 8), ownerId: owner.id, at: now.getTime(), preview };
  const rows = [
    ...preview.fixed.filter((f) => f.status !== 'DONE').map((f) => ({ at: f.startAt, minutes: f.minutes, title: `📌 ${f.taskId ? f.title : 'Interview'}` })),
    ...preview.blocks.map((b) => ({ at: b.startAt, minutes: b.minutes, title: b.key.startsWith('follow:') ? 'Job follow-up' : b.title })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  return {
    text: `🗓 Baaki din ka plan (${preview.plannedMinutes} min)\n\n${rows.map((r) => `${clock(new Date(r.at), tz)} · ${clip(r.title, 120)} (${r.minutes} min)`).join('\n')}${
      preview.overflow.length ? `\n\n${preview.overflow.length} cheezein aaj fit nahi hui.` : ''
    }\n\nAbhi kuch save nahi hua hai.`,
    buttons: [[{ text: '✅ Apply karo', callback_data: `pa:${pendingPlan.token}` }]],
  };
}

/** Saves exactly the plan that was shown, or shows a fresh one if that one is stale. */
async function applyPlan(owner: Owner, now: Date, token: string): Promise<{ screen: Screen; toast: string }> {
  const p = pendingPlan;
  if (!p || p.token !== token || p.ownerId !== owner.id || now.getTime() - p.at > PLAN_TTL_MS) {
    return { screen: await planScreen(owner, now), toast: 'Plan purana tha, naya dekh lo' };
  }
  const { preferences } = await getSettings(owner.id);
  const limit = capacity(preferences.growth ?? growthSchema.parse({}), p.preview.date, owner.dailyMinutes);
  if (p.preview.totalCommitted > limit) {
    return { screen: { text: 'Fixed kaam hi daily limit se zyada hai. App ke Today page mein available time badlo.' }, toast: 'Limit se zyada' };
  }
  pendingPlan = null;
  // Categories come from the planner itself, so they are always valid task categories.
  const blocks = p.preview.blocks.map((b) => ({ ...b, category: b.category as TaskCategory }));
  await applyDayPlan(owner.id, p.preview.date, blocks, p.preview.totalCommitted);
  return { screen: await todayScreen(owner, now, '✅ Plan save ho gaya'), toast: 'Plan save ho gaya' };
}

/* ───────────── add and note ───────────── */
async function addTask(owner: Owner, sentAt: Date, input: string): Promise<Screen> {
  const tz = owner.timezone;
  if (!input) return { text: 'Aise likho: /add kal 7 baje DBMS revise 45m' };
  const p = parseChatTask(input, toLocalDate(sentAt, tz), localMinute(sentAt, tz));
  const start = p.startMinute !== null && isIsoDate(p.dueDate) ? new Date(startOfLocalDay(p.dueDate, tz).getTime() + p.startMinute * 60_000) : null;
  const parsed = createTaskSchema.safeParse({
    title: p.title,
    dueDate: p.dueDate,
    plannedStart: start?.toISOString() ?? null,
    estimatedMinutes: p.estimatedMinutes,
    ...(p.priority ? { priority: p.priority } : {}),
    ...(p.category ? { category: p.category } : {}),
    tags: ['telegram'],
  });
  if (!parsed.success) return { text: 'Task samajh nahi aaya: title aur sahi date chahiye. Jaise: /add kal 7 baje DBMS revise 45m' };
  const d = parsed.data;
  const task = await prisma.task.create({
    data: {
      ownerId: owner.id,
      title: d.title,
      priority: d.priority,
      category: d.category,
      dueDate: toDbDate(p.dueDate),
      plannedStart: start,
      estimatedMinutes: d.estimatedMinutes ?? null,
      tags: d.tags,
    },
  });
  return {
    text: `➕ Task jud gaya: ${task.title}\n${dayLabel(p.dueDate)}${start ? `, ${clock(start, tz)}` : ''}${task.estimatedMinutes ? `, ${task.estimatedMinutes} min` : ''}`,
    buttons: [[{ text: '🗑 Hatao', callback_data: `x:${task.id}` }]],
  };
}

async function addNote(owner: Owner, input: string): Promise<Screen> {
  if (!input) return { text: 'Aise likho: /note Aaj seekha ki index kab kaam nahi karta' };
  const parsed = createNoteSchema.safeParse({ title: clip(input.split('\n')[0]!.trim(), 80), markdown: input, tags: ['telegram'] });
  if (!parsed.success) return { text: 'Note save nahi hua: text check karo.' };
  await prisma.note.create({ data: { ownerId: owner.id, title: parsed.data.title, markdown: input, tags: parsed.data.tags } });
  return { text: `📝 Note save ho gaya: ${parsed.data.title}` };
}

/* ───────────── quiz ───────────── */
const recentQuestions: string[] = [];
const answeredMessages = new Set<number>();
const questionInclude = {
  options: { orderBy: { order: 'asc' } },
  topic: { select: { title: true } },
  subject: { select: { title: true } },
} satisfies Prisma.QuestionInclude;
type QuizQuestion = Prisma.QuestionGetPayload<{ include: typeof questionInclude }>;

const questionText = (q: QuizQuestion) =>
  [
    `❓ ${[q.subject?.title, q.topic?.title].filter(Boolean).join(' · ') || 'Question bank'}`,
    clip(q.stem, 2000),
    q.options.map((o, i) => `${LETTERS[i]}. ${clip(o.text, 250)}`).join('\n'),
    `Source: ${q.sourceLabel}${q.reviewStatus === 'DRAFT' ? ' (draft, abhi review nahi hua)' : ''}`,
  ].join('\n\n');

async function quizScreen(owner: Owner, now: Date, filter: string): Promise<Screen> {
  const match = { contains: filter, mode: 'insensitive' } as const;
  const base: Prisma.QuestionWhereInput = {
    ownerId: owner.id,
    archivedAt: null,
    reviewStatus: { not: 'REJECTED' },
    options: { some: { isCorrect: true } },
    ...(filter ? { OR: [{ topic: { title: match } }, { subject: { title: match } }, { topic: { subject: { title: match } } }] } : {}),
  };
  const date = toLocalDate(now, owner.timezone);
  const due = await prisma.mistake.findMany({
    where: { ...mistakesDueWhere(owner.id, date, startOfLocalDay(date, owner.timezone)), questionId: { not: null } },
    select: { questionId: true },
    take: 200,
  });
  // Mistakes due for review come first, then anything not asked recently, then anything at all.
  const pools: Prisma.QuestionWhereInput[] = [
    { ...base, id: { in: due.map((m) => m.questionId!), notIn: recentQuestions } },
    { ...base, id: { notIn: recentQuestions } },
    base,
  ];
  for (const where of pools) {
    const count = await prisma.question.count({ where });
    if (!count) continue;
    const q = await prisma.question.findFirst({ where, orderBy: { id: 'asc' }, skip: Math.floor(Math.random() * count), include: questionInclude });
    if (!q) continue;
    recentQuestions.push(q.id);
    if (recentQuestions.length > 50) recentQuestions.shift();
    return {
      text: questionText(q),
      buttons: chunk(
        q.options.slice(0, LETTERS.length).map((_, i) => ({ text: LETTERS[i]!, callback_data: `q:${q.id}:${i}` })),
        4,
      ),
    };
  }
  return { text: filter ? `"${clip(filter, 60)}" par koi question nahi mila. Sirf /quiz try karo.` : 'Question bank khaali hai.' };
}

async function answerQuiz(owner: Owner, now: Date, id: string, index: number): Promise<Screen | null> {
  const q = await prisma.question.findFirst({ where: { id, ownerId: owner.id }, include: questionInclude });
  const picked = q?.options[index];
  const correctIndex = q?.options.findIndex((o) => o.isCorrect) ?? -1;
  if (!q || !picked || correctIndex < 0) return null;
  const label = (i: number) => `${LETTERS[i]}. ${q.options[i]!.text}`;
  const tz = owner.timezone;
  const date = toLocalDate(now, tz);
  const open = await prisma.mistake.findFirst({ where: { ownerId: owner.id, questionId: q.id, resolvedAt: null }, orderBy: { createdAt: 'desc' } });
  let result: string;
  if (picked.isCorrect) {
    result = '✅ Sahi jawab!';
    // Only a review that is actually due moves the mistake forward.
    const due = open && (await prisma.mistake.count({ where: { ...mistakesDueWhere(owner.id, date, startOfLocalDay(date, tz)), id: open.id } }));
    if (open && due) {
      await reviewMistake(open, 'good', tz);
      result += ' Mistake review bhi ho gaya.';
    }
  } else {
    result = `❌ Galat. Sahi jawab: ${label(correctIndex)}\nMistakes mein save hai, phir se poochunga.`;
    if (open) await reviewMistake(open, 'again', tz);
    else
      await prisma.mistake.create({
        data: {
          ownerId: owner.id,
          source: 'EXAM',
          questionId: q.id,
          topicId: q.topicId,
          title: q.stem.slice(0, 500),
          yourAnswer: label(index),
          correctAnswer: label(correctIndex),
          explanation: q.explanation,
        },
      });
  }
  return {
    text: [questionText(q), `Aapka jawab: ${LETTERS[index]}`, result, q.explanation ? `💡 ${clip(q.explanation, 900)}` : ''].filter(Boolean).join('\n\n'),
    buttons: [[{ text: '➡️ Agla sawaal', callback_data: 'qn' }]],
  };
}

/* ───────────── habits and the evening check-in ───────────── */
async function habitButtons(owner: Owner, date: string): Promise<Button[][]> {
  const habits = await prisma.habit.findMany({
    where: { ownerId: owner.id, active: true, scheduledWeekdays: { has: weekdayOf(date) } },
    orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
    take: 30,
    select: { id: true, title: true, logs: { where: { date: toDbDate(date) }, select: { status: true } } },
  });
  return habits.map((h) => [{ text: `${h.logs[0]?.status === 'DONE' ? '✅' : '⬜'} ${clip(h.title, 50)}`, callback_data: `h:${h.id}:${date}` }]);
}

async function habitsScreen(owner: Owner, date: string): Promise<Screen> {
  const buttons = await habitButtons(owner, date);
  return buttons.length
    ? { text: `Habits · ${dayLabel(date)}\nTick karne ke liye tap karo.`, buttons }
    : { text: 'Aaj koi habit scheduled nahi hai. App ke Habits page mein jodo.' };
}

async function toggleHabit(owner: Owner, now: Date, id: string, date: string) {
  if (!isIsoDate(date) || date > toLocalDate(now, owner.timezone)) return false;
  const habit = await prisma.habit.findFirst({ where: { id, ownerId: owner.id }, include: { logs: { where: { date: toDbDate(date) } } } });
  if (!habit) return false;
  const key = { habitId: habit.id, date: toDbDate(date) };
  if (habit.logs[0]?.status === 'DONE') await prisma.habitLog.deleteMany({ where: key });
  else await prisma.habitLog.upsert({ where: { habitId_date: key }, create: { ...key, status: 'DONE' }, update: { status: 'DONE' } });
  return true;
}

async function reviewScreen(owner: Owner, date: string): Promise<Screen> {
  const tz = owner.timezone;
  const { start, end } = localRange(date, date, tz);
  const [done, open, focus, habits] = await Promise.all([
    prisma.task.count({ where: { ownerId: owner.id, status: 'DONE', completedAt: { gte: start, lt: end } } }),
    prisma.task.count({ where: { ownerId: owner.id, status: { in: [...OPEN] }, dueDate: { lte: toDbDate(date) } } }),
    studyMinutesByDay(owner.id, date, date, tz),
    habitButtons(owner, date),
  ]);
  return {
    text: `🌙 Din ka check-in · ${dayLabel(date)}\n\n✅ ${done} task done\n⏳ ${open} task baaki\n⏱ ${focus.totalMinutes} min focus\n\n${
      habits.length ? 'Habits tick karo, phir batao' : 'Batao'
    } din kaisa raha (1 = kharab, 5 = zabardast).`,
    buttons: [...habits, ['😞', '😕', '😐', '🙂', '🤩'].map((e, i) => ({ text: `${e} ${i + 1}`, callback_data: `m:${date}:${i + 1}` }))],
  };
}

const TOP3 = /^Kal ke top 3 \((\d{4}-\d{2}-\d{2})\)/;
const top3Prompt = (tomorrow: string): Screen => ({ text: `Kal ke top 3 (${tomorrow})\nIs message ka reply karo, har line mein ek kaam.`, forceReply: true });

async function saveTop3(owner: Owner, date: string, text: string): Promise<Screen> {
  const titles = [
    ...new Set(
      text
        .split('\n')
        .map((l) => l.replace(/^\s*(?:\d+[.)]|[-•*])\s*/, '').trim().slice(0, 300))
        .filter(Boolean),
    ),
  ].slice(0, 3);
  if (!titles.length || !isIsoDate(date)) return { text: 'Kuch mila nahi. Us message ka reply karke har line mein ek kaam likho.' };
  const dueDate = toDbDate(date);
  const day = toDbDate(addDays(date, -1));
  const nextSteps = titles.map((t, i) => `${i + 1}. ${t}`).join('\n');
  await prisma.$transaction(async (tx) => {
    // Replying again replaces the untouched picks instead of piling up more than three.
    await tx.task.deleteMany({ where: { ownerId: owner.id, dueDate, status: 'TODO', tags: { hasEvery: ['top-3', 'telegram'] } } });
    await tx.task.createMany({
      data: titles.map((title) => ({ ownerId: owner.id, title, priority: 'HIGH' as const, category: 'STUDY' as const, dueDate, tags: ['top-3', 'telegram'] })),
    });
    await tx.dailyReview.upsert({ where: { ownerId_date: { ownerId: owner.id, date: day } }, create: { ownerId: owner.id, date: day, nextSteps }, update: { nextSteps } });
  });
  return { text: `👍 ${dayLabel(date)} ke liye save ho gaya:\n${nextSteps}` };
}

/* ───────────── incoming messages and buttons ───────────── */
export async function handleUpdate(tg: Telegram, u: Update, allowedUserId: number | null, now = new Date()): Promise<void> {
  const from = u.callback_query?.from.id ?? u.message?.from?.id;
  const chat = (u.callback_query?.message ?? u.message)?.chat;
  if (!from || !chat || chat.type !== 'private') return;
  if (allowedUserId === null) {
    // Setup mode: no data at all, only the sender's own id.
    if (u.message?.text?.startsWith('/start')) {
      await send(tg, chat.id, { text: `Aapka Telegram ID: ${from}\n\n.env mein TELEGRAM_USER_ID=${from} likho aur app restart karo.` });
    }
    return;
  }
  if (from !== allowedUserId) return;
  const owner = await findOwner();
  if (!owner) {
    await send(tg, chat.id, { text: 'App mein abhi account nahi hai. Pehle npm run owner:create chalao.' });
    return;
  }
  try {
    if (u.callback_query) await handleButton(tg, owner, u.callback_query, now);
    else if (u.message?.text) await send(tg, chat.id, await handleText(owner, u.message, now));
  } catch (e) {
    await send(tg, chat.id, { text: '⚠️ Kuch gadbad hui. Thodi der baad try karo, ya app mein check karo.' }).catch(() => {});
    throw e;
  }
}

async function handleText(owner: Owner, m: Message, now: Date): Promise<Screen> {
  const text = m.text!.trim();
  const top3 = TOP3.exec(m.reply_to_message?.text ?? '');
  if (top3 && !text.startsWith('/')) return saveTop3(owner, top3[1]!, text);
  const [, command = '', rest = ''] = /^\/([a-z0-9_]+)(?:@\w+)?\s*([\s\S]*)$/i.exec(text) ?? [];
  const args = rest.trim();
  const date = toLocalDate(now, owner.timezone);
  switch (command.toLowerCase()) {
    case 'today':
      return todayScreen(owner, now);
    case 'plan':
      return planScreen(owner, now);
    case 'add':
      // "kal" means the day after the message was written, even if the PC was off when it arrived.
      return addTask(owner, new Date(m.date * 1000), args);
    case 'note':
      return addNote(owner, args);
    case 'quiz':
      return quizScreen(owner, now, args);
    case 'habits':
      return habitsScreen(owner, date);
    case 'review':
      return reviewScreen(owner, date);
    case 'start':
    case 'help':
      return { text: HELP };
    default:
      return { text: 'Yeh samajh nahi aaya. Task ke liye /add, note ke liye /note, aur sab commands ke liye /help.' };
  }
}

async function handleButton(tg: Telegram, owner: Owner, q: NonNullable<Update['callback_query']>, now: Date) {
  const m = q.message;
  const [action, id = '', arg = ''] = (q.data ?? '').split(':');
  // Stops the button spinner. Telegram refuses this for old taps, which is harmless.
  const toast = (text?: string) => tg('answerCallbackQuery', { callback_query_id: q.id, ...(text ? { text } : {}) }).catch(() => {});
  if (!m) return void (await toast('Yeh message purana hai'));
  const mine = { id, ownerId: owner.id };

  switch (action) {
    case 'd':
    case 'dt': {
      const { count } = await prisma.task.updateMany({ where: { ...mine, status: { in: [...OPEN] } }, data: { status: 'DONE', completedAt: now } });
      await toast(count ? 'Done! 💪' : 'Pehle se done hai ya hat gaya hai');
      if (action === 'dt') return edit(tg, m, await todayScreen(owner, now));
      const task = await prisma.task.findFirst({ where: mine });
      return edit(tg, m, task?.status === 'DONE' ? { text: `✅ ${taskTitle(task)}`, buttons: [[{ text: '↩️ Undo', callback_data: `u:${task.id}` }]] } : { text: 'Yeh task ab nahi hai.' });
    }
    case 'u': {
      const { count } = await prisma.task.updateMany({ where: { ...mine, status: 'DONE' }, data: { status: 'TODO', completedAt: null } });
      await toast(count ? 'Wapas pending mein' : 'Badla nahi');
      const task = await prisma.task.findFirst({ where: mine });
      return edit(tg, m, task ? { text: `⏳ ${taskTitle(task)}`, buttons: [[{ text: '✅ Done', callback_data: `d:${task.id}` }]] } : { text: 'Yeh task ab nahi hai.' });
    }
    case 's': {
      const plannedStart = new Date(Math.ceil(now.getTime() / 60_000) * 60_000 + 15 * 60_000);
      const { count } = await prisma.task.updateMany({ where: { ...mine, status: { in: [...OPEN] } }, data: { plannedStart } });
      await toast(count ? '15 min baad yaad dilaunga' : 'Pehle se done hai ya hat gaya hai');
      return edit(tg, m, { text: `${m.text ?? ''}\n\n${count ? `😴 Ab ${clock(plannedStart, owner.timezone)} par` : 'Yeh task ab pending nahi hai.'}` });
    }
    case 'x': {
      const { count } = await prisma.task.deleteMany({ where: { ...mine, status: 'TODO', tags: { has: 'telegram' } } });
      await toast(count ? 'Hata diya' : 'Hata nahi paya');
      return edit(tg, m, { text: count ? '🗑 Task hata diya.' : 'Yeh task pehle hi hat gaya ya shuru ho chuka hai.' });
    }
    case 'p':
      await toast();
      return void (await send(tg, m.chat.id, await planScreen(owner, now)));
    case 'pa': {
      const r = await applyPlan(owner, now, id);
      await toast(r.toast);
      return edit(tg, m, r.screen);
    }
    case 'qn':
      await toast();
      return void (await send(tg, m.chat.id, await quizScreen(owner, now, '')));
    case 'q': {
      // A fast double tap must not grade the same question twice.
      if (answeredMessages.has(m.message_id)) return void (await toast());
      answeredMessages.add(m.message_id);
      const screen = await answerQuiz(owner, now, id, Number(arg));
      await toast();
      return edit(tg, m, screen ?? { text: 'Yeh question ab question bank mein nahi hai.' });
    }
    case 'h': {
      const ok = await toggleHabit(owner, now, id, arg);
      await toast(ok ? undefined : 'Habit nahi mili');
      return edit(tg, m, m.text?.startsWith('🌙') ? await reviewScreen(owner, arg) : await habitsScreen(owner, arg));
    }
    case 'm': {
      const mood = Number(arg);
      if (!isIsoDate(id) || !(mood >= 1 && mood <= 5)) return void (await toast());
      const key = { ownerId: owner.id, date: toDbDate(id) };
      await prisma.dailyReview.upsert({ where: { ownerId_date: key }, create: { ...key, mood }, update: { mood } });
      await toast(`Mood ${mood}/5 save ho gaya`);
      return void (await send(tg, m.chat.id, top3Prompt(addDays(id, 1))));
    }
    default:
      await toast();
  }
}

/* ───────────── reminders ───────────── */
/** Called every minute. Each reminder is claimed in the database first, so a restart never repeats one. */
export async function sendDueReminders(tg: Telegram, chatId: number, now = new Date()): Promise<void> {
  const owner = await findOwner();
  if (!owner) return;
  const tz = owner.timezone;
  const date = toLocalDate(now, tz);
  const minute = localMinute(now, tz);
  const { preferences } = await getSettings(owner.id);

  const once = async (key: string, build: () => Promise<Screen> | Screen) => {
    const { count } = await prisma.telegramReminder.createMany({ data: [{ ownerId: owner.id, key, sentAt: now }], skipDuplicates: true });
    if (!count) return;
    try {
      await send(tg, chatId, await build());
    } catch (e) {
      await prisma.telegramReminder.deleteMany({ where: { ownerId: owner.id, key } }); // try again next minute
      throw e;
    }
  };

  // If the PC starts late, the morning plan still arrives, for up to five hours.
  const wake = fromClock(preferences.dayStartTime);
  if (minute >= wake && minute < wake + 300) await once(`morning:${date}`, () => todayScreen(owner, now, '☀️ Good morning'));

  if (preferences.notifyTasks) {
    const tasks = await prisma.task.findMany({
      where: { ownerId: owner.id, status: 'TODO', plannedStart: { gt: new Date(now.getTime() - 10 * 60_000), lte: now } },
      orderBy: { plannedStart: 'asc' },
      select: { id: true, title: true, autoKind: true, plannedStart: true, estimatedMinutes: true },
    });
    for (const t of tasks) {
      await once(`task:${t.id}:${t.plannedStart!.getTime()}`, () => ({
        text: `⏰ ${clock(t.plannedStart!, tz)} · ${taskTitle(t)}${t.estimatedMinutes ? ` (${t.estimatedMinutes} min)` : ''}`,
        buttons: [
          [
            { text: '✅ Done', callback_data: `d:${t.id}` },
            { text: '😴 15 min baad', callback_data: `s:${t.id}` },
          ],
        ],
      }));
    }
  }

  const interviews = await prisma.interviewRound.findMany({
    where: { job: { ownerId: owner.id, archivedAt: null }, outcome: 'PENDING', scheduledAt: { gt: now, lte: new Date(now.getTime() + 60 * 60_000) } },
    select: { id: true, scheduledAt: true },
  });
  for (const i of interviews) {
    await once(`interview:${i.id}:${i.scheduledAt!.getTime()}`, () => ({
      text: `🎤 Interview ${clock(i.scheduledAt!, tz)} par hai. Details app ke Jobs page mein. All the best!`,
    }));
  }

  if (minute >= fromClock(preferences.shutdownTime)) {
    const plan = await prisma.dayPlan.findUnique({ where: { ownerId_date: { ownerId: owner.id, date: toDbDate(date) } }, select: { shutdownAt: true } });
    if (!plan?.shutdownAt) await once(`evening:${date}`, () => reviewScreen(owner, date));
  }

  await prisma.telegramReminder.deleteMany({ where: { ownerId: owner.id, sentAt: { lt: new Date(now.getTime() - REMINDER_KEEP_DAYS * 864e5) } } });
}
