// Types mirror the backend DTOs (backend/src/orders/dto.ts and friends).

export type Currency = 'GBP' | 'EUR';
export type Country = 'GB' | 'IE';
export type Category = 'furniture' | 'electronics' | null;
export type OrderStatus = 'pending' | 'confirmed' | 'cancelled' | 'refunded';
export type PaymentStatus = 'pending' | 'failed' | 'paid' | 'expired' | 'cancelled' | 'refund_pending' | 'refunded';
export type NotificationStatus = 'pending' | 'sent' | 'failed';
export type OrderAction = 'pay' | 'cancel' | 'refund';
export type PaymentOutcome = 'success' | 'failure';

export interface Coupon {
  code: string;
  discountPercentage: number;
  category: Category;
  expired: boolean;
  used: boolean;
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  deliveryCountry: Country;
  orderCurrency: Currency;
  discountCoupons: Coupon[];
}

export interface Product {
  id: string;
  name: string;
  shortDescription: string;
  category: Category;
  inStock: number;
  allowSellingWhenOutOfStock: boolean;
  priceMinor: number | null;
  purchasable: boolean;
}

/** The money breakdown shared by a quote and a placed order. */
export interface MoneyTotals {
  subtotalMinor: number;
  discountMinor: number;
  vatMinor: number;
  totalMinor: number;
}

export interface Quote extends MoneyTotals {
  currency: Currency;
  vatRateBps: number;
}

export interface Notification {
  id: string;
  orderId: string;
  type: 'order_confirmation' | 'refund_confirmation';
  status: NotificationStatus;
  recipient: string;
  subject: string;
  body: string;
  attempts: number;
  lastError: string | null;
  sentAt: string | null;
  createdAt: string;
}

export interface OrderSummary {
  id: string;
  customerEmail: string;
  customerName: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  currency: Currency;
  totalMinor: number;
  itemCount?: number;
  createdAt: string;
  expiresAt: string;
  availableActions: OrderAction[];
}

export interface OrderItem {
  productId: string;
  productName: string;
  quantity: number;
  unitPriceMinor: number;
  lineSubtotalMinor: number;
  discountMinor: number;
  vatMinor: number;
  lineTotalMinor: number;
}

export interface OrderEvent {
  type: string;
  message: string;
  createdAt: string;
}

export interface OrderDetails extends OrderSummary, MoneyTotals {
  deliveryCountry: Country;
  vatRatePercent: number;
  coupon: { code: string; discountPercentage: number } | null;
  paidAt: string | null;
  serverTime: string;
  items: OrderItem[];
  payments: { id: string; outcome: 'succeeded' | 'failed'; amountMinor: number; failureReason: string | null; createdAt: string }[];
  refund: { status: 'requested' | 'succeeded'; amountMinor: number; attempts: number; lastError: string | null; processedAt: string | null } | null;
  notifications: Notification[];
  events: OrderEvent[];
}

export interface OrderInput {
  email: string;
  items: { productId: string; quantity: number }[];
  couponCode?: string | null;
  /** The total shown to the customer; the server refuses the order if prices changed since. */
  expectedTotalMinor?: number;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}
