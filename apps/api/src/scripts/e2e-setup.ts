/**
 * Prepare the isolated TEST database for browser E2E runs:
 * truncate all tables, create a throwaway owner, import starter content.
 * Refuses to run against DATABASE_URL.
 */
import { PrismaClient } from '@prisma/client';

const url = process.env.TEST_DATABASE_URL;
if (!url || url === process.env.DATABASE_URL) {
  console.error('TEST_DATABASE_URL must be set and differ from DATABASE_URL');
  process.exit(1);
}
process.env.DATABASE_URL = url;

const { hashPassword } = await import('../lib/auth.js');
const { seedOwner } = await import('../services/seed.js');
const prisma = new PrismaClient({ datasources: { db: { url } } });

const email = process.env.E2E_EMAIL ?? 'e2e@levelup.local';
const password = process.env.E2E_PASSWORD ?? 'e2e-password-12345';

const tables = await prisma.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"public"."${t.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`);
const user = await prisma.user.create({ data: { email, name: 'Aman', passwordHash: await hashPassword(password) } });
const report = await seedOwner(user.id);
console.log('[e2e] test database ready', report);
await prisma.$disconnect();
process.exit(0);
