import type { Notification } from '../../api/types';
import { NotificationStatusText } from '../../components/ui/StatusText';
import { time } from '../../lib/format';

export function OrderEmails({ notifications }: { notifications: Notification[] }) {
  return (
    <section aria-labelledby="emails-title">
      <h2 id="emails-title">E-mails</h2>
      {notifications.length === 0 ? (
        <p className="muted">A confirmation e-mail is sent after payment.</p>
      ) : (
        <ul className="plain-list">
          {notifications.map((n) => (
            <li key={n.id} data-testid={`email-${n.type}`}>
              <strong>{n.subject}</strong>
              <br />
              <NotificationStatusText status={n.status} suffix={n.sentAt ? time(n.sentAt) : undefined} />
              {n.attempts > 1 && <span className="muted"> after {n.attempts} attempts</span>}
              {n.status !== 'sent' && n.lastError && <p className="fine-print">Last error: {n.lastError}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
