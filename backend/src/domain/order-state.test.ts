import type { PaymentStatus } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { availableActions, canCancel, canPay, canRefund } from './order-state.js';

const now = new Date('2026-12-06T12:00:00Z');
const later = new Date(now.getTime() + 60_000);
const order = (paymentStatus: PaymentStatus, expiresAt = later) => ({ paymentStatus, expiresAt });

describe('order state machine', () => {
  it.each<[PaymentStatus, string[]]>([
    ['pending', ['pay', 'cancel']],
    ['failed', ['pay', 'cancel']], // a declined card can be retried
    ['paid', ['refund']],
    ['expired', []],
    ['cancelled', []],
    ['refund_pending', []],
    ['refunded', []],
  ])('%s -> %j', (status, actions) => {
    expect(availableActions(order(status), now)).toEqual(actions);
  });

  it('cannot pay once the deadline has passed, even before the worker expires the order', () => {
    expect(canPay(order('pending', now), now)).toBe(false); // deadline is exclusive
    expect(canPay(order('pending', new Date(now.getTime() + 1)), now)).toBe(true);
  });

  it('an unpaid order past its deadline can no longer be cancelled (it expires instead)', () => {
    expect(availableActions(order('pending', now), now)).toEqual([]);
    expect(canCancel(order('pending', now), now)).toBe(false);
  });

  it('only a paid order can be refunded', () => {
    expect(canRefund(order('paid'))).toBe(true);
    expect(canRefund(order('refund_pending'))).toBe(false);
  });
});
