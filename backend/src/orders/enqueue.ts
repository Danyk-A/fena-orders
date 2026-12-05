/**
 * Enqueue helpers. The DB row is the source of truth; the queue is only the delivery mechanism.
 * `lastEnqueuedAt` is set only after a successful enqueue, so the sweep can find rows whose job
 * was never queued (e.g. the process crashed right after commit) and enqueue them again.
 * An enqueue failure is therefore logged, never thrown: the business change is already committed.
 */
import type { Deps } from '../deps.js';
import { JOBS } from '../queue/queue.js';

async function enqueueSafely(deps: Deps, send: () => Promise<void>, context: object): Promise<boolean> {
  try {
    await send();
    return true;
  } catch (err) {
    deps.logger.warn({ err, ...context }, 'enqueue failed; the periodic sweep will retry');
    return false;
  }
}

export async function enqueueExpiry(deps: Deps, orderId: string, expiresAt: Date) {
  await enqueueSafely(deps, () => deps.queue.send(JOBS.expireOrder, { orderId }, { startAfter: expiresAt }), { orderId });
}

export async function enqueueNotification(deps: Deps, notificationId: string) {
  const ok = await enqueueSafely(deps, () => deps.queue.send(JOBS.sendNotification, { notificationId }), { notificationId });
  if (ok) await deps.prisma.notification.update({ where: { id: notificationId }, data: { lastEnqueuedAt: deps.now() } });
}

export async function enqueueRefund(deps: Deps, orderId: string) {
  const ok = await enqueueSafely(deps, () => deps.queue.send(JOBS.processRefund, { orderId }), { orderId });
  if (ok) await deps.prisma.refund.update({ where: { orderId }, data: { lastEnqueuedAt: deps.now() } });
}
