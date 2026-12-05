import type { Currency, OrderInput } from './types';

/**
 * All React Query cache keys in one place, so invalidation always targets the right data.
 * Each `all` key is a prefix of the more specific keys below it.
 */
export const queryKeys = {
  customers: { all: ['customer'] as const, byEmail: (email: string) => ['customer', email] as const },
  products: { all: ['products'] as const, byCurrency: (currency: Currency) => ['products', currency] as const },
  quotes: ['quote'] as const,
  quote: (input: OrderInput) => ['quote', input] as const,
  orders: { all: ['orders'] as const, list: (email: string | undefined) => ['orders', email ?? 'all'] as const },
  order: (id: string) => ['order', id] as const,
  notifications: ['notifications'] as const,
};
