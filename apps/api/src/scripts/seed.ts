/** Idempotent seed: safe to run any number of times; never resets progress. */
import { prisma } from '../db.js';
import { seedOwner } from '../services/seed.js';

async function main() {
  const users = await prisma.user.findMany({ select: { id: true } });
  if (!users.length) {
    console.log('No owner yet. Create one first: npm run owner:create -- --email you@example.com');
    return;
  }
  for (const u of users) {
    const report = await seedOwner(u.id);
    console.log('Seed complete (new rows created):', report);
  }
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
