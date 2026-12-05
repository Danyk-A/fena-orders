/**
 * The order state machine in one place. Services, background jobs and DTOs all ask these
 * questions instead of repeating status lists.
 */
import type { PaymentStatus } from '@prisma/client';

/** Payment statuses from which a payment attempt is allowed (until the deadline). */
export const PAYABLE_STATUSES = ['pending', 'failed'] as const satisfies readonly PaymentStatus[];

/** Not paid yet: such an order can still be paid, cancelled by the customer, or expire. */
export const UNPAID_STATUSES = PAYABLE_STATUSES;

/** Statuses meaning the money was taken at some point. */
export const PAID_STATUSES = ['paid', 'refund_pending', 'refunded'] as const satisfies readonly PaymentStatus[];

export type OrderAction = 'pay' | 'cancel' | 'refund';

interface OrderLike {
  paymentStatus: PaymentStatus;
  expiresAt: Date;
}

const includes = <T extends string>(list: readonly T[], value: string): value is T => (list as readonly string[]).includes(value);

export function isPastDeadline(order: OrderLike, now: Date): boolean {
  return order.expiresAt <= now;
}

export function isOpenForPayment(order: OrderLike, now: Date): boolean {
  return includes(UNPAID_STATUSES, order.paymentStatus) && !isPastDeadline(order, now);
}

/** Paying and cancelling are possible in exactly the same window. */
export const canPay = isOpenForPayment;
export const canCancel = isOpenForPayment;

export function canRefund(order: OrderLike): boolean {
  return order.paymentStatus === 'paid';
}

export function wasPaid(order: OrderLike): boolean {
  return includes(PAID_STATUSES, order.paymentStatus);
}

/**
 * Actions are computed on the server so the UI never duplicates the state machine.
 * Every action is re-validated by the server when it is performed.
 */
export function availableActions(order: OrderLike, now: Date): OrderAction[] {
  const actions: OrderAction[] = [];
  if (canPay(order, now)) actions.push('pay');
  if (canCancel(order, now)) actions.push('cancel');
  if (canRefund(order)) actions.push('refund');
  return actions;
}
