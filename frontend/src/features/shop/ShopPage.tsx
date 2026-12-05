import type { Customer } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { ErrorMessage } from '../../components/ui/ErrorMessage';
import { PageIntro } from '../../components/ui/PageIntro';
import { useCustomer, useProducts } from '../../hooks/queries';
import { useBasket } from '../../hooks/useBasket';
import { COUNTRY_NAME } from '../../lib/format';
import { useSession } from '../../session';
import { Basket } from './Basket';
import { IdentifyForm } from './IdentifyForm';
import { ProductList } from './ProductList';

export function ShopPage() {
  const { email, setEmail } = useSession();
  const customer = useCustomer(email);

  if (!email) return <IdentifyForm />;
  if (customer.isPending) return <p className="muted">Loading your account…</p>;
  if (customer.isError) {
    return (
      <div>
        <ErrorMessage error={customer.error} />
        <Button onClick={() => setEmail(null)}>Use another e-mail</Button>
      </div>
    );
  }
  return <Shop customer={customer.data} />;
}

function Shop({ customer }: { customer: Customer }) {
  const currency = customer.orderCurrency;
  const products = useProducts(currency);
  const basket = useBasket();
  const firstName = customer.name.split(' ')[0];

  return (
    <div className="shop">
      <section className="catalogue" aria-label="Products">
        <PageIntro title={`Hello, ${firstName}`}>
          Delivering to {COUNTRY_NAME[customer.deliveryCountry]}. Prices in {currency}, shown without VAT.
        </PageIntro>
        <ErrorMessage error={products.error} />
        {products.data && <ProductList products={products.data} currency={currency} basket={basket} />}
      </section>
      <Basket customer={customer} basket={basket} />
    </div>
  );
}
