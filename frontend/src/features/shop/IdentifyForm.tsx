import { useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { ErrorMessage } from '../../components/ui/ErrorMessage';
import { useIdentify } from '../../hooks/mutations';
import { DemoCustomers } from './DemoCustomers';

/** Step one of checkout: who is ordering. The e-mail decides currency and VAT. */
export function IdentifyForm() {
  const [email, setEmail] = useState('');
  const identify = useIdentify();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    identify.mutate(email);
  };

  return (
    <section className="identify">
      <h1>Start your order</h1>
      <p className="lead">Enter the e-mail address of your account. Prices, currency and VAT depend on where we deliver to you.</p>
      <form onSubmit={submit} className="identify__form">
        <label htmlFor="email">E-mail address</label>
        <div className="inline-field">
          <input
            id="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
          <Button type="submit" variant="primary" disabled={identify.isPending}>
            Continue
          </Button>
        </div>
        <ErrorMessage error={identify.error} />
      </form>
      <DemoCustomers onPick={(demoEmail) => identify.mutate(demoEmail)} />
    </section>
  );
}
