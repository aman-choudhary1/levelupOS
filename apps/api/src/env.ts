import { z } from 'zod';

const bool = z
  .enum(['true', 'false', '1', '0', ''])
  .optional()
  .transform((v) => v === 'true' || v === '1');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4100),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required').startsWith('postgres'),
  APP_ORIGIN: z.string().url('APP_ORIGIN must be a URL such as http://localhost:5180'),
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET must be at least 32 characters'),
  SESSION_DAYS: z.coerce.number().int().min(1).max(90).default(14),
  COOKIE_SECURE: bool,
  SERVE_WEB: bool,
  TRUST_PROXY: bool,
  /** Personal local mode: skip the login screen for requests from this computer only. */
  AUTO_LOGIN: bool,
  DATA_DIR: z.string().optional(),
  AI_PROVIDER: z.enum(['none', 'openai', 'anthropic']).default('none'),
  AI_API_KEY: z.string().optional().default(''),
  AI_MODEL: z.string().optional().default(''),
  AI_BASE_URL: z.string().optional().default(''),
  AI_DAILY_REQUEST_LIMIT: z.coerce.number().int().min(0).max(10_000).default(30),
  AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(100).max(8000).default(1200),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120_000).default(30_000),
  /** Daily automatic JSON backups (on by default). */
  AUTO_BACKUP: z.enum(['true', 'false', '1', '0', '']).optional().transform((v) => v !== 'false' && v !== '0'),
  AUTO_BACKUP_DIR: z.string().optional(),
  AUTO_BACKUP_KEEP: z.coerce.number().int().min(1).max(365).default(30),
  /** Personal Telegram bot (off without a token). Only TELEGRAM_USER_ID is ever answered with data. */
  TELEGRAM_BOT_TOKEN: z.string().trim().optional().default(''),
  TELEGRAM_USER_ID: z.string().trim().regex(/^\d*$/, 'must be your numeric Telegram user id').optional().default(''),
  LOGIN_RATE_LIMIT: z.coerce.number().int().min(1).max(1000).default(10),
});

export type Env = z.infer<typeof envSchema>;

function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  • ${i.path.join('.')}: ${i.message}`).join('\n');
    // Never print values — only which variables are invalid.
    console.error(`\n[levelup] Invalid environment configuration:\n${issues}\nSee .env.example.\n`);
    process.exit(1);
  }
  return parsed.data;
}

export const env = loadEnv();

export const aiConfigured = (): boolean =>
  env.AI_PROVIDER !== 'none' && env.AI_API_KEY.length > 0 && env.AI_MODEL.length > 0;
