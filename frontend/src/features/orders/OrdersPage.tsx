import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ErrorMessage } from '../../components/ui/ErrorMessage';
import { PageIntro } from '../../components/ui/PageIntro';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { useOrders } from '../../hooks/queries';
import { paths } from '../../routes';
import { useSession } from '../../session';
import { OrdersTable } from './OrdersTable';

type Scope = 'mine' | 'all';
// Without authentication there is no real back-office; "All customers" stands in for it.
const SCOPES = [
  { value: 'mine', label: 'Mine' },
  { value: 'all', label: 'All customers' },
] as const;

export function OrdersPage() {
  const { email } = useSession();
  const [scope, setScope] = useState<Scope>(email ? 'mine' : 'all');
  const orders = useOrders(scope === 'mine' && email ? email : undefined);
  const items = orders.data?.items ?? [];

  return (
    <section>
      <PageIntro
        title="Orders"
        aside={email && <SegmentedControl label="Show orders of" options={SCOPES} value={scope} onChange={setScope} />}
      />
      <ErrorMessage error={orders.error} />
      {orders.isSuccess && items.length === 0 && (
        <p className="muted">
          No orders yet. <Link to={paths.shop}>Go to the shop</Link> to place one.
        </p>
      )}
      {items.length > 0 && <OrdersTable orders={items} showCustomer={scope === 'all'} />}
    </section>
  );
}
