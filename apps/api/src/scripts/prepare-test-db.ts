/** Apply migrations to the isolated test database (TEST_DATABASE_URL). Never touches DATABASE_URL. */
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  console.error('TEST_DATABASE_URL is not set (see .env.example).');
  process.exit(1);
}
if (url === process.env.DATABASE_URL) {
  console.error('TEST_DATABASE_URL must differ from DATABASE_URL — refusing to touch the main database.');
  process.exit(1);
}
const apiDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
execSync('npx prisma migrate deploy', { cwd: apiDir, stdio: 'inherit', env: { ...process.env, DATABASE_URL: url } });
console.log('Test database is up to date.');
