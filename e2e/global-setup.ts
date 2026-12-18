import { execSync } from 'node:child_process';
import fs from 'node:fs';

export default function globalSetup() {
  if (fs.existsSync('.env')) process.loadEnvFile('.env');
  if (!process.env.TEST_DATABASE_URL) throw new Error('TEST_DATABASE_URL is required for E2E tests');
  execSync('npm run db:test:prepare', { stdio: 'inherit' });
  execSync('npx tsx --env-file-if-exists=../../.env src/scripts/e2e-setup.ts', { cwd: 'apps/api', stdio: 'inherit' });
}
