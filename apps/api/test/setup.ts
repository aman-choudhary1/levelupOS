import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Load the root .env, then force the isolated test database. Never run against DATABASE_URL.
const envFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
if (!process.env.TEST_DATABASE_URL) throw new Error('TEST_DATABASE_URL must be set for API tests');
if (process.env.TEST_DATABASE_URL === process.env.DATABASE_URL) throw new Error('TEST_DATABASE_URL must differ from DATABASE_URL');
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.NODE_ENV = 'test';
process.env.APP_ORIGIN = 'http://localhost:5180';
process.env.COOKIE_SECURE = 'false';
process.env.SERVE_WEB = 'false';
process.env.LOGIN_RATE_LIMIT = '5';
process.env.AI_PROVIDER = 'none';
process.env.AUTO_LOGIN = 'false';
process.env.AI_API_KEY = '';
process.env.TELEGRAM_BOT_TOKEN = '';
process.env.SESSION_SECRET ??= 'test-session-secret-that-is-at-least-32-chars';
