import type { OrderDetails } from '../../api/types';
import { Totals } from '../../components/ui/Totals';
import { COUNTRY_NAME, dateTime, money } from '../../lib/format';

export function Receipt({ order }: { order: OrderDetails }) {
  const m = (minor: number) => money(minor, order.currency);
  return (
    <section className="receipt" aria-labelledby="receipt-title">
      <h2 id="receipt-title">Receipt</h2>
      <p className="muted">
        {order.customerName}, {order.customerEmail}
        <br />
        Delivery to {COUNTRY_NAME[order.deliveryCountry]}. Placed {dateTime(order.createdAt)}.
      </p>
      <table className="receipt__lines">
        <thead>
          <tr>
            <th scope="col">Item</th>
            <th scope="col" className="num">Qty</th>
            <th scope="col" className="num">Price</th>
            <th scope="col" className="num">Amount</th>
          </tr>
        </thead>
        <tbody>
          {order.items.map((i) => (
            <tr key={i.productId}>
              <td>
                {i.productName}
                {i.discountMinor > 0 && <span className="receipt__discount">Discount −{m(i.discountMinor)}</span>}
              </td>
              <td className="num">{i.quantity}</td>
              <td className="num">{m(i.unitPriceMinor)}</td>
              <td className="num">{m(i.lineSubtotalMinor)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Totals
        totals={order}
        currency={order.currency}
        vatRatePercent={order.vatRatePercent}
        discountLabel={order.coupon ? `Coupon ${order.coupon.code} (${order.coupon.discountPercentage}%)` : undefined}
        testId="order"
      />
    </section>
  );
}
