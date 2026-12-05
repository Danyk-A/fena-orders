import type { Notification } from '@prisma/client';

export function toNotificationDto(n: Notification) {
  return {
    id: n.id,
    orderId: n.orderId,
    type: n.type,
    status: n.status,
    recipient: n.recipient,
    subject: n.subject,
    body: n.body,
    attempts: n.attempts,
    lastError: n.lastError,
    sentAt: n.sentAt,
    createdAt: n.createdAt,
  };
}
