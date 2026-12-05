import type { Coupon } from '../../api/types';

function couponLabel(c: Coupon): string {
  const scope = c.category ?? 'everything';
  const state = c.expired ? ' (expired)' : c.used ? ' (used)' : '';
  return `${c.code}: ${c.discountPercentage}% off ${scope}${state}`;
}

/** All of the customer's coupons; unusable ones are shown but disabled, with the reason. */
export function CouponSelect({ coupons, value, onChange }: { coupons: Coupon[]; value: string; onChange: (code: string) => void }) {
  return (
    <>
      <label htmlFor="coupon">Discount coupon</label>
      <select id="coupon" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">No coupon</option>
        {coupons.map((c) => (
          <option key={c.code} value={c.code} disabled={c.expired || c.used}>
            {couponLabel(c)}
          </option>
        ))}
      </select>
    </>
  );
}
