import { Button } from '../../components/ui/Button';
import { DEMO_CUSTOMERS } from '../../constants';

export function DemoCustomers({ onPick }: { onPick: (email: string) => void }) {
  return (
    <div className="demo">
      <h2>Demo customers</h2>
      <ul>
        {DEMO_CUSTOMERS.map(({ email, note }) => (
          <li key={email}>
            <Button variant="link" onClick={() => onPick(email)}>
              {email}
            </Button>
            <span className="muted">{note}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
