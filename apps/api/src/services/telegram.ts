/**
 * Telegram transport: long polling (no open port, no webhook) plus a one-minute reminder check.
 * Runs inside the API process and only when TELEGRAM_BOT_TOKEN is set. What the bot says and does
 * lives in telegram-bot.ts. The token and message contents are never logged.
 */
import { env } from '../env.js';
import { COMMANDS, handleUpdate, sendDueReminders, type Telegram, type Update } from './telegram-bot.js';

class TelegramError extends Error {
  constructor(
    message: string,
    readonly code: number,
    readonly retryAfter = 0,
  ) {
    super(message);
  }
}

interface Reply {
  ok: boolean;
  result?: unknown;
  description?: string;
  error_code?: number;
  parameters?: { retry_after?: number };
}

function client(token: string, stop: AbortSignal): Telegram {
  return async (method, params = {}) => {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
      signal: AbortSignal.any([stop, AbortSignal.timeout(40_000)]),
    });
    const reply = (await res.json()) as Reply;
    if (!reply.ok) throw new TelegramError(reply.description ?? 'request failed', reply.error_code ?? res.status, reply.parameters?.retry_after);
    return reply.result;
  };
}

const reason = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Start the bot if configured. Returns a function that stops it. */
export function startTelegram(): () => void {
  const token = env.TELEGRAM_BOT_TOKEN;
  if (!token || env.NODE_ENV === 'test') return () => {};
  const stop = new AbortController();
  const tg = client(token, stop.signal);
  const userId = env.TELEGRAM_USER_ID ? Number(env.TELEGRAM_USER_ID) : null;

  const pause = (ms: number) =>
    new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        stop.signal.removeEventListener('abort', done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      stop.signal.addEventListener('abort', done);
    });

  const poll = async () => {
    let offset = 0;
    let failures = 0;
    let ready = false;
    while (!stop.signal.aborted) {
      try {
        if (!ready) {
          const me = (await tg('getMe')) as { username: string };
          await tg('setMyCommands', { commands: COMMANDS });
          ready = true;
          console.log(`[levelup] Telegram bot @${me.username} is running${userId ? '' : ' (send it /start to get your TELEGRAM_USER_ID)'}`);
        }
        const updates = (await tg('getUpdates', { offset, timeout: 25, allowed_updates: ['message', 'callback_query'] })) as Update[];
        failures = 0;
        for (const u of updates) {
          // Move on first: one failing update must not be retried forever.
          offset = u.update_id + 1;
          await handleUpdate(tg, u, userId).catch((e) => console.error('[levelup] Telegram update failed:', reason(e)));
        }
      } catch (e) {
        if (stop.signal.aborted) return;
        if (e instanceof TelegramError && (e.code === 401 || e.code === 404)) {
          console.error('[levelup] Telegram rejected TELEGRAM_BOT_TOKEN. Check it in .env and restart. The bot is off.');
          stop.abort();
          return;
        }
        failures++;
        if (failures === 1) console.error('[levelup] Telegram unreachable, retrying:', reason(e));
        const retryAfter = e instanceof TelegramError ? e.retryAfter * 1000 : 0;
        await pause(Math.max(retryAfter, Math.min(60_000, 1000 * 2 ** failures)));
      }
    }
  };
  void poll();

  if (userId) {
    let busy = false;
    const tick = async () => {
      if (busy) return;
      busy = true;
      try {
        await sendDueReminders(tg, userId);
      } catch (e) {
        if (!stop.signal.aborted) console.error('[levelup] Telegram reminders failed:', reason(e));
      } finally {
        busy = false;
      }
    };
    const first = setTimeout(() => void tick(), 5000);
    const timer = setInterval(() => void tick(), 60_000);
    stop.signal.addEventListener('abort', () => {
      clearTimeout(first);
      clearInterval(timer);
    });
  }
  return () => stop.abort();
}
