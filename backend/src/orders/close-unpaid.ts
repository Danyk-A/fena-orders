/**
 * Closing an unpaid order, shared by expiry (worker) and cancellation (customer).
 * Both release what the order reserved at creation and count it as abandoned.
 */
import type { Prisma } from '@prisma/client';
import { UNPAID_STATUSES } from '../domain/order-state.js';
import { recordEvent, type OrderEventType } from './events.js';

interface CloseUnpaidInput {
  orderId: string;
  now: Date;
  /** Extra condition on the deadline: expiry needs it passed, cancellation needs it not passed. */
  deadline: { lte: Date } | { gt: Date };
  paymentStatus: 'expired' | 'cancelled';
  event: { type: OrderEventType; message: string };
}

/**
 * Compare-and-set from an unpaid status, so it loses cleanly to a payment (or another close)
 * that committed first.
 * @returns true if this call closed the order.
 */
export async function closeUnpaidOrder(tx: Prisma.TransactionClient, input: CloseUnpaidInput): Promise<boolean> {
  const { orderId, now } = input;
  const { count } = await tx.order.updateMany({
    where: { id: orderId, paymentStatus: { in: [...UNPAID_STATUSES] }, expiresAt: input.deadline },
    data: { paymentStatus: input.paymentStatus, status: 'cancelled' },
  });
  if (count === 0) return false;

  const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
  await releaseReservations(tx, order);
  await tx.customer.update({ where: { id: order.customerId }, data: { abandonedOrdersCount: { increment: 1 } } });
  await recordEvent(tx, orderId, input.event.type, input.event.message, now);
  return true;
}

/** Gives back what the order took at creation: stock and the single-use coupon. */
async function releaseReservations(
  tx: Prisma.TransactionClient,
  order: { id: string; items: { productId: string; quantity: number }[] },
) {
  // Sorted like the reservation, so concurrent transactions lock rows in the same order.
  for (const item of [...order.items].sort((a, b) => a.productId.localeCompare(b.productId))) {
    await tx.product.update({ where: { id: item.productId }, data: { inStock: { increment: item.quantity } } });
  }
  await tx.discountCoupon.updateMany({ where: { redeemedByOrderId: order.id }, data: { redeemedByOrderId: null } });
}
