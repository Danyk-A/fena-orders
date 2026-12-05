import { Link, useParams } from 'react-router-dom';
import { ErrorMessage } from '../../components/ui/ErrorMessage';
import { useOrder } from '../../hooks/queries';
import { paths } from '../../routes';
import { OrderActions } from './OrderActions';
import { OrderEmails } from './OrderEmails';
import { OrderTimeline } from './OrderTimeline';
import { Receipt } from './Receipt';
import { StatusBand } from './StatusBand';

export function OrderPage() {
  const { id = '' } = useParams<{ id: string }>();
  const order = useOrder(id);

  if (order.isPending) return <p className="muted">Loading order…</p>;
  if (order.isError) {
    return (
      <div>
        <ErrorMessage error={order.error} />
        <Link to={paths.orders}>Back to orders</Link>
      </div>
    );
  }

  const o = order.data;
  return (
    <article className="order">
      <Link to={paths.orders} className="back">
        All orders
      </Link>
      {/* At the deadline, refetch so the page shows what the worker did. */}
      <StatusBand order={o} onDeadline={() => void order.refetch()} />
      <OrderActions order={o} />
      <div className="order__grid">
        <Receipt order={o} />
        <div className="order__side">
          <OrderEmails notifications={o.notifications} />
          <OrderTimeline events={o.events} />
        </div>
      </div>
    </article>
  );
}
