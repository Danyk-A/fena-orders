import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Customer } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { ErrorMessage } from '../../components/ui/ErrorMessage';
import { Totals } from '../../components/ui/Totals';
import { useCreateOrder } from '../../hooks/mutations';
import { useQuote } from '../../hooks/queries';
import type { Basket as BasketState } from '../../hooks/useBasket';
import { plural } from '../../lib/format';
import { paths } from '../../routes';
import { CouponSelect } from './CouponSelect';

/** Basket side panel: coupon, live price with VAT from the server, and "Place order". */
export function Basket({ customer, basket }: { customer: Customer; basket: BasketState }) {
  const navigate = useNavigate();
  const [couponCode, setCouponCode] = useState('');
  const input = { email: customer.email, items: basket.items, couponCode: couponCode || null };
  const quote = useQuote(input);

  const placeOrder = useCreateOrder({
    onCreated: (order) => {
      basket.clear();
      setCouponCode('');
      navigate(paths.order(order.id));
    },
  });

  const canPlace = !!quote.data && !quote.isError && !quote.isFetching && !placeOrder.isPending;

  return (
    <aside className="basket" aria-labelledby="basket-title">
      <h2 id="basket-title">Your basket</h2>
      {basket.isEmpty ? (
        <p className="muted">Your basket is empty. Add products to see the price with VAT.</p>
      ) : (
        <>
          <CouponSelect coupons={customer.discountCoupons} value={couponCode} onChange={setCouponCode} />
          {quote.data && !quote.isError && (
            <Totals
              totals={quote.data}
              currency={customer.orderCurrency}
              vatRatePercent={quote.data.vatRateBps / 100}
              subtotalLabel={`Subtotal (${plural(basket.itemCount, 'item')})`}
              discountLabel={`Discount ${couponCode}`}
              totalLabel="Total to pay"
              testId="quote"
              busy={quote.isFetching}
            />
          )}
          <ErrorMessage error={quote.error} />
          <ErrorMessage error={placeOrder.error} />
          <Button variant="primary" block disabled={!canPlace} onClick={() => placeOrder.mutate({ ...input, expectedTotalMinor: quote.data?.totalMinor })}>
            {placeOrder.isPending ? 'Placing order…' : 'Place order'}
          </Button>
          <p className="fine-print">You will have 10 minutes to pay. Unpaid orders are cancelled automatically.</p>
        </>
      )}
    </aside>
  );
}
