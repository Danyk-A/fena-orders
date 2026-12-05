import type { Currency, MoneyTotals } from '../../api/types';
import { money } from '../../lib/format';

interface TotalsProps {
  totals: MoneyTotals;
  currency: Currency;
  vatRatePercent: number;
  subtotalLabel?: string;
  discountLabel?: string;
  totalLabel?: string;
  /** Prefix for test ids, e.g. "quote" -> "quote-total". */
  testId: string;
  busy?: boolean;
}

/** Subtotal / discount / VAT / total. Used by the basket (quote) and the receipt (placed order). */
export function Totals({
  totals,
  currency,
  vatRatePercent,
  subtotalLabel = 'Subtotal',
  discountLabel = 'Discount',
  totalLabel = 'Total',
  testId,
  busy,
}: TotalsProps) {
  const m = (minor: number) => money(minor, currency);
  return (
    <dl className="totals" aria-busy={busy} data-testid={testId}>
      <dt>{subtotalLabel}</dt>
      <dd>{m(totals.subtotalMinor)}</dd>
      {totals.discountMinor > 0 && (
        <>
          <dt>{discountLabel}</dt>
          <dd>−{m(totals.discountMinor)}</dd>
        </>
      )}
      <dt>VAT {vatRatePercent}%</dt>
      <dd>{m(totals.vatMinor)}</dd>
      <dt className="totals__grand">{totalLabel}</dt>
      <dd className="totals__grand" data-testid={`${testId}-total`}>
        {m(totals.totalMinor)}
      </dd>
    </dl>
  );
}
