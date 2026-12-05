import type { Prisma } from '@prisma/client';

/** Audit-trail event types shown on the order timeline. */
export const ORDER_EVENT = {
  created: 'order.created',
  cancelled: 'order.cancelled',
  paymentFailed: 'payment.failed',
  paymentSucceeded: 'payment.succeeded',
  paymentExpired: 'payment.expired',
  refundRequested: 'refund.requested',
  refundSucceeded: 'refund.succeeded',
  emailSent: 'email.sent',
  emailFailed: 'email.failed',
} as const;

export type OrderEventType = (typeof ORDER_EVENT)[keyof typeof ORDER_EVENT];

type Db = Pick<Prisma.TransactionClient, 'orderEvent'>;

/** Appends an event to the order's history. Call it inside the transaction of the change it describes. */
export function recordEvent(db: Db, orderId: string, type: OrderEventType, message: string, createdAt: Date) {
  return db.orderEvent.create({ data: { orderId, type, message, createdAt } });
}
