/** E-mail delivery: worker job handlers and the manual re-send action. */
import type { Deps, WorkerDeps } from '../deps.js';
import { conflict, errorMessage, notFound } from '../errors.js';
import { enqueueNotification } from '../orders/enqueue.js';
import { ORDER_EVENT, recordEvent } from '../orders/events.js';
import { toNotificationDto } from './dto.js';

/** Job handler. Throws on provider failure so the queue retries with exponential back-off. */
export async function sendNotification(deps: WorkerDeps, notificationId: string): Promise<'sent' | 'skipped'> {
  const { prisma } = deps;
  const notification = await prisma.notification.findUnique({ where: { id: notificationId } });
  if (!notification || notification.status !== 'pending') return 'skipped'; // already sent / dead

  await prisma.notification.update({ where: { id: notificationId }, data: { attempts: { increment: 1 } } });
  try {
    await deps.emailProvider.send({
      idempotencyKey: notification.id, // lets the provider drop a duplicate if we crash after sending
      to: notification.recipient,
      subject: notification.subject,
      body: notification.body,
    });
  } catch (err) {
    await prisma.notification.update({ where: { id: notificationId }, data: { lastError: errorMessage(err) } });
    throw err;
  }

  const now = deps.now();
  await prisma.$transaction([
    prisma.notification.updateMany({
      where: { id: notificationId, status: 'pending' },
      data: { status: 'sent', sentAt: now, lastError: null },
    }),
    recordEvent(prisma, notification.orderId, ORDER_EVENT.emailSent, `E-mail "${notification.subject}" sent to ${notification.recipient}.`, now),
  ]);
  return 'sent';
}

/** Dead-letter handler: the queue gave up after all retries. The record is kept for re-sending. */
export async function markNotificationFailed(deps: Deps, notificationId: string): Promise<void> {
  const n = await deps.prisma.notification.findUnique({ where: { id: notificationId } });
  if (!n || n.status !== 'pending') return;
  const message = `E-mail "${n.subject}" could not be delivered after ${n.attempts} attempts. It can be re-sent manually.`;
  await deps.prisma.$transaction([
    deps.prisma.notification.update({ where: { id: notificationId }, data: { status: 'failed' } }),
    recordEvent(deps.prisma, n.orderId, ORDER_EVENT.emailFailed, message, deps.now()),
  ]);
}

/** Manual "send again" for an e-mail that ended up in the dead-letter state. */
export async function resendNotification(deps: Deps, notificationId: string) {
  const { count } = await deps.prisma.notification.updateMany({
    where: { id: notificationId, status: 'failed' },
    data: { status: 'pending', lastError: null },
  });
  if (count === 0) {
    const exists = await deps.prisma.notification.findUnique({ where: { id: notificationId } });
    if (!exists) throw notFound('NOTIFICATION_NOT_FOUND', 'Notification not found.');
    throw conflict('NOTIFICATION_NOT_FAILED', 'Only failed notifications can be re-sent.');
  }
  await enqueueNotification(deps, notificationId);
  return toNotificationDto(await deps.prisma.notification.findUniqueOrThrow({ where: { id: notificationId } }));
}

export async function listNotifications(deps: Deps, limit: number) {
  const rows = await deps.prisma.notification.findMany({ orderBy: { createdAt: 'desc' }, take: limit });
  return rows.map(toNotificationDto);
}
