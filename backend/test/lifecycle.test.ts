/**
 * Payment, expiry, notifications and refunds. Background handlers are called directly, the way
 * the worker would call them, with a controllable clock instead of waiting 10 real minutes.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { markNotificationFailed, resendNotification, sendNotification } from '../src/notifications/delivery.js';
import { expireOrder } from '../src/orders/jobs/expire-order.js';
import { processRefund } from '../src/orders/jobs/process-refund.js';
import { sweep } from '../src/orders/jobs/sweep.js';
import { JOBS } from '../src/queue/queue.js';
import { cancel, createOrder, pay, prisma, setupTest, stockOf, type TestContext } from './helpers.js';

const MIN = 60 * 1000;
let ctx: TestContext;
beforeEach(async () => {
  ctx = await setupTest();
});

const customer = (id = 'cus_alice') => prisma.customer.findUniqueOrThrow({ where: { id } });

describe('payment', () => {
  it('a failed attempt keeps the order payable; a later success confirms it', async () => {
    const order = (await createOrder(ctx, {})).json();

    const failed = (await pay(ctx, order.id, 'failure')).json();
    expect(failed).toMatchObject({ status: 'pending', paymentStatus: 'failed', availableActions: ['pay', 'cancel'] });

    const paid = (await pay(ctx, order.id, 'success')).json();
    expect(paid).toMatchObject({ status: 'confirmed', paymentStatus: 'paid', availableActions: ['refund'] });
    expect(paid.payments.map((p: { outcome: string }) => p.outcome)).toEqual(['failed', 'succeeded']);
    expect((await customer()).completedOrdersCount).toBe(4);
  });

  it('records the confirmation e-mail in the payment transaction and enqueues it', async () => {
    const order = (await createOrder(ctx, {})).json();
    const paid = (await pay(ctx, order.id, 'success')).json();

    expect(paid.notifications).toEqual([
      expect.objectContaining({ type: 'order_confirmation', status: 'pending', recipient: 'alice@example.com' }),
    ]);
    expect(paid.notifications[0].body).toContain('Oak Dining Table');
    expect(ctx.queue.of(JOBS.sendNotification)).toHaveLength(1);
  });

  it('succeeds even if the e-mail cannot be enqueued; the sweep picks the e-mail up', async () => {
    const order = (await createOrder(ctx, {})).json();
    ctx.queue.failNext = true;
    const res = await pay(ctx, order.id, 'success');
    expect(res.statusCode).toBe(200);
    expect(res.json().paymentStatus).toBe('paid');
    expect(ctx.queue.of(JOBS.sendNotification)).toHaveLength(0);

    const result = await sweep(ctx.deps);
    expect(result.notificationsRequeued).toBe(1);
    expect(ctx.queue.of(JOBS.sendNotification)).toHaveLength(1);
  });
});

describe('cancellation by the customer', () => {
  it('cancels an unpaid order and releases stock and coupon', async () => {
    const order = (await createOrder(ctx, { couponCode: 'WELCOME10', items: [{ productId: 'prd_oak_table', quantity: 2 }] })).json();
    expect(order.availableActions).toEqual(['pay', 'cancel']);

    const res = await cancel(ctx, order.id);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'cancelled', paymentStatus: 'cancelled', availableActions: [] });
    expect(res.json().events.map((e: { type: string }) => e.type)).toContain('order.cancelled');
    expect(await stockOf('prd_oak_table')).toBe(5);
    expect(await prisma.discountCoupon.findFirst({ where: { code: 'WELCOME10' } })).toMatchObject({ redeemedByOrderId: null });
    expect((await customer()).abandonedOrdersCount).toBe(1);
  });

  it('can cancel after a declined payment', async () => {
    const order = (await createOrder(ctx, {})).json();
    await pay(ctx, order.id, 'failure');
    expect((await cancel(ctx, order.id)).statusCode).toBe(200);
  });

  it.each([
    ['a paid order', async (id: string) => void (await pay(ctx, id, 'success')), 'ORDER_ALREADY_PAID'],
    ['a cancelled order', async (id: string) => void (await cancel(ctx, id)), 'ORDER_ALREADY_CANCELLED'],
    ['an order past its payment deadline', async () => ctx.advance(10 * MIN), 'ORDER_EXPIRED'],
  ])('refuses to cancel %s', async (_, arrange, code) => {
    const order = (await createOrder(ctx, {})).json();
    await arrange(order.id);
    const before = await stockOf('prd_oak_table');

    const res = await cancel(ctx, order.id);
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe(code);
    expect(await stockOf('prd_oak_table')).toBe(before); // nothing released twice
  });

  it('rejects payment of a cancelled order', async () => {
    const order = (await createOrder(ctx, {})).json();
    await cancel(ctx, order.id);
    const res = await pay(ctx, order.id, 'success');
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('ORDER_CANCELLED');
    expect(await prisma.paymentAttempt.count()).toBe(0);
  });

  it('cancel and payment running concurrently: exactly one wins', async () => {
    for (let i = 0; i < 10; i++) {
      const order = (await createOrder(ctx, { items: [{ productId: 'prd_usb_hub', quantity: 1 }] })).json();
      const [payRes, cancelRes] = await Promise.all([pay(ctx, order.id, 'success'), cancel(ctx, order.id)]);

      expect([payRes.statusCode, cancelRes.statusCode].sort()).toEqual([200, 409]);
      const final = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
      expect(final.paymentStatus).toBe(payRes.statusCode === 200 ? 'paid' : 'cancelled');
    }
    const paidCount = await prisma.order.count({ where: { paymentStatus: 'paid' } });
    expect(await stockOf('prd_usb_hub')).toBe(100 - paidCount);
  });
});

describe('expiry', () => {
  it('rejects payment after 10 minutes even if the worker has not run yet', async () => {
    const order = (await createOrder(ctx, {})).json();
    ctx.advance(10 * MIN);
    const res = await pay(ctx, order.id, 'success');
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('ORDER_EXPIRED');
  });

  it('expires an unpaid order and releases stock, coupon and counts it as abandoned', async () => {
    const order = (await createOrder(ctx, { couponCode: 'WELCOME10', items: [{ productId: 'prd_oak_table', quantity: 2 }] })).json();
    expect(await stockOf('prd_oak_table')).toBe(3);

    expect(await expireOrder(ctx.deps, order.id)).toBe(false); // not due yet
    ctx.advance(10 * MIN);
    expect(await expireOrder(ctx.deps, order.id)).toBe(true);
    expect(await expireOrder(ctx.deps, order.id)).toBe(false); // idempotent

    const expired = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(expired).toMatchObject({ status: 'cancelled', paymentStatus: 'expired' });
    expect(await stockOf('prd_oak_table')).toBe(5);
    expect(await prisma.discountCoupon.findFirst({ where: { code: 'WELCOME10' } })).toMatchObject({ redeemedByOrderId: null });
    expect((await customer()).abandonedOrdersCount).toBe(1);
  });

  it('does not expire an order that was paid in time', async () => {
    const order = (await createOrder(ctx, {})).json();
    ctx.advance(9 * MIN);
    await pay(ctx, order.id, 'success');
    ctx.advance(2 * MIN);
    expect(await expireOrder(ctx.deps, order.id)).toBe(false);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).paymentStatus).toBe('paid');
  });

  describe('clock skew at the deadline: API says "1 ms left", worker says "due"', () => {
    async function setup() {
      const order = (await createOrder(ctx, {})).json();
      const deadline = new Date(order.expiresAt);
      ctx.clock.now = new Date(deadline.getTime() - 1);
      return { order, worker: { ...ctx.deps, now: () => deadline } };
    }

    it('payment first, late expiry job second -> stays paid', async () => {
      const { order, worker } = await setup();
      expect((await pay(ctx, order.id, 'success')).statusCode).toBe(200);
      expect(await expireOrder(worker, order.id)).toBe(false);
      expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).paymentStatus).toBe('paid');
      expect(await stockOf('prd_oak_table')).toBe(4); // reservation kept
    });

    it('expiry first, payment second -> payment rejected', async () => {
      const { order, worker } = await setup();
      expect(await expireOrder(worker, order.id)).toBe(true);
      const res = await pay(ctx, order.id, 'success');
      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe('ORDER_EXPIRED');
      expect(await prisma.paymentAttempt.count()).toBe(0);
    });
  });

  it('payment and expiry running concurrently: exactly one wins', async () => {
    // Real race: the API's clock says "1 ms left" (payment allowed) while the worker's clock
    // (slightly ahead) says "due" (expiry allowed). Both run at the same moment. Only the
    // compare-and-set on paymentStatus prevents an order that is both paid and expired.
    for (let i = 0; i < 10; i++) {
      const order = (await createOrder(ctx, { items: [{ productId: 'prd_usb_hub', quantity: 1 }] })).json();
      const deadline = new Date(order.expiresAt);
      ctx.clock.now = new Date(deadline.getTime() - 1);
      const worker = { ...ctx.deps, now: () => deadline };

      const [payRes, expired] = await Promise.all([pay(ctx, order.id, 'success'), expireOrder(worker, order.id)]);

      const final = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
      expect([payRes.statusCode === 200, expired].filter(Boolean)).toHaveLength(1);
      expect(final.paymentStatus).toBe(expired ? 'expired' : 'paid');
      ctx.clock.now = new Date(deadline.getTime() + 1000); // next order starts later
    }
    // Stock is consistent: expired orders returned their unit, paid ones kept it.
    const paidCount = await prisma.order.count({ where: { paymentStatus: 'paid' } });
    expect(await stockOf('prd_usb_hub')).toBe(100 - paidCount);
  });

  it('the periodic sweep expires overdue orders whose job was lost', async () => {
    await createOrder(ctx, {});
    await createOrder(ctx, { email: 'emma@example.com' });
    ctx.advance(11 * MIN);
    expect((await sweep(ctx.deps)).expired).toBe(2);
    expect(await prisma.order.count({ where: { paymentStatus: 'expired' } })).toBe(2);
  });
});

describe('confirmation e-mail', () => {
  async function paidOrderNotificationId() {
    const order = (await createOrder(ctx, {})).json();
    const paid = (await pay(ctx, order.id, 'success')).json();
    return paid.notifications[0].id as string;
  }

  it('is sent once and marked as sent', async () => {
    const id = await paidOrderNotificationId();
    expect(await sendNotification(ctx.deps, id)).toBe('sent');
    expect(await sendNotification(ctx.deps, id)).toBe('skipped'); // duplicate delivery of the job
    expect(ctx.email.sent).toHaveLength(1);
    expect(await prisma.notification.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'sent', attempts: 1 });
  });

  it('a provider failure is recorded and rethrown so the queue retries; the order is unaffected', async () => {
    const id = await paidOrderNotificationId();
    ctx.email.failuresLeft = 1;

    await expect(sendNotification(ctx.deps, id)).rejects.toThrow('simulated outage');
    const n = await prisma.notification.findUniqueOrThrow({ where: { id }, include: { order: true } });
    expect(n).toMatchObject({ status: 'pending', attempts: 1, lastError: 'simulated outage' });
    expect(n.order.paymentStatus).toBe('paid');

    expect(await sendNotification(ctx.deps, id)).toBe('sent'); // the retry
  });

  it('after retries are exhausted it is marked failed and can be re-sent manually', async () => {
    const id = await paidOrderNotificationId();
    await markNotificationFailed(ctx.deps, id);
    expect((await prisma.notification.findUniqueOrThrow({ where: { id } })).status).toBe('failed');

    const resent = await resendNotification(ctx.deps, id);
    expect(resent.status).toBe('pending');
    expect(ctx.queue.of(JOBS.sendNotification)).toHaveLength(2);
  });
});

describe('refund', () => {
  it('full flow: request -> processed by worker -> refunded + refund e-mail', async () => {
    const order = (await createOrder(ctx, {})).json();
    await pay(ctx, order.id, 'success');

    const requested = await ctx.app.inject({ method: 'POST', url: `/api/orders/${order.id}/refund` });
    expect(requested.statusCode).toBe(202);
    expect(requested.json()).toMatchObject({ paymentStatus: 'refund_pending', availableActions: [] });
    expect(ctx.queue.of(JOBS.processRefund)).toHaveLength(1);

    expect(await processRefund(ctx.deps, order.id)).toBe('refunded');
    expect(await processRefund(ctx.deps, order.id)).toBe('skipped'); // idempotent
    expect(ctx.refunds.calls).toBe(1);

    const final = (await ctx.app.inject({ method: 'GET', url: `/api/orders/${order.id}` })).json();
    expect(final).toMatchObject({ status: 'refunded', paymentStatus: 'refunded', refund: { status: 'succeeded' } });
    expect(final.notifications.map((n: { type: string }) => n.type)).toEqual(['order_confirmation', 'refund_confirmation']);
  });

  it('only paid orders can be refunded, and only once', async () => {
    const order = (await createOrder(ctx, {})).json();
    const unpaid = await ctx.app.inject({ method: 'POST', url: `/api/orders/${order.id}/refund` });
    expect(unpaid.json().error.code).toBe('ORDER_NOT_REFUNDABLE');

    await pay(ctx, order.id, 'success');
    await ctx.app.inject({ method: 'POST', url: `/api/orders/${order.id}/refund` });
    const again = await ctx.app.inject({ method: 'POST', url: `/api/orders/${order.id}/refund` });
    expect(again.statusCode).toBe(409);
    expect(again.json().error.code).toBe('REFUND_ALREADY_REQUESTED');
  });
});

describe('order list', () => {
  it('filters by customer and paginates newest first', async () => {
    for (let i = 0; i < 3; i++) {
      await createOrder(ctx, {});
      ctx.advance(1000);
    }
    await createOrder(ctx, { email: 'emma@example.com' });

    const page1 = (await ctx.app.inject({ method: 'GET', url: '/api/orders?email=alice@example.com&limit=2' })).json();
    expect(page1.items).toHaveLength(2);
    expect(page1.nextCursor).toBeTruthy();
    const page2 = (await ctx.app.inject({ method: 'GET', url: `/api/orders?email=alice@example.com&limit=2&cursor=${page1.nextCursor}` })).json();
    expect(page2.items).toHaveLength(1);
    expect(page2.nextCursor).toBeNull();

    const all = [...page1.items, ...page2.items];
    expect(all.every((o: { customerEmail: string }) => o.customerEmail === 'alice@example.com')).toBe(true);
    const times = all.map((o: { createdAt: string }) => new Date(o.createdAt).getTime());
    expect(times).toEqual([...times].sort((a, b) => b - a));
  });
});
