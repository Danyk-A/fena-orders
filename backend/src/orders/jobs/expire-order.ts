/**
 * Background job: expire an unpaid order once its payment window has passed.
 *
 * Like every job handler it is idempotent: jobs are delivered at-least-once (retries, worker
 * crashes, the sweep), so running it twice must be harmless.
 */
import type { Deps } from '../../deps.js';
import { closeUnpaidOrder } from '../close-unpaid.js';
import { ORDER_EVENT } from '../events.js';

/** @returns true if this call expired the order; false if it was paid, already closed or not due. */
export async function expireOrder(deps: Deps, orderId: string): Promise<boolean> {
  const now = deps.now();
  const minutes = Math.round(deps.config.ORDER_PAYMENT_TTL_SECONDS / 60);
  return deps.prisma.$transaction((tx) =>
    closeUnpaidOrder(tx, {
      orderId,
      now,
      deadline: { lte: now },
      paymentStatus: 'expired',
      event: { type: ORDER_EVENT.paymentExpired, message: `Not paid within ${minutes} min. Order cancelled, stock and coupon released.` },
    }),
  );
}
