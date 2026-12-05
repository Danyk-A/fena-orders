import type { NotificationType, Prisma } from '@prisma/client';

/**
 * Records an e-mail to be sent (transactional outbox). Must be called inside the transaction of
 * the business change that triggers it, so the e-mail can never be lost or sent for a change
 * that was rolled back. Delivery happens later in the worker.
 */
export async function addToOutbox(
  tx: Prisma.TransactionClient,
  input: { orderId: string; type: NotificationType; recipient: string; subject: string; body: string; createdAt: Date },
): Promise<string> {
  const notification = await tx.notification.create({ data: input });
  return notification.id;
}
