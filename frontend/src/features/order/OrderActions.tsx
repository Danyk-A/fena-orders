import type { OrderDetails } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { ErrorMessage } from '../../components/ui/ErrorMessage';
import { useOrderActions } from '../../hooks/mutations';
import { money } from '../../lib/format';

/** Buttons for the actions the server says are available right now. */
export function OrderActions({ order }: { order: OrderDetails }) {
  const { pay, cancel, refund, isBusy, error } = useOrderActions(order.id);
  const total = money(order.totalMinor, order.currency);
  const canPay = order.availableActions.includes('pay');
  const canCancel = order.availableActions.includes('cancel');
  const canRefund = order.availableActions.includes('refund');

  if (!canPay && !canCancel && !canRefund) return null;

  const confirmCancel = () => {
    if (confirm('Cancel this order? Nothing has been charged.')) cancel.mutate();
  };

  const confirmRefund = () => {
    if (confirm(`Refund ${total} for the whole order?`)) refund.mutate();
  };

  return (
    <section className="actions" aria-label="Order actions">
      {canPay && (
        <>
          <Button variant="primary" disabled={isBusy} onClick={() => pay.mutate('success')}>
            Pay {total}
          </Button>
          <Button disabled={isBusy} onClick={() => pay.mutate('failure')}>
            Simulate declined card
          </Button>
        </>
      )}
      {canCancel && (
        <Button variant="link" disabled={isBusy} onClick={confirmCancel}>
          Cancel order
        </Button>
      )}
      {canRefund && (
        <Button disabled={isBusy} onClick={confirmRefund}>
          Request full refund
        </Button>
      )}
      <ErrorMessage error={error} />
    </section>
  );
}
