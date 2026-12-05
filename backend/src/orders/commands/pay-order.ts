import type { Order, Prisma } from '@prisma/client';
import type { Deps } from '../../deps.js';
import { isPastDeadline, PAYABLE_STATUSES, wasPaid } from '../../domain/order-state.js';
import { conflict, isUniqueViolation, notFound, unprocessable, type AppError } from '../../errors.js';
import { addToOutbox } from '../../notifications/outbox.js';
import { orderConfirmationEmail } from '../../notifications/templates.js';
import { enqueueNotification } from '../enqueue.js';
import { ORDER_EVENT, recordEvent } from '../events.js';
import { getOrder } from '../queries.js';

export type PaymentOutcome = 'success' | 'failure';

/** Simulated card decline message (a real PSP would return a decline code). */
export const SIMULATED_DECLINE_REASON = 'Card declined (simulated)';

export async function payOrder(deps: Deps, orderId: string, outcome: PaymentOutcome, idempotencyKey?: string) {
  if (idempotencyKey && (await isReplay(deps, orderId, outcome, idempotencyKey))) return getOrder(deps, orderId);

  const order = await deps.prisma.order.findUnique({ where: { id: orderId }, include: { items: true } });
  if (!order) throw notFound('ORDER_NOT_FOUND', 'Order not found.');

  const now = deps.now();
  let notificationId: string | null = null;
  try {
    await deps.prisma.$transaction(async (tx) => {
      await markPaymentResult(tx, orderId, outcome, now);
      await tx.paymentAttempt.create({
        data: {
          orderId,
          outcome: toAttemptOutcome(outcome),
          amountMinor: order.totalMinor,
          failureReason: outcome === 'success' ? null : SIMULATED_DECLINE_REASON,
          idempotencyKey: idempotencyKey ?? null,
          createdAt: now,
        },
      });

      if (outcome === 'failure') {
        await recordEvent(tx, orderId, ORDER_EVENT.paymentFailed, `Payment attempt failed: ${SIMULATED_DECLINE_REASON}. The customer can retry.`, now);
        return;
      }

      await tx.customer.update({ where: { id: order.customerId }, data: { completedOrdersCount: { increment: 1 } } });
      // The confirmation e-mail is recorded in the payment transaction (outbox) and sent later by
      // the worker, so e-mail delivery can never delay or undo the payment.
      notificationId = await addToOutbox(tx, {
        orderId,
        type: 'order_confirmation',
        recipient: order.customerEmail,
        ...orderConfirmationEmail(order),
        createdAt: now,
      });
      await recordEvent(tx, orderId, ORDER_EVENT.paymentSucceeded, 'Payment succeeded. Order confirmed.', now);
    });
  } catch (err) {
    // Same idempotency key sent concurrently: the other request recorded the attempt.
    if (idempotencyKey && isUniqueViolation(err)) return getOrder(deps, orderId);
    throw err;
  }

  if (notificationId) await enqueueNotification(deps, notificationId);
  return getOrder(deps, orderId);
}

/** A replay must be the same request: same order and same outcome. Anything else is a client bug. */
async function isReplay(deps: Deps, orderId: string, outcome: PaymentOutcome, idempotencyKey: string): Promise<boolean> {
  const previous = await deps.prisma.paymentAttempt.findUnique({ where: { idempotencyKey } });
  if (!previous) return false;
  const sameRequest = previous.orderId === orderId && previous.outcome === toAttemptOutcome(outcome);
  if (!sameRequest) throw unprocessable('IDEMPOTENCY_KEY_REUSED', 'Idempotency key was already used for a different payment.');
  return true;
}

const toAttemptOutcome = (outcome: PaymentOutcome) => (outcome === 'success' ? 'succeeded' : 'failed');

/**
 * Compare-and-set on the payment status. This single statement is what makes payment and expiry
 * (and two concurrent payments) mutually exclusive: whichever commits first wins, the other
 * updates 0 rows and gets an explanation based on the state it lost to.
 */
async function markPaymentResult(tx: Prisma.TransactionClient, orderId: string, outcome: PaymentOutcome, now: Date) {
  const { count } = await tx.order.updateMany({
    where: { id: orderId, paymentStatus: { in: [...PAYABLE_STATUSES] }, expiresAt: { gt: now } },
    data: outcome === 'success' ? { paymentStatus: 'paid', status: 'confirmed', paidAt: now } : { paymentStatus: 'failed' },
  });
  if (count === 0) throw explainNotPayable(await tx.order.findUniqueOrThrow({ where: { id: orderId } }), now);
}

function explainNotPayable(order: Order, now: Date): AppError {
  if (wasPaid(order)) return conflict('ORDER_ALREADY_PAID', 'This order has already been paid.');
  if (order.paymentStatus === 'cancelled') return conflict('ORDER_CANCELLED', 'This order has been cancelled.');
  if (order.paymentStatus === 'expired' || isPastDeadline(order, now)) {
    return conflict('ORDER_EXPIRED', 'The payment window for this order has expired.');
  }
  return conflict('ORDER_NOT_PAYABLE', 'This order cannot be paid right now.');
}
