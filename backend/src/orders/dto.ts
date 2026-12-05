/** Shapes returned by the API. Decoupled from the DB schema so either can change independently. */
import type { Prisma } from '@prisma/client';
import { availableActions } from '../domain/order-state.js';
import { toNotificationDto } from '../notifications/dto.js';

/** Everything the order details page needs, loaded in one query. */
export const orderDetailsInclude = {
  items: { orderBy: { productName: 'asc' } },
  payments: { orderBy: { createdAt: 'asc' } },
  refund: true,
  notifications: { orderBy: { createdAt: 'asc' } },
  events: { orderBy: { createdAt: 'asc' } },
} satisfies Prisma.OrderInclude;

export type OrderWithDetails = Prisma.OrderGetPayload<{ include: typeof orderDetailsInclude }>;
type OrderRow = Prisma.OrderGetPayload<object>;
type OrderItemRow = OrderWithDetails['items'][number];
type PaymentRow = OrderWithDetails['payments'][number];
type RefundRow = NonNullable<OrderWithDetails['refund']>;
type EventRow = OrderWithDetails['events'][number];

export function toOrderSummary(order: OrderRow & { _count?: { items: number } }, now: Date) {
  return {
    id: order.id,
    customerEmail: order.customerEmail,
    customerName: order.customerName,
    status: order.status,
    paymentStatus: order.paymentStatus,
    currency: order.currency,
    totalMinor: order.totalMinor,
    itemCount: order._count?.items,
    createdAt: order.createdAt,
    expiresAt: order.expiresAt,
    availableActions: availableActions(order, now),
  };
}

export function toOrderDetails(order: OrderWithDetails, now: Date) {
  return {
    ...toOrderSummary(order, now),
    deliveryCountry: order.deliveryCountry,
    vatRatePercent: order.vatRateBps / 100,
    coupon: order.couponCode ? { code: order.couponCode, discountPercentage: Number(order.couponPercent) } : null,
    subtotalMinor: order.subtotalMinor,
    discountMinor: order.discountMinor,
    vatMinor: order.vatMinor,
    paidAt: order.paidAt,
    /** Lets the client show a countdown that is correct even if the device clock is wrong. */
    serverTime: now,
    items: order.items.map(toItemDto),
    payments: order.payments.map(toPaymentDto),
    refund: order.refund && toRefundDto(order.refund),
    notifications: order.notifications.map(toNotificationDto),
    events: order.events.map(toEventDto),
  };
}

const toItemDto = (i: OrderItemRow) => ({
  productId: i.productId,
  productName: i.productName,
  category: i.category,
  quantity: i.quantity,
  unitPriceMinor: i.unitPriceMinor,
  lineSubtotalMinor: i.lineSubtotalMinor,
  discountMinor: i.discountMinor,
  vatMinor: i.vatMinor,
  lineTotalMinor: i.lineTotalMinor,
});

const toPaymentDto = (p: PaymentRow) => ({
  id: p.id,
  outcome: p.outcome,
  amountMinor: p.amountMinor,
  failureReason: p.failureReason,
  createdAt: p.createdAt,
});

const toRefundDto = (r: RefundRow) => ({
  status: r.status,
  amountMinor: r.amountMinor,
  attempts: r.attempts,
  lastError: r.lastError,
  createdAt: r.createdAt,
  processedAt: r.processedAt,
});

const toEventDto = (e: EventRow) => ({ type: e.type, message: e.message, createdAt: e.createdAt });
