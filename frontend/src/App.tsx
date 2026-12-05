import { Route, Routes } from 'react-router-dom';
import { Header } from './components/layout/Header';
import { MailboxPage } from './features/mailbox/MailboxPage';
import { OrderPage } from './features/order/OrderPage';
import { OrdersPage } from './features/orders/OrdersPage';
import { ShopPage } from './features/shop/ShopPage';
import { paths } from './routes';

export function App() {
  return (
    <>
      <Header />
      <main className="page">
        <Routes>
          <Route path={paths.shop} element={<ShopPage />} />
          <Route path={paths.orders} element={<OrdersPage />} />
          <Route path={paths.order()} element={<OrderPage />} />
          <Route path={paths.mailbox} element={<MailboxPage />} />
          <Route path="*" element={<p>This page does not exist.</p>} />
        </Routes>
      </main>
    </>
  );
}
