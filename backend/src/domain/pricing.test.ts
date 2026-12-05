import { describe, expect, it } from 'vitest';
import { priceOrder, type PricingLineInput } from './pricing.js';

const table: PricingLineInput = { productId: 'table', productName: 'Table', category: 'furniture', unitPriceMinor: 10_000, quantity: 1 };
const phone: PricingLineInput = { productId: 'phone', productName: 'Phone', category: 'electronics', unitPriceMinor: 5_000, quantity: 2 };
const lamp: PricingLineInput = { productId: 'lamp', productName: 'Lamp', category: null, unitPriceMinor: 1_999, quantity: 3 };

describe('priceOrder', () => {
  it('charges 20% VAT for GB deliveries', () => {
    const o = priceOrder({ currency: 'GBP', deliveryCountry: 'GB', lines: [table] });
    expect(o).toMatchObject({ vatRateBps: 2000, subtotalMinor: 10_000, discountMinor: 0, vatMinor: 2_000, totalMinor: 12_000 });
  });

  it('charges 23% VAT for IE deliveries regardless of currency', () => {
    const o = priceOrder({ currency: 'GBP', deliveryCountry: 'IE', lines: [table] });
    expect(o).toMatchObject({ vatRateBps: 2300, vatMinor: 2_300, totalMinor: 12_300 });
  });

  it('multiplies unit price by quantity', () => {
    const o = priceOrder({ currency: 'EUR', deliveryCountry: 'IE', lines: [phone] });
    expect(o.lines[0]).toMatchObject({ lineSubtotalMinor: 10_000, vatMinor: 2_300, lineTotalMinor: 12_300 });
  });

  it('applies a category-less coupon to every line and charges VAT on the discounted amount', () => {
    const o = priceOrder({
      currency: 'GBP',
      deliveryCountry: 'GB',
      lines: [table, phone],
      coupon: { code: 'ALL10', discountPercentage: 10, category: null },
    });
    expect(o.discountMinor).toBe(2_000); // 10% of 20 000
    expect(o.vatMinor).toBe(3_600); // 20% of 18 000
    expect(o.totalMinor).toBe(21_600);
    expect(o.lines.every((l) => l.couponApplied)).toBe(true);
  });

  it('applies a category coupon only to matching products', () => {
    const o = priceOrder({
      currency: 'GBP',
      deliveryCountry: 'GB',
      lines: [table, phone, lamp],
      coupon: { code: 'FURN20', discountPercentage: 20, category: 'furniture' },
    });
    const [t, p, l] = o.lines;
    expect(t).toMatchObject({ couponApplied: true, discountMinor: 2_000 });
    expect(p).toMatchObject({ couponApplied: false, discountMinor: 0 });
    // uncategorised products are not "furniture", so a furniture coupon does not apply
    expect(l).toMatchObject({ couponApplied: false, discountMinor: 0 });
    expect(o.discountMinor).toBe(2_000);
  });

  it('rounds per line (half-up) so lines always add up to totals', () => {
    // 3 x 19.99 = 59.97; 12.5% discount = 7.49625 -> 7.50; VAT 23% of 52.47 = 12.0681 -> 12.07
    const o = priceOrder({
      currency: 'EUR',
      deliveryCountry: 'IE',
      lines: [lamp],
      coupon: { code: 'HOME', discountPercentage: 12.5, category: null },
    });
    expect(o.lines[0]).toMatchObject({ lineSubtotalMinor: 5_997, discountMinor: 750, vatMinor: 1_207, lineTotalMinor: 6_454 });
    expect(o.totalMinor).toBe(o.subtotalMinor - o.discountMinor + o.vatMinor);
  });

  it('rounds exact halves up', () => {
    // 2.5% of 100 = 2.5 -> 3
    const o = priceOrder({
      currency: 'GBP',
      deliveryCountry: 'GB',
      lines: [{ ...lamp, unitPriceMinor: 100, quantity: 1 }],
      coupon: { code: 'X', discountPercentage: 2.5, category: null },
    });
    expect(o.lines[0]?.discountMinor).toBe(3);
  });

  it('supports a 100% coupon (free order, zero VAT)', () => {
    const o = priceOrder({
      currency: 'GBP',
      deliveryCountry: 'GB',
      lines: [table],
      coupon: { code: 'FREE', discountPercentage: 100, category: null },
    });
    expect(o).toMatchObject({ discountMinor: 10_000, vatMinor: 0, totalMinor: 0 });
  });

  it('rejects invalid input', () => {
    expect(() => priceOrder({ currency: 'GBP', deliveryCountry: 'GB', lines: [{ ...table, quantity: 0 }] })).toThrow();
    expect(() => priceOrder({ currency: 'GBP', deliveryCountry: 'GB', lines: [{ ...table, quantity: 1.5 }] })).toThrow();
    expect(() =>
      priceOrder({ currency: 'GBP', deliveryCountry: 'GB', lines: [table], coupon: { code: 'X', discountPercentage: 0, category: null } }),
    ).toThrow();
  });
});
