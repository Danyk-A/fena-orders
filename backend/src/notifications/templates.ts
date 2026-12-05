import type { Currency } from '../domain/pricing.js';

export function formatMoney(minor: number, currency: Currency): string {
  return new Intl.NumberFormat(currency === 'GBP' ? 'en-GB' : 'en-IE', { style: 'currency', currency }).format(minor / 100);
}

interface OrderForEmail {
  id: string;
  customerName: string;
  currency: Currency;
  vatRateBps: number;
  couponCode: string | null;
  subtotalMinor: number;
  discountMinor: number;
  vatMinor: number;
  totalMinor: number;
  items: { productName: string; quantity: number; unitPriceMinor: number; lineSubtotalMinor: number }[];
}

export function orderConfirmationEmail(order: OrderForEmail): { subject: string; body: string } {
  const m = (v: number) => formatMoney(v, order.currency);
  const lines = order.items.map((i) => `  ${i.quantity} × ${i.productName} @ ${m(i.unitPriceMinor)} = ${m(i.lineSubtotalMinor)}`);
  return {
    subject: `Order confirmation #${shortId(order.id)}`,
    body: [
      `Hi ${order.customerName},`,
      '',
      `Thank you for your order. Your payment was received and order #${shortId(order.id)} is confirmed.`,
      '',
      'Items:',
      ...lines,
      '',
      `Subtotal: ${m(order.subtotalMinor)}`,
      ...(order.discountMinor > 0 ? [`Discount (${order.couponCode}): -${m(order.discountMinor)}`] : []),
      `VAT (${order.vatRateBps / 100}%): ${m(order.vatMinor)}`,
      `Total paid: ${m(order.totalMinor)}`,
      '',
      'Fena Shop',
    ].join('\n'),
  };
}

export function refundConfirmationEmail(order: OrderForEmail): { subject: string; body: string } {
  return {
    subject: `Refund processed for order #${shortId(order.id)}`,
    body: [
      `Hi ${order.customerName},`,
      '',
      `We have refunded ${formatMoney(order.totalMinor, order.currency)} for order #${shortId(order.id)}.`,
      'Depending on your bank it may take 5–10 business days to appear on your statement.',
      '',
      'Fena Shop',
    ].join('\n'),
  };
}

export function shortId(id: string): string {
  return id.slice(0, 8).toUpperCase();
}
