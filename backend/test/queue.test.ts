/**
 * Several API and worker instances start at the same time on a fresh database and all create the
 * pg-boss queues. Found on CI: Postgres aborted one of them with "deadlock detected", and the API
 * process crashed on start-up.
 */
import PgBoss from 'pg-boss';
import { afterAll, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { createQueues, JOBS } from '../src/queue/queue.js';
import { prisma } from './helpers.js';

const SCHEMA = 'pgboss_startup_race';
const config = loadConfig({ DATABASE_URL: process.env.DATABASE_URL! });
const instances: PgBoss[] = [];

afterAll(async () => {
  await Promise.all(instances.map((b) => b.stop({ graceful: false, wait: true })));
  await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
});

it('lets many instances create the queues at once on a fresh database', async () => {
  for (let round = 0; round < 5; round++) {
    await Promise.all(instances.splice(0).map((b) => b.stop({ graceful: false, wait: true })));
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);

    const bosses = Array.from({ length: 4 }, () => new PgBoss({ connectionString: config.DATABASE_URL, schema: SCHEMA, supervise: false, schedule: false, max: 2 }));
    instances.push(...bosses);
    for (const b of bosses) b.on('error', () => {});
    const [first, ...others] = bosses as [PgBoss, ...PgBoss[]];
    await first.start(); // schema install is already serialised by pg-boss itself
    await Promise.all(others.map((b) => b.start()));

    await Promise.all(bosses.map((b) => createQueues(b, config)));
  }
  const queues = await instances[0]!.getQueues();
  expect(queues.map((q) => q.name).sort()).toEqual(Object.values(JOBS).sort());
}, 60_000);
