/**
 * Periodic reconciliation, run every minute by one worker (cron + singleton queue).
 * Safety net for anything a lost or never-enqueued job would otherwise leave behind.
 */
import type { Deps } from '../../deps.js';
import { EXPIRABLE_STATUSES } from '../../domain/order-state.js';
import { enqueueNotification, enqueueRefund } from '../enqueue.js';
import { expireOrder } from './expire-order.js';

/**
 * A job still unfinished this long after it was enqueued is considered lost. E-mail retries with
 * back-off finish in about 2 minutes, so 10 minutes leaves a wide margin.
 */
export const STALE_JOB_AFTER_MS = 10 * 60 * 1000;
/** Upper bound per sweep, so one run never holds the worker for long. */
export const SWEEP_BATCH_SIZE = 100;

export async function sweep(deps: Deps) {
  const now = deps.now();
  const staleBefore = new Date(now.getTime() - STALE_JOB_AFTER_MS);
  const neverOrLongAgo = { OR: [{ lastEnqueuedAt: null }, { lastEnqueuedAt: { lt: staleBefore } }] };

  const overdue = await deps.prisma.order.findMany({
    where: { paymentStatus: { in: [...EXPIRABLE_STATUSES] }, expiresAt: { lte: now } },
    select: { id: true },
    take: SWEEP_BATCH_SIZE,
  });
  let expired = 0;
  for (const o of overdue) if (await expireOrder(deps, o.id)) expired++;

  const lostNotifications = await deps.prisma.notification.findMany({
    where: { status: 'pending', ...neverOrLongAgo },
    select: { id: true },
    take: SWEEP_BATCH_SIZE,
  });
  for (const n of lostNotifications) await enqueueNotification(deps, n.id);

  const lostRefunds = await deps.prisma.refund.findMany({
    where: { status: 'requested', ...neverOrLongAgo },
    select: { orderId: true },
    take: SWEEP_BATCH_SIZE,
  });
  for (const r of lostRefunds) await enqueueRefund(deps, r.orderId);

  return { expired, notificationsRequeued: lostNotifications.length, refundsRequeued: lostRefunds.length };
}
