import type { WorkerDeps } from '../../deps.js';
import { errorMessage } from '../../errors.js';
import { addToOutbox } from '../../notifications/outbox.js';
import { refundConfirmationEmail } from '../../notifications/templates.js';
import { enqueueNotification } from '../enqueue.js';
import { ORDER_EVENT, recordEvent } from '../events.js';

/** Background job: send the refund to the payment provider, then mark the order refunded. Idempotent. */
export async function processRefund(deps: WorkerDeps, orderId: string): Promise<'refunded' | 'skipped'> {
  const { prisma } = deps;
  const refund = await prisma.refund.findUnique({ where: { orderId }, include: { order: { include: { items: true } } } });
  if (!refund || refund.status !== 'requested') return 'skipped';

  await prisma.refund.update({ where: { orderId }, data: { attempts: { increment: 1 } } });
  try {
    await deps.refundProvider.refund({ orderId, amountMinor: refund.amountMinor, currency: refund.order.currency });
  } catch (err) {
    await prisma.refund.update({ where: { orderId }, data: { lastError: errorMessage(err) } });
    throw err; // the queue retries with back-off
  }

  const now = deps.now();
  let notificationId: string | null = null;
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.refund.updateMany({
      where: { orderId, status: 'requested' },
      data: { status: 'succeeded', processedAt: now, lastError: null },
    });
    if (count === 0) return; // processed concurrently by another worker
    await tx.order.update({ where: { id: orderId }, data: { paymentStatus: 'refunded', status: 'refunded' } });
    await recordEvent(tx, orderId, ORDER_EVENT.refundSucceeded, 'Refund processed by the payment provider.', now);
    notificationId = await addToOutbox(tx, {
      orderId,
      type: 'refund_confirmation',
      recipient: refund.order.customerEmail,
      ...refundConfirmationEmail(refund.order),
      createdAt: now,
    });
  });

  if (notificationId) await enqueueNotification(deps, notificationId);
  return 'refunded';
}
