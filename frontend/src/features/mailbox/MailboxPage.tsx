import { ErrorMessage } from '../../components/ui/ErrorMessage';
import { PageIntro } from '../../components/ui/PageIntro';
import { useResendNotification } from '../../hooks/mutations';
import { useNotifications } from '../../hooks/queries';
import { MailItem } from './MailItem';

/** Stands in for the e-mail provider's dashboard: every e-mail the system tried to send. */
export function MailboxPage() {
  const mails = useNotifications();
  const resend = useResendNotification();

  return (
    <section className="mailbox">
      <PageIntro title="Mailbox">
        E-mail delivery is simulated and fails at random to show retries. Failed e-mails are retried automatically with
        increasing delays; after the last attempt they can be re-sent here.
      </PageIntro>
      <ErrorMessage error={mails.error ?? resend.error} />
      {mails.data?.length === 0 && <p className="muted">No e-mails yet. They appear here after an order is paid.</p>}
      <ul className="mail-list">
        {mails.data?.map((mail) => (
          <MailItem key={mail.id} mail={mail} onResend={resend.mutate} resending={resend.isPending} />
        ))}
      </ul>
    </section>
  );
}
