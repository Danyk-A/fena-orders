import { Link } from 'react-router-dom';
import type { OrderSummary } from '../../api/types';
import { OrderStatusText, PaymentStatusText } from '../../components/ui/StatusText';
import { dateTime, money, shortId } from '../../lib/format';
import { paths } from '../../routes';

/** On small screens each row becomes a stacked card (labels come from data-label). */
export function OrdersTable({ orders, showCustomer }: { orders: OrderSummary[]; showCustomer: boolean }) {
  return (
    <table className="orders-table">
      <thead>
        <tr>
          <th scope="col">Order</th>
          {showCustomer && <th scope="col">Customer</th>}
          <th scope="col">Placed</th>
          <th scope="col">Status</th>
          <th scope="col">Payment</th>
          <th scope="col" className="num">Total</th>
        </tr>
      </thead>
      <tbody>
        {orders.map((o) => (
          <tr key={o.id}>
            <td data-label="Order">
              <Link to={paths.order(o.id)}>#{shortId(o.id)}</Link>
              {o.availableActions.includes('pay') && <span className="muted"> · payment due</span>}
            </td>
            {showCustomer && <td data-label="Customer">{o.customerEmail}</td>}
            <td data-label="Placed">{dateTime(o.createdAt)}</td>
            <td data-label="Status">
              <OrderStatusText status={o.status} />
            </td>
            <td data-label="Payment">
              <PaymentStatusText status={o.paymentStatus} />
            </td>
            <td data-label="Total" className="num">
              {money(o.totalMinor, o.currency)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
