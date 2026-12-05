import { PrismaClient } from '@prisma/client';
import { loadConfig } from '../config.js';
import { createLogger } from '../logger.js';
import { createBoss, createQueues, PgBossQueue } from '../queue/queue.js';
import { onShutdown } from '../shutdown.js';
import { buildApp } from './app.js';

async function main() {
  const config = loadConfig();
  const logger = createLogger('api');
  const prisma = new PrismaClient();
  const boss = createBoss(config, 'api');
  boss.on('error', (err) => logger.error({ err }, 'pg-boss error'));

  await boss.start();
  await createQueues(boss, config);

  const app = buildApp({ prisma, queue: new PgBossQueue(boss), config, logger, now: () => new Date() }, { logger });
  await app.listen({ port: config.PORT, host: '0.0.0.0' });

  onShutdown(logger, async () => {
    await app.close(); // stop accepting requests, finish in-flight ones
    await boss.stop({ graceful: true, wait: true });
    await prisma.$disconnect();
  });
}

await main();
