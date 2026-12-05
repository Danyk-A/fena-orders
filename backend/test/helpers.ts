import { PrismaClient } from '@prisma/client';
import { resetDatabase } from '../prisma/seed-lib.js';
import { buildApp } from '../src/api/app.js';
import { loadConfig } from '../src/config.js';
import type { WorkerDeps } from '../src/deps.js';
import type { EmailProvider, RefundProvider } from '../src/notifications/providers.js';
import type { JobName, JobPayloads, JobQueue } from '../src/queue/queue.js';

export const prisma = new PrismaClient();

/** In-memory queue: records what would have been enqueued, so tests can assert on it. */
export class FakeQueue implements JobQueue {
  sent: { name: JobName; data: unknown; startAfter?: Date }[] = [];
  failNext = false;

  async send<N extends JobName>(name: N, data: JobPayloads[N], options: { startAfter?: Date } = {}) {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('queue unavailable');
    }
    this.sent.push({ name, data, startAfter: options.startAfter });
  }

  of(name: JobName) {
    return this.sent.filter((j) => j.name === name);
  }
}

export class FakeEmailProvider implements EmailProvider {
  sent: { to: string; subject: string }[] = [];
  failuresLeft = 0;
  async send(m: { to: string; subject: string }) {
    if (this.failuresLeft > 0) {
      this.failuresLeft--;
      throw new Error('simulated outage');
    }
    this.sent.push({ to: m.to, subject: m.subject });
  }
}

export class FakeRefundProvider implements RefundProvider {
  calls = 0;
  async refund() {
    this.calls++;
  }
}

const silent = { info() {}, warn() {}, error() {} };

/** Fresh database + fresh fakes + a controllable clock for every test. */
export async function setupTest() {
  await resetDatabase(prisma);

  const clock = { now: new Date('2026-12-06T12:00:00Z') };
  const deps: WorkerDeps = {
    prisma,
    queue: new FakeQueue(),
    config: loadConfig({ DATABASE_URL: 'unused', ORDER_PAYMENT_TTL_SECONDS: '600' }),
    logger: silent,
    now: () => clock.now,
    emailProvider: new FakeEmailProvider(),
    refundProvider: new FakeRefundProvider(),
  };
  const app = buildApp(deps);

  return {
    deps,
    app,
    queue: deps.queue as FakeQueue,
    email: deps.emailProvider as FakeEmailProvider,
    refunds: deps.refundProvider as FakeRefundProvider,
    clock,
    advance(ms: number) {
      clock.now = new Date(clock.now.getTime() + ms);
    },
  };
}

export type TestContext = Awaited<ReturnType<typeof setupTest>>;

export async function createOrder(
  ctx: TestContext,
  body: { email?: string; items?: { productId: string; quantity: number }[]; couponCode?: string; expectedTotalMinor?: number },
  headers: Record<string, string> = {},
) {
  return ctx.app.inject({
    method: 'POST',
    url: '/api/orders',
    headers,
    payload: { email: 'alice@example.com', items: [{ productId: 'prd_oak_table', quantity: 1 }], ...body },
  });
}

export async function pay(ctx: TestContext, orderId: string, outcome: 'success' | 'failure', headers: Record<string, string> = {}) {
  return ctx.app.inject({ method: 'POST', url: `/api/orders/${orderId}/payments`, headers, payload: { outcome } });
}

export async function cancel(ctx: TestContext, orderId: string) {
  return ctx.app.inject({ method: 'POST', url: `/api/orders/${orderId}/cancel` });
}

export const stockOf = async (id: string) => (await prisma.product.findUniqueOrThrow({ where: { id } })).inStock;
