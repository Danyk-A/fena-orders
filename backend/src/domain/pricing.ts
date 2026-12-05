/**
 * Pure order pricing. No I/O, so every business rule about money is unit-testable.
 *
 * Rules (see docs/SPEC.md, "Pricing"):
 *  - All amounts are integers in minor units (pence / cents). Never floats for money.
 *  - Product prices exclude VAT. VAT is the standard rate of the delivery country.
 *  - The coupon discount applies to a line only if the coupon has no category or the
 *    product has the same category.
 *  - VAT is charged on the discounted amount (the price the customer actually pays).
 *  - Rounding is per line, half-up, so line amounts always add up to the order totals.
 */

export type Country = 'GB' | 'IE';
export type Currency = 'GBP' | 'EUR';
export type Category = 'furniture' | 'electronics';

/** Standard VAT rates in basis points (1 bp = 0.01%). */
export const VAT_RATE_BPS: Record<Country, number> = {
  GB: 2000, // UK standard rate 20%
  IE: 2300, // Ireland standard rate 23%
};

export interface PricingLineInput {
  productId: string;
  productName: string;
  category: Category | null;
  unitPriceMinor: number;
  quantity: number;
}

export interface PricingCoupon {
  code: string;
  discountPercentage: number;
  category: Category | null;
}

export interface PricedLine extends PricingLineInput {
  lineSubtotalMinor: number;
  discountMinor: number;
  vatMinor: number;
  lineTotalMinor: number;
  couponApplied: boolean;
}

export interface PricedOrder {
  currency: Currency;
  deliveryCountry: Country;
  vatRateBps: number;
  coupon: PricingCoupon | null;
  lines: PricedLine[];
  subtotalMinor: number;
  discountMinor: number;
  vatMinor: number;
  totalMinor: number;
}

/** Half-up rounding for non-negative values (Math.round is half-up for x >= 0). */
function roundMinor(value: number): number {
  // The epsilon guards against binary float artefacts such as 1.005 * 100 = 100.49999...
  return Math.round(value + 1e-9);
}

export function couponAppliesTo(coupon: PricingCoupon, category: Category | null): boolean {
  return coupon.category === null || coupon.category === category;
}

export function priceOrder(input: {
  currency: Currency;
  deliveryCountry: Country;
  lines: PricingLineInput[];
  coupon?: PricingCoupon | null;
}): PricedOrder {
  const vatRateBps = VAT_RATE_BPS[input.deliveryCountry];
  const coupon = input.coupon ?? null;

  if (coupon && !(coupon.discountPercentage > 0 && coupon.discountPercentage <= 100)) {
    throw new Error(`Invalid coupon percentage: ${coupon.discountPercentage}`);
  }

  const lines: PricedLine[] = input.lines.map((line) => {
    if (!Number.isInteger(line.unitPriceMinor) || line.unitPriceMinor < 0) {
      throw new Error(`Invalid unit price for ${line.productId}`);
    }
    if (!Number.isInteger(line.quantity) || line.quantity < 1) {
      throw new Error(`Invalid quantity for ${line.productId}`);
    }
    const lineSubtotalMinor = line.unitPriceMinor * line.quantity;
    const couponApplied = coupon !== null && couponAppliesTo(coupon, line.category);
    const discountMinor = couponApplied ? roundMinor((lineSubtotalMinor * coupon.discountPercentage) / 100) : 0;
    const taxable = lineSubtotalMinor - discountMinor;
    const vatMinor = roundMinor((taxable * vatRateBps) / 10_000);
    return { ...line, lineSubtotalMinor, discountMinor, vatMinor, lineTotalMinor: taxable + vatMinor, couponApplied };
  });

  const sum = (pick: (l: PricedLine) => number) => lines.reduce((acc, l) => acc + pick(l), 0);

  return {
    currency: input.currency,
    deliveryCountry: input.deliveryCountry,
    vatRateBps,
    coupon,
    lines,
    subtotalMinor: sum((l) => l.lineSubtotalMinor),
    discountMinor: sum((l) => l.discountMinor),
    vatMinor: sum((l) => l.vatMinor),
    totalMinor: sum((l) => l.lineTotalMinor),
  };
}
