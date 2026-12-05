import { NavLink } from 'react-router-dom';
import { paths } from '../../routes';
import { useSession } from '../../session';
import { Button } from '../ui/Button';

const NAV = [
  { to: paths.shop, label: 'Shop', end: true },
  { to: paths.orders, label: 'Orders', end: false },
  { to: paths.mailbox, label: 'Mailbox', end: false },
];

export function Header() {
  const { email, setEmail } = useSession();
  return (
    <header className="site-header">
      <div className="site-header__inner">
        <NavLink to={paths.shop} className="brand">
          Fena Shop
        </NavLink>
        <nav aria-label="Main">
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end}>
              {item.label}
            </NavLink>
          ))}
        </nav>
        {email && (
          <div className="who">
            <span className="who__email" title={email}>
              {email}
            </span>
            <Button variant="link" onClick={() => setEmail(null)}>
              Switch customer
            </Button>
          </div>
        )}
      </div>
    </header>
  );
}
