import { env } from './env.js';
import { createApp } from './app.js';
import { prisma } from './db.js';
import { startAutoBackup } from './services/autobackup.js';
import { startTelegram } from './services/telegram.js';

const app = createApp();
let stopTelegram = () => {};
const server = app.listen(env.PORT, () => {
  console.log(`[levelup] API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
  startAutoBackup();
  stopTelegram = startTelegram();
});

async function shutdown(signal: string) {
  console.log(`[levelup] ${signal} received, shutting down`);
  stopTelegram();
  server.close();
  await prisma.$disconnect();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
