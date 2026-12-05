import type { Deps } from '../../deps.js';
import { conflict, notFound } from '../../errors.js';
import { enqueueRefund } from '../enqueue.js';
import { ORDER_EVENT, recordEvent } from '../events.js';
import { getOrder } from '../queries.js';

/** Accepts a full-refund request; the refund itself is processed asynchronously by the worker. */
export async function requestRefund(deps: Deps, orderId: string) {
  const order = await deps.prisma.order.findUnique({ where: { id: orderId } });
  if (!order) throw notFound('ORDER_NOT_FOUND', 'Order not found.');
  const now = deps.now();

  await deps.prisma.$transaction(async (tx) => {
    const { count } = await tx.order.updateMany({
      where: { id: orderId, paymentStatus: 'paid' },
      data: { paymentStatus: 'refund_pending' },
    });
    if (count === 0) {
      const current = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
      throw current.paymentStatus === 'refund_pending' || current.paymentStatus === 'refunded'
        ? conflict('REFUND_ALREADY_REQUESTED', 'A refund has already been requested for this order.')
        : conflict('ORDER_NOT_REFUNDABLE', 'Only paid orders can be refunded.');
    }
    await tx.refund.create({ data: { orderId, amountMinor: order.totalMinor, createdAt: now } });
    await recordEvent(tx, orderId, ORDER_EVENT.refundRequested, 'Full refund requested.', now);
  });

  await enqueueRefund(deps, orderId);
  return getOrder(deps, orderId);
}
