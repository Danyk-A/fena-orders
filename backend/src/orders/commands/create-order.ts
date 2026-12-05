import { randomUUID } from 'node:crypto';
import type { DiscountCoupon, Prisma } from '@prisma/client';
import type { Deps } from '../../deps.js';
import type { PricedLine } from '../../domain/pricing.js';
import { conflict, isUniqueViolation, unprocessable } from '../../errors.js';
import { enqueueExpiry } from '../enqueue.js';
import { ORDER_EVENT, recordEvent } from '../events.js';
import { getOrder } from '../queries.js';
import { orderFingerprint, prepareOrder, type OrderInput, type PreparedOrder } from '../validation.js';

export async function createOrder(deps: Deps, input: OrderInput, idempotencyKey?: string) {
  // A retried request (e.g. the client timed out) returns the order created the first time.
  const fingerprint = orderFingerprint(input);
  const existing = await findByIdempotencyKey(deps, idempotencyKey, fingerprint);
  if (existing) return getOrder(deps, existing);

  const prepared = await prepareOrder(deps, input);
  assertExpectedTotal(prepared, input.expectedTotalMinor);
  const orderId = randomUUID();
  const createdAt = deps.now();
  const expiresAt = new Date(createdAt.getTime() + deps.config.ORDER_PAYMENT_TTL_SECONDS * 1000);

  try {
    await deps.prisma.$transaction(async (tx) => {
      await reserveStock(tx, prepared.priced.lines);
      if (prepared.coupon) await claimCoupon(tx, prepared.coupon, orderId);
      await tx.order.create({ data: orderData(orderId, prepared, { createdAt, expiresAt, idempotencyKey, fingerprint }) });
      await recordEvent(tx, orderId, ORDER_EVENT.created, 'Order created, awaiting payment.', createdAt);
    });
  } catch (err) {
    // A concurrent request with the same key won the race: return its order.
    const winner = isUniqueViolation(err) ? await findByIdempotencyKey(deps, idempotencyKey, fingerprint) : null;
    if (winner) return getOrder(deps, winner);
    throw err;
  }

  // Precise expiry via a delayed job. If enqueueing fails the order is still safe: payment is
  // rejected after expiresAt and the worker's periodic sweep expires it anyway.
  await enqueueExpiry(deps, orderId, expiresAt);
  return getOrder(deps, orderId);
}

/**
 * The key identifies one intended order. Reusing it for a different basket is a client bug:
 * silently returning the old order would hide it, so it is rejected instead.
 */
async function findByIdempotencyKey(deps: Deps, key: string | undefined, fingerprint: string): Promise<string | null> {
  if (!key) return null;
  const order = await deps.prisma.order.findUnique({ where: { idempotencyKey: key }, select: { id: true, idempotencyFingerprint: true } });
  if (!order) return null;
  if (order.idempotencyFingerprint && order.idempotencyFingerprint !== fingerprint) {
    throw unprocessable('IDEMPOTENCY_KEY_REUSED', 'Idempotency key was already used for a different order.');
  }
  return order.id;
}

/** Prices can change between the preview and placing the order: never charge a total the customer did not see. */
function assertExpectedTotal({ priced }: PreparedOrder, expectedTotalMinor: number | undefined) {
  if (expectedTotalMinor === undefined || expectedTotalMinor === priced.totalMinor) return;
  throw conflict('PRICE_CHANGED', 'Prices have changed since you reviewed this order. Check the new total and place the order again.', {
    expectedTotalMinor,
    totalMinor: priced.totalMinor,
  });
}

/**
 * Atomic reservation: the WHERE clause is re-checked by Postgres under the row lock, so two
 * concurrent orders can never both take the last unit. Sorted by id to avoid deadlocks.
 */
async function reserveStock(tx: Prisma.TransactionClient, lines: PricedLine[]) {
  for (const line of [...lines].sort((a, b) => a.productId.localeCompare(b.productId))) {
    const { count } = await tx.product.updateMany({
      where: { id: line.productId, OR: [{ allowSellingWhenOutOfStock: true }, { inStock: { gte: line.quantity } }] },
      data: { inStock: { decrement: line.quantity } },
    });
    if (count === 0) {
      throw unprocessable('INSUFFICIENT_STOCK', `${line.productName} sold out while you were ordering.`, { productId: line.productId });
    }
  }
}

/** Single-use coupon: claimed with a conditional update, the same pattern as stock. */
async function claimCoupon(tx: Prisma.TransactionClient, coupon: DiscountCoupon, orderId: string) {
  const { count } = await tx.discountCoupon.updateMany({
    where: { id: coupon.id, expired: false, redeemedByOrderId: null },
    data: { redeemedByOrderId: orderId },
  });
  if (count === 0) throw unprocessable('COUPON_ALREADY_USED', `Coupon ${coupon.code} has already been used.`);
}

/** Snapshot of customer, prices and coupon: later catalogue changes never alter an order. */
function orderData(
  id: string,
  { customer, coupon, priced }: PreparedOrder,
  meta: { createdAt: Date; expiresAt: Date; idempotencyKey?: string; fingerprint: string },
): Prisma.OrderUncheckedCreateInput {
  return {
    id,
    customerId: customer.id,
    customerEmail: customer.email,
    customerName: customer.name,
    deliveryCountry: customer.deliveryCountry,
    currency: customer.orderCurrency,
    vatRateBps: priced.vatRateBps,
    couponCode: coupon?.code ?? null,
    couponPercent: coupon?.discountPercentage ?? null,
    subtotalMinor: priced.subtotalMinor,
    discountMinor: priced.discountMinor,
    vatMinor: priced.vatMinor,
    totalMinor: priced.totalMinor,
    createdAt: meta.createdAt,
    expiresAt: meta.expiresAt,
    idempotencyKey: meta.idempotencyKey ?? null,
    idempotencyFingerprint: meta.idempotencyKey ? meta.fingerprint : null,
    items: {
      create: priced.lines.map((l) => ({
        productId: l.productId,
        productName: l.productName,
        category: l.category,
        quantity: l.quantity,
        unitPriceMinor: l.unitPriceMinor,
        lineSubtotalMinor: l.lineSubtotalMinor,
        discountMinor: l.discountMinor,
        vatMinor: l.vatMinor,
        lineTotalMinor: l.lineTotalMinor,
      })),
    },
  };
}
