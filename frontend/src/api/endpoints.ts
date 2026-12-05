import { ORDER_LIST_LIMIT } from '../constants';
import { query, request } from './client';
import type { Currency, Customer, Notification, OrderDetails, OrderInput, OrderSummary, Page, PaymentOutcome, Product, Quote } from './types';

/** One function per backend endpoint. */
export const api = {
  lookupCustomer: (email: string) => request<Customer>(`/api/customers/lookup${query({ email })}`),

  products: (currency: Currency) => request<Product[]>(`/api/products${query({ currency })}`),

  quote: (input: OrderInput) => request<Quote>('/api/orders/quote', { method: 'POST', body: input }),

  createOrder: (input: OrderInput, idempotencyKey: string) =>
    request<OrderDetails>('/api/orders', { method: 'POST', body: input, idempotencyKey }),

  orders: (email?: string) => request<Page<OrderSummary>>(`/api/orders${query({ limit: ORDER_LIST_LIMIT, email })}`),

  order: (id: string) => request<OrderDetails>(`/api/orders/${id}`),

  pay: (id: string, outcome: PaymentOutcome, idempotencyKey: string) =>
    request<OrderDetails>(`/api/orders/${id}/payments`, { method: 'POST', body: { outcome }, idempotencyKey }),

  cancel: (id: string) => request<OrderDetails>(`/api/orders/${id}/cancel`, { method: 'POST' }),

  refund: (id: string) => request<OrderDetails>(`/api/orders/${id}/refund`, { method: 'POST' }),

  notifications: () => request<Notification[]>('/api/notifications'),

  resendNotification: (id: string) => request<Notification>(`/api/notifications/${id}/resend`, { method: 'POST' }),
};
