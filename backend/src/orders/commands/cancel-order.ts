import type { Order } from '@prisma/client';
import type { Deps } from '../../deps.js';
import { isPastDeadline, wasPaid } from '../../domain/order-state.js';
import { conflict, notFound, type AppError } from '../../errors.js';
import { closeUnpaidOrder } from '../close-unpaid.js';
import { ORDER_EVENT } from '../events.js';
import { getOrder } from '../queries.js';

/** The customer cancels an order they have not paid for. Paid orders are refunded instead. */
export async function cancelOrder(deps: Deps, orderId: string) {
  const now = deps.now();
  await deps.prisma.$transaction(async (tx) => {
    const cancelled = await closeUnpaidOrder(tx, {
      orderId,
      now,
      deadline: { gt: now }, // after the deadline the order expires instead
      paymentStatus: 'cancelled',
      event: { type: ORDER_EVENT.cancelled, message: 'Cancelled by the customer. Stock and coupon released.' },
    });
    if (!cancelled) {
      const order = await tx.order.findUnique({ where: { id: orderId } });
      if (!order) throw notFound('ORDER_NOT_FOUND', 'Order not found.');
      throw explainNotCancellable(order, now);
    }
  });
  return getOrder(deps, orderId);
}

function explainNotCancellable(order: Order, now: Date): AppError {
  if (wasPaid(order)) return conflict('ORDER_ALREADY_PAID', 'This order has been paid. Request a refund instead.');
  if (order.paymentStatus === 'cancelled') return conflict('ORDER_ALREADY_CANCELLED', 'This order has already been cancelled.');
  if (order.paymentStatus === 'expired' || isPastDeadline(order, now)) {
    return conflict('ORDER_EXPIRED', 'The payment window for this order has expired.');
  }
  return conflict('ORDER_NOT_CANCELLABLE', 'This order cannot be cancelled right now.');
}
