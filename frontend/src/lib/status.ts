import type { NotificationStatus, OrderDetails, OrderStatus, PaymentStatus } from '../api/types';

/** Tone drives the colour of the status marker; the label always carries the meaning. */
export type Tone = 'waiting' | 'good' | 'bad' | 'neutral';

export interface StatusLabel {
  label: string;
  tone: Tone;
}

export const ORDER_STATUS: Record<OrderStatus, StatusLabel> = {
  pending: { label: 'Awaiting payment', tone: 'waiting' },
  confirmed: { label: 'Confirmed', tone: 'good' },
  cancelled: { label: 'Cancelled', tone: 'bad' },
  refunded: { label: 'Refunded', tone: 'neutral' },
};

export const PAYMENT_STATUS: Record<PaymentStatus, StatusLabel> = {
  pending: { label: 'Not paid yet', tone: 'waiting' },
  failed: { label: 'Last attempt failed', tone: 'bad' },
  paid: { label: 'Paid', tone: 'good' },
  expired: { label: 'Expired', tone: 'bad' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
  refund_pending: { label: 'Refund in progress', tone: 'waiting' },
  refunded: { label: 'Refunded', tone: 'neutral' },
};

export const NOTIFICATION_STATUS: Record<NotificationStatus, StatusLabel> = {
  pending: { label: 'Sending', tone: 'waiting' },
  sent: { label: 'Sent', tone: 'good' },
  failed: { label: 'Not delivered', tone: 'bad' },
};

/** True while the worker is expected to change the order on its own (so the page should poll). */
export function isOrderSettling(order: OrderDetails): boolean {
  return (
    order.paymentStatus === 'pending' ||
    order.paymentStatus === 'failed' ||
    order.paymentStatus === 'refund_pending' ||
    order.notifications.some((n) => n.status === 'pending')
  );
}
