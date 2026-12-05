import type { OrderDetails } from '../../api/types';
import { OrderStatusText, PaymentStatusText } from '../../components/ui/StatusText';
import { money, shortId } from '../../lib/format';
import { Countdown } from './Countdown';

/** The one loud element of the order page: where the order stands and what happens next. */
export function StatusBand({ order, onDeadline }: { order: OrderDetails; onDeadline: () => void }) {
  const canPay = order.availableActions.includes('pay');
  return (
    <header className="status-band" data-tone={order.status} data-testid="status-band">
      <div>
        <p className="status-band__id">Order #{shortId(order.id)}</p>
        <h1>
          <OrderStatusText status={order.status} />
        </h1>
        <p>
          Payment: <PaymentStatusText status={order.paymentStatus} />
        </p>
      </div>
      {canPay && <Countdown expiresAt={order.expiresAt} serverTime={order.serverTime} onExpire={onDeadline} />}
      {order.paymentStatus === 'expired' && (
        <p className="status-band__note">This order was not paid in time and has been cancelled. Nothing was charged.</p>
      )}
      {order.paymentStatus === 'cancelled' && (
        <p className="status-band__note">You cancelled this order. Nothing was charged.</p>
      )}
      {order.paymentStatus === 'refund_pending' && (
        <p className="status-band__note">We are processing your refund of {money(order.totalMinor, order.currency)}.</p>
      )}
    </header>
  );
}
