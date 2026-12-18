/**
 * Create the single LevelUp OS owner account (no public registration exists).
 *
 *   npm run owner:create -- --email you@example.com [--name Aman]
 *   npm run owner:create -- --email you@example.com --reset-password
 *
 * The password is read from the OWNER_PASSWORD env var or prompted (hidden).
 */
import readline from 'node:readline';
import { passwordPolicy } from '@levelup/shared';
import { prisma } from '../db.js';
import { hashPassword } from '../lib/auth.js';
import { seedOwner } from '../services/seed.js';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function promptHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const out = rl as unknown as { _writeToOutput: (s: string) => void; output: NodeJS.WriteStream };
    let muted = false;
    out._writeToOutput = (s: string) => {
      if (!muted) process.stdout.write(s);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
    muted = true;
  });
}

async function main() {
  const email = arg('email')?.trim().toLowerCase();
  const name = arg('name') ?? 'Aman';
  const reset = process.argv.includes('--reset-password');
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    console.error('Usage: npm run owner:create -- --email you@example.com [--name Aman] [--reset-password]');
    process.exit(1);
  }
  const existingCount = await prisma.user.count();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (!reset && existingCount > 0) {
    console.error('An owner already exists. LevelUp OS is single-user. Use --reset-password to change the password.');
    process.exit(1);
  }
  if (reset && !existing) {
    console.error('No owner with that email exists.');
    process.exit(1);
  }
  let password = process.env.OWNER_PASSWORD ?? '';
  if (!password) {
    password = await promptHidden('Password (min 12 chars, letters + numbers): ');
    const confirm = await promptHidden('Confirm password: ');
    if (password !== confirm) {
      console.error('Passwords do not match.');
      process.exit(1);
    }
  }
  const check = passwordPolicy.safeParse(password);
  if (!check.success) {
    console.error(`Password rejected: ${check.error.issues.map((i) => i.message).join(', ')}`);
    process.exit(1);
  }
  const passwordHash = await hashPassword(password);
  if (reset && existing) {
    await prisma.$transaction([
      prisma.user.update({ where: { id: existing.id }, data: { passwordHash } }),
      prisma.session.updateMany({ where: { userId: existing.id, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    console.log('Password updated and all sessions signed out.');
    return;
  }
  const user = await prisma.user.create({ data: { email, name, passwordHash } });
  console.log(`Owner created (${name}). Importing starter content…`);
  const report = await seedOwner(user.id);
  console.log('Starter content imported:', report);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
