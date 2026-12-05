import type { ReactNode } from 'react';
import type { NotificationStatus, OrderStatus, PaymentStatus } from '../../api/types';
import { NOTIFICATION_STATUS, ORDER_STATUS, PAYMENT_STATUS, type Tone } from '../../lib/status';

/** Status as text with a coloured marker; colour is never the only carrier of meaning. */
export function StatusText({ tone, children, testId }: { tone: Tone; children: ReactNode; testId?: string }) {
  return (
    <span className="status" data-tone={tone} data-testid={testId}>
      {children}
    </span>
  );
}

export function OrderStatusText({ status }: { status: OrderStatus }) {
  const { label, tone } = ORDER_STATUS[status];
  return <StatusText tone={tone} testId="order-status">{label}</StatusText>;
}

export function PaymentStatusText({ status }: { status: PaymentStatus }) {
  const { label, tone } = PAYMENT_STATUS[status];
  return <StatusText tone={tone} testId="payment-status">{label}</StatusText>;
}

export function NotificationStatusText({ status, suffix }: { status: NotificationStatus; suffix?: string }) {
  const { label, tone } = NOTIFICATION_STATUS[status];
  return (
    <StatusText tone={tone}>
      {label}
      {suffix && ` ${suffix}`}
    </StatusText>
  );
}
