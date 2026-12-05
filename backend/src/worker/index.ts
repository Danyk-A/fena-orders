/**
 * Worker process: everything that must happen independently of incoming HTTP requests.
 * Runs as a separate deployment from the API so each can be scaled on its own; any number of
 * worker replicas can run concurrently (pg-boss hands each job to exactly one of them).
 */
import { PrismaClient } from '@prisma/client';
import type PgBoss from 'pg-boss';
import { loadConfig } from '../config.js';
import type { Logger, WorkerDeps } from '../deps.js';
import { createLogger } from '../logger.js';
import { markNotificationFailed, sendNotification } from '../notifications/delivery.js';
import { SimulatedEmailProvider, SimulatedRefundProvider } from '../notifications/providers.js';
import { expireOrder } from '../orders/jobs/expire-order.js';
import { processRefund } from '../orders/jobs/process-refund.js';
import { sweep } from '../orders/jobs/sweep.js';
import { createBoss, createQueues, JOBS, PgBossQueue, type JobName, type JobPayloads } from '../queue/queue.js';
import { onShutdown } from '../shutdown.js';

/** Which function handles which queue. */
const handlers: { [N in JobName]: (deps: WorkerDeps, data: JobPayloads[N]) => Promise<unknown> } = {
  [JOBS.expireOrder]: (deps, { orderId }) => expireOrder(deps, orderId),
  [JOBS.sendNotification]: (deps, { notificationId }) => sendNotification(deps, notificationId),
  [JOBS.notificationDeadLetter]: (deps, { notificationId }) => markNotificationFailed(deps, notificationId),
  [JOBS.processRefund]: (deps, { orderId }) => processRefund(deps, orderId),
  [JOBS.sweep]: (deps) => sweep(deps),
};

/** One job at a time per handler; polling every second keeps expiry close to its deadline. */
const WORK_OPTIONS = { batchSize: 1, pollingIntervalSeconds: 1 };

async function register<N extends JobName>(boss: PgBoss, deps: WorkerDeps, logger: Logger, name: N) {
  await boss.work<JobPayloads[N]>(name, WORK_OPTIONS, async ([job]) => {
    if (!job) return;
    try {
      const result = await handlers[name](deps, job.data);
      logger.info({ job: name, jobId: job.id, data: job.data, result }, 'job completed');
    } catch (err) {
      logger.warn({ job: name, jobId: job.id, data: job.data, err: (err as Error).message }, 'job failed, will be retried');
      throw err; // pg-boss retries with back-off, then dead-letters
    }
  });
}

async function main() {
  const config = loadConfig();
  const logger = createLogger('worker');
  const prisma = new PrismaClient();
  const boss = createBoss(config, 'worker');
  boss.on('error', (err) => logger.error({ err }, 'pg-boss error'));

  await boss.start();
  await createQueues(boss, config);

  const deps: WorkerDeps = {
    prisma,
    queue: new PgBossQueue(boss),
    config,
    logger,
    now: () => new Date(),
    emailProvider: new SimulatedEmailProvider(config.EMAIL_FAILURE_RATE, logger),
    refundProvider: new SimulatedRefundProvider(config.REFUND_FAILURE_RATE),
  };

  for (const name of Object.keys(handlers) as JobName[]) await register(boss, deps, logger, name);
  // The cron schedule lives in Postgres; pg-boss makes sure only one instance enqueues each tick.
  await boss.schedule(JOBS.sweep, config.SWEEP_CRON);

  logger.info({ emailFailureRate: config.EMAIL_FAILURE_RATE, ttlSeconds: config.ORDER_PAYMENT_TTL_SECONDS }, 'worker started');

  onShutdown(logger, async () => {
    await boss.stop({ graceful: true, wait: true }); // finish active jobs first
    await prisma.$disconnect();
  });
}

await main();
