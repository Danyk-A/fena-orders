/**
 * Background job: expire an unpaid order once its payment window has passed.
 *
 * Like every job handler it is idempotent: jobs are delivered at-least-once (retries, worker
 * crashes, the sweep), so running it twice must be harmless.
 */
import type { Prisma } from '@prisma/client';
import type { Deps } from '../../deps.js';
import { EXPIRABLE_STATUSES } from '../../domain/order-state.js';
import { ORDER_EVENT, recordEvent } from '../events.js';

/** @returns true if this call expired the order; false if it was paid, already expired or not due. */
export async function expireOrder(deps: Deps, orderId: string): Promise<boolean> {
  const now = deps.now();
  return deps.prisma.$transaction(async (tx) => {
    // Compare-and-set: loses cleanly to a payment that committed first (see pay-order.ts).
    const { count } = await tx.order.updateMany({
      where: { id: orderId, paymentStatus: { in: [...EXPIRABLE_STATUSES] }, expiresAt: { lte: now } },
      data: { paymentStatus: 'expired', status: 'cancelled' },
    });
    if (count === 0) return false;

    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
    await releaseReservations(tx, order);
    await tx.customer.update({ where: { id: order.customerId }, data: { abandonedOrdersCount: { increment: 1 } } });
    const minutes = Math.round(deps.config.ORDER_PAYMENT_TTL_SECONDS / 60);
    await recordEvent(tx, orderId, ORDER_EVENT.paymentExpired, `Not paid within ${minutes} min. Order cancelled, stock and coupon released.`, now);
    return true;
  });
}

/** Gives back what the order took at creation: stock and the single-use coupon. */
async function releaseReservations(
  tx: Prisma.TransactionClient,
  order: { id: string; items: { productId: string; quantity: number }[] },
) {
  for (const item of [...order.items].sort((a, b) => a.productId.localeCompare(b.productId))) {
    await tx.product.update({ where: { id: item.productId }, data: { inStock: { increment: item.quantity } } });
  }
  await tx.discountCoupon.updateMany({ where: { redeemedByOrderId: order.id }, data: { redeemedByOrderId: null } });
}
