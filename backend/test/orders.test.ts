/**
 * Integration tests: real Postgres, real SQL, HTTP via fastify.inject. Only the queue and the
 * external providers are faked. Focus is on the rules most likely to break in production:
 * validation of business rules, money, concurrency and idempotency.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { expireOrder } from '../src/orders/jobs/expire-order.js';
import { JOBS } from '../src/queue/queue.js';
import { createOrder, pay, prisma, setupTest, stockOf, type TestContext } from './helpers.js';

let ctx: TestContext;
beforeEach(async () => {
  ctx = await setupTest();
});

describe('order creation', () => {
  it('creates an order priced in the customer currency with VAT of the delivery country', async () => {
    const res = await createOrder(ctx, {
      email: 'liam@example.ie',
      items: [
        { productId: 'prd_headphones', quantity: 2 },
        { productId: 'prd_desk_lamp', quantity: 1 },
      ],
    });
    expect(res.statusCode).toBe(201);
    const order = res.json();
    // 2 x 149.99 + 28.99 = 328.97 EUR; IE VAT 23%: 69.00 + 6.67
    expect(order).toMatchObject({
      currency: 'EUR',
      deliveryCountry: 'IE',
      vatRatePercent: 23,
      subtotalMinor: 32_897,
      discountMinor: 0,
      vatMinor: 6_900 + 667,
      totalMinor: 32_897 + 7_567,
      status: 'pending',
      paymentStatus: 'pending',
      availableActions: ['pay', 'cancel'],
    });
    expect(new Date(order.expiresAt).getTime() - ctx.clock.now.getTime()).toBe(10 * 60 * 1000);
  });

  it('rejects an unknown e-mail', async () => {
    const res = await createOrder(ctx, { email: 'nobody@example.com' });
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe('CUSTOMER_NOT_FOUND');
    expect(await prisma.order.count()).toBe(0);
  });

  it('matches the customer e-mail case-insensitively', async () => {
    const res = await createOrder(ctx, { email: '  ALICE@Example.COM ' });
    expect(res.statusCode).toBe(201);
  });

  it('rejects products without a price in the customer currency', async () => {
    const res = await createOrder(ctx, { email: 'liam@example.ie', items: [{ productId: 'prd_smart_speaker', quantity: 1 }] });
    expect(res.json().error.code).toBe('PRODUCT_NOT_AVAILABLE_IN_CURRENCY');
  });

  it('rejects quantities above stock unless selling out of stock is allowed', async () => {
    const soldOut = await createOrder(ctx, { items: [{ productId: 'prd_monitor', quantity: 1 }] });
    expect(soldOut.json().error.code).toBe('INSUFFICIENT_STOCK');

    const backorder = await createOrder(ctx, { items: [{ productId: 'prd_office_chair', quantity: 3 }] });
    expect(backorder.statusCode).toBe(201);
    expect(await stockOf('prd_office_chair')).toBe(-3);
  });

  it('reserves stock at creation', async () => {
    await createOrder(ctx, { items: [{ productId: 'prd_oak_table', quantity: 2 }] });
    expect(await stockOf('prd_oak_table')).toBe(3);
  });

  it('merges duplicate lines of the same product', async () => {
    const res = await createOrder(ctx, {
      items: [
        { productId: 'prd_usb_hub', quantity: 1 },
        { productId: 'prd_usb_hub', quantity: 2 },
      ],
    });
    expect(res.json().items).toEqual([expect.objectContaining({ productId: 'prd_usb_hub', quantity: 3 })]);
  });

  it('validates the request body', async () => {
    const res = await createOrder(ctx, { items: [] });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('enqueues a delayed expiry job for the order', async () => {
    const order = (await createOrder(ctx, {})).json();
    expect(ctx.queue.of(JOBS.expireOrder)).toEqual([
      { name: JOBS.expireOrder, data: { orderId: order.id }, startAfter: new Date(order.expiresAt) },
    ]);
  });

  it('still creates the order if the queue is down (the sweep expires it later)', async () => {
    ctx.queue.failNext = true;
    const res = await createOrder(ctx, {});
    expect(res.statusCode).toBe(201);
  });
});

describe('coupons', () => {
  it('applies a category coupon only to matching products', async () => {
    const order = (
      await createOrder(ctx, {
        items: [
          { productId: 'prd_oak_table', quantity: 1 },
          { productId: 'prd_usb_hub', quantity: 1 },
        ],
        couponCode: 'FURNITURE20',
      })
    ).json();
    expect(order.discountMinor).toBe(9_980); // 20% of 499.00 only
    expect(order.coupon).toEqual({ code: 'FURNITURE20', discountPercentage: 20 });
  });

  it.each([
    ['SUMMER15', 'alice@example.com', 'COUPON_EXPIRED'],
    ['TECH15', 'alice@example.com', 'COUPON_NOT_FOUND'], // belongs to Liam
    ['FURNITURE20', 'alice@example.com', 'COUPON_NOT_APPLICABLE', 'prd_usb_hub'],
  ])('rejects %s for %s with %s', async (couponCode, email, code, productId = 'prd_oak_table') => {
    const res = await createOrder(ctx, { email, couponCode, items: [{ productId, quantity: 1 }] });
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe(code);
  });

  it('is single-use, and released again when the order expires unpaid', async () => {
    const first = (await createOrder(ctx, { couponCode: 'WELCOME10' })).json();
    expect((await createOrder(ctx, { couponCode: 'WELCOME10' })).json().error.code).toBe('COUPON_ALREADY_USED');

    ctx.advance(11 * 60 * 1000);
    await expireOrder(ctx.deps, first.id);

    expect((await createOrder(ctx, { couponCode: 'WELCOME10' })).statusCode).toBe(201);
  });
});

describe('concurrency', () => {
  it('never sells the last units twice', async () => {
    // 2 bookshelves left; 5 customers try to buy 2 each at the same time.
    const results = await Promise.all(
      Array.from({ length: 5 }, () => createOrder(ctx, { items: [{ productId: 'prd_bookshelf', quantity: 2 }] })),
    );
    expect(results.filter((r) => r.statusCode === 201)).toHaveLength(1);
    expect(results.filter((r) => r.statusCode === 422).every((r) => r.json().error.code === 'INSUFFICIENT_STOCK')).toBe(true);
    expect(await stockOf('prd_bookshelf')).toBe(0);
  });

  it('lets only one concurrent order use a single-use coupon', async () => {
    const results = await Promise.all(Array.from({ length: 4 }, () => createOrder(ctx, { couponCode: 'WELCOME10' })));
    expect(results.filter((r) => r.statusCode === 201)).toHaveLength(1);
    // the losers' stock reservations were rolled back with their transaction
    expect(await stockOf('prd_oak_table')).toBe(4);
  });

  it('charges only once when the same order is paid concurrently', async () => {
    const order = (await createOrder(ctx, {})).json();
    const results = await Promise.all(Array.from({ length: 5 }, () => pay(ctx, order.id, 'success')));
    expect(results.filter((r) => r.statusCode === 200)).toHaveLength(1);
    const losers = results.filter((r) => r.statusCode === 409);
    expect(losers).toHaveLength(4);
    expect(losers.every((r) => r.json().error.code === 'ORDER_ALREADY_PAID')).toBe(true);
    expect(await prisma.paymentAttempt.count({ where: { outcome: 'succeeded' } })).toBe(1);
    expect(await prisma.notification.count()).toBe(1);
  });
});

describe('idempotency', () => {
  it('returns the same order when creation is retried with the same key', async () => {
    const a = await createOrder(ctx, {}, { 'idempotency-key': 'k-1' });
    const b = await createOrder(ctx, {}, { 'idempotency-key': 'k-1' });
    expect(b.json().id).toBe(a.json().id);
    expect(await prisma.order.count()).toBe(1);
    expect(await stockOf('prd_oak_table')).toBe(4);
  });

  it('handles concurrent retries with the same key', async () => {
    const results = await Promise.all(Array.from({ length: 3 }, () => createOrder(ctx, {}, { 'idempotency-key': 'k-2' })));
    expect(new Set(results.map((r) => r.json().id)).size).toBe(1);
    expect(await prisma.order.count()).toBe(1);
  });

  it('treats the same basket in another item order or e-mail casing as the same request', async () => {
    const items = [{ productId: 'prd_oak_table', quantity: 1 }, { productId: 'prd_usb_hub', quantity: 2 }];
    const a = await createOrder(ctx, { items }, { 'idempotency-key': 'k-3' });
    const b = await createOrder(ctx, { email: 'ALICE@example.com', items: [...items].reverse() }, { 'idempotency-key': 'k-3' });
    expect(b.json().id).toBe(a.json().id);
  });

  it('rejects a key reused for a different basket instead of returning the old order', async () => {
    await createOrder(ctx, {}, { 'idempotency-key': 'k-4' });
    const res = await createOrder(ctx, { items: [{ productId: 'prd_oak_table', quantity: 2 }] }, { 'idempotency-key': 'k-4' });
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect(await prisma.order.count()).toBe(1);
  });

  it('rejects a payment key reused with a different outcome', async () => {
    const order = (await createOrder(ctx, {})).json();
    await pay(ctx, order.id, 'failure', { 'idempotency-key': 'p-2' });
    const res = await pay(ctx, order.id, 'success', { 'idempotency-key': 'p-2' });
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).paymentStatus).toBe('failed');
  });

  it('does not record a second payment attempt for a retried payment request', async () => {
    const order = (await createOrder(ctx, {})).json();
    await pay(ctx, order.id, 'failure', { 'idempotency-key': 'p-1' });
    const retry = await pay(ctx, order.id, 'failure', { 'idempotency-key': 'p-1' });
    expect(retry.statusCode).toBe(200);
    expect(await prisma.paymentAttempt.count()).toBe(1);
  });
});

describe('price changes between review and order', () => {
  const quote = async () =>
    (await ctx.app.inject({ method: 'POST', url: '/api/orders/quote', payload: { email: 'alice@example.com', items: [{ productId: 'prd_oak_table', quantity: 1 }] } })).json();

  it('creates the order when the total the customer saw is still right', async () => {
    const { totalMinor } = await quote();
    const res = await createOrder(ctx, { expectedTotalMinor: totalMinor });
    expect(res.statusCode).toBe(201);
    expect(res.json().totalMinor).toBe(totalMinor);
  });

  it('refuses to charge a different total and reserves nothing', async () => {
    const { totalMinor } = await quote();
    await prisma.product.update({ where: { id: 'prd_oak_table' }, data: { priceGbpMinor: { increment: 1000 } } });

    const res = await createOrder(ctx, { expectedTotalMinor: totalMinor });
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toMatchObject({ code: 'PRICE_CHANGED', details: { expectedTotalMinor: totalMinor, totalMinor: totalMinor + 1200 } });
    expect(await prisma.order.count()).toBe(0);
    expect(await stockOf('prd_oak_table')).toBe(5);
  });
});
