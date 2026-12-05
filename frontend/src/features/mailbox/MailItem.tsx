import { Link } from 'react-router-dom';
import type { Notification } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { NotificationStatusText } from '../../components/ui/StatusText';
import { dateTime, plural } from '../../lib/format';
import { paths } from '../../routes';

interface MailItemProps {
  mail: Notification;
  onResend: (id: string) => void;
  resending: boolean;
}

/** One e-mail: summary line, expandable body, and "Send again" once retries are exhausted. */
export function MailItem({ mail, onResend, resending }: MailItemProps) {
  return (
    <li>
      <details>
        <summary>
          <span className="mail-list__subject">{mail.subject}</span>
          <span className="muted">to {mail.recipient}</span>
          <NotificationStatusText status={mail.status} />
          <span className="muted">{plural(mail.attempts, 'attempt')}</span>
        </summary>
        <pre className="mail-body">{mail.body}</pre>
        <p className="fine-print">
          Created {dateTime(mail.createdAt)}
          {mail.lastError && mail.status !== 'sent' && <> · last error: {mail.lastError}</>}
        </p>
        <Link to={paths.order(mail.orderId)}>Open order</Link>
        {mail.status === 'failed' && (
          <Button disabled={resending} onClick={() => onResend(mail.id)}>
            Send again
          </Button>
        )}
      </details>
    </li>
  );
}
