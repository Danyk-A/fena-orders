import PgBoss from 'pg-boss';
import type { Config } from '../config.js';

/** Job names. Each one is a separate pg-boss queue with its own retry policy. */
export const JOBS = {
  expireOrder: 'order-expire',
  sendNotification: 'notification-send',
  notificationDeadLetter: 'notification-dead-letter',
  processRefund: 'refund-process',
  sweep: 'maintenance-sweep',
} as const;

export interface JobPayloads {
  [JOBS.expireOrder]: { orderId: string };
  [JOBS.sendNotification]: { notificationId: string };
  [JOBS.notificationDeadLetter]: { notificationId: string };
  [JOBS.processRefund]: { orderId: string };
  [JOBS.sweep]: Record<string, never>;
}

export type JobName = keyof JobPayloads;

/**
 * The only thing the domain code knows about the queue. Keeping it this small means pg-boss
 * could be swapped for SQS / BullMQ / RabbitMQ without touching business logic, and tests can
 * use an in-memory fake.
 */
export interface JobQueue {
  send<N extends JobName>(name: N, data: JobPayloads[N], options?: { startAfter?: Date }): Promise<void>;
}

export function createBoss(config: Config, role: 'api' | 'worker'): PgBoss {
  return new PgBoss({
    connectionString: config.DATABASE_URL,
    schema: 'pgboss',
    application_name: `fena-${role}`,
    // Only workers run pg-boss maintenance and the cron scheduler; API instances just enqueue.
    supervise: role === 'worker',
    schedule: role === 'worker',
    max: role === 'api' ? 5 : 10,
  });
}

/** Retry policy for internal jobs (DB work): transient failures such as a DB failover. */
const INTERNAL_JOB_RETRY = { retryLimit: 5, retryDelay: 5, retryBackoff: true } as const;

const DEADLOCK = '40P01';
const STARTUP_ATTEMPTS = 5;

/**
 * Every API and worker instance creates the queues on start. On a fresh database, instances
 * starting together deadlock in pg-boss (each creates a queue's table and index); Postgres aborts
 * one of them. Creating a queue is idempotent, so the loser simply tries again after a short,
 * random pause.
 */
export async function createQueues(boss: PgBoss, config: Config): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await createQueuesOnce(boss, config);
    } catch (err) {
      if ((err as { code?: string }).code !== DEADLOCK || attempt >= STARTUP_ATTEMPTS) throw err;
      await new Promise((resolve) => setTimeout(resolve, 50 + Math.random() * 200 * attempt));
    }
  }
}

async function createQueuesOnce(boss: PgBoss, config: Config): Promise<void> {
  // create_queue is idempotent (ON CONFLICT DO NOTHING), so every instance can run this on start.
  // The dead-letter queue must exist before the queue that points to it.
  await boss.createQueue(JOBS.notificationDeadLetter);
  await boss.createQueue(JOBS.sendNotification, {
    name: JOBS.sendNotification,
    retryLimit: config.EMAIL_RETRY_LIMIT,
    retryDelay: config.EMAIL_RETRY_DELAY_SECONDS,
    retryBackoff: true,
    deadLetter: JOBS.notificationDeadLetter,
  });
  await boss.createQueue(JOBS.expireOrder, { name: JOBS.expireOrder, ...INTERNAL_JOB_RETRY });
  await boss.createQueue(JOBS.processRefund, { name: JOBS.processRefund, ...INTERNAL_JOB_RETRY });
  // 'singleton' policy: at most one sweep is queued or running at a time across all workers.
  await boss.createQueue(JOBS.sweep, { name: JOBS.sweep, policy: 'singleton', retryLimit: 0 });
}

export class PgBossQueue implements JobQueue {
  constructor(private readonly boss: PgBoss) {}

  async send<N extends JobName>(name: N, data: JobPayloads[N], options: { startAfter?: Date } = {}): Promise<void> {
    await this.boss.send(name, data as object, options.startAfter ? { startAfter: options.startAfter } : {});
  }
}
