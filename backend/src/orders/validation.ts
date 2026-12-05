/**
 * Turns an order request into a validated, priced order, or a business error.
 * Shared by the price preview ("quote") and order creation, so both always agree.
 * Nothing is written here; reservations happen in the create-order transaction.
 */
import { createHash } from 'node:crypto';
import type { Currency, DiscountCoupon, Product } from '@prisma/client';
import { CUSTOMER_NOT_FOUND_MESSAGE, findCustomerByEmail, normalizeEmail, type CustomerWithCoupons } from '../catalog/customers.js';
import { hasStockFor, priceIn, visibleStock } from '../catalog/products.js';
import type { Deps } from '../deps.js';
import { couponAppliesTo, priceOrder, type PricedOrder, type PricingCoupon, type PricingLineInput } from '../domain/pricing.js';
import { unprocessable } from '../errors.js';

export interface OrderInput {
  email: string;
  items: { productId: string; quantity: number }[];
  couponCode?: string | null;
  expectedTotalMinor?: number;
}

export interface PreparedOrder {
  customer: CustomerWithCoupons;
  coupon: DiscountCoupon | null;
  priced: PricedOrder;
}

export async function prepareOrder(deps: Deps, input: OrderInput): Promise<PreparedOrder> {
  const customer = await findCustomerByEmail(deps, input.email);
  // 422 rather than 404: the request is well-formed, but the e-mail in it is not a customer.
  if (!customer) throw unprocessable('CUSTOMER_NOT_FOUND', CUSTOMER_NOT_FOUND_MESSAGE);

  const items = mergeItems(input.items);
  const products = await loadProducts(deps, items.map((i) => i.productId));
  const lines = items.map((item) => toPricingLine(item, products.get(item.productId), customer.orderCurrency));
  const coupon = resolveCoupon(customer, input.couponCode, lines);

  const priced = priceOrder({
    currency: customer.orderCurrency,
    deliveryCountry: customer.deliveryCountry,
    lines,
    coupon: coupon && toPricingCoupon(coupon),
  });

  return { customer, coupon, priced };
}

/**
 * Stable hash of what is being ordered (who, which products, which coupon). Two requests that
 * mean the same order have the same fingerprint, whatever the item order or e-mail casing.
 */
export function orderFingerprint(input: OrderInput): string {
  const canonical = {
    email: normalizeEmail(input.email),
    items: mergeItems(input.items).sort((a, b) => a.productId.localeCompare(b.productId)),
    coupon: input.couponCode?.trim().toUpperCase() || null,
  };
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

/** Same product added twice -> one line with the summed quantity. */
export function mergeItems(items: OrderInput['items']) {
  const merged = new Map<string, number>();
  for (const i of items) merged.set(i.productId, (merged.get(i.productId) ?? 0) + i.quantity);
  return [...merged].map(([productId, quantity]) => ({ productId, quantity }));
}

async function loadProducts(deps: Deps, ids: string[]) {
  const rows = await deps.prisma.product.findMany({ where: { id: { in: ids } } });
  return new Map(rows.map((p) => [p.id, p]));
}

function toPricingLine(item: { productId: string; quantity: number }, product: Product | undefined, currency: Currency): PricingLineInput {
  const { productId, quantity } = item;
  if (!product) throw unprocessable('PRODUCT_NOT_FOUND', `Product ${productId} does not exist.`, { productId });

  const unitPriceMinor = priceIn(product, currency);
  if (unitPriceMinor == null) {
    throw unprocessable('PRODUCT_NOT_AVAILABLE_IN_CURRENCY', `${product.name} is not sold in ${currency}.`, { productId });
  }
  if (!hasStockFor(product, quantity)) {
    const available = visibleStock(product);
    throw unprocessable('INSUFFICIENT_STOCK', `Only ${available} × ${product.name} left in stock.`, { productId, available });
  }
  return { productId, productName: product.name, category: product.category, unitPriceMinor, quantity };
}

export function toPricingCoupon(coupon: DiscountCoupon): PricingCoupon {
  return { code: coupon.code, discountPercentage: Number(coupon.discountPercentage), category: coupon.category };
}

function resolveCoupon(customer: CustomerWithCoupons, rawCode: string | null | undefined, lines: PricingLineInput[]) {
  const code = rawCode?.trim();
  if (!code) return null;

  const coupon = customer.discountCoupons.find((c) => c.code.toLowerCase() === code.toLowerCase());
  if (!coupon) throw unprocessable('COUPON_NOT_FOUND', `Coupon ${code} does not belong to this customer.`);
  if (coupon.expired) throw unprocessable('COUPON_EXPIRED', `Coupon ${coupon.code} has expired.`);
  if (coupon.redeemedByOrderId) throw unprocessable('COUPON_ALREADY_USED', `Coupon ${coupon.code} has already been used.`);

  const pricingCoupon = toPricingCoupon(coupon);
  if (!lines.some((l) => couponAppliesTo(pricingCoupon, l.category))) {
    throw unprocessable('COUPON_NOT_APPLICABLE', `Coupon ${coupon.code} only applies to ${coupon.category} products.`);
  }
  return coupon;
}
