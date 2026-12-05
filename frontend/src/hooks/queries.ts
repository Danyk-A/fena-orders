/** Read hooks: one per resource, so components never deal with keys or fetchers directly. */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '../api/endpoints';
import { queryKeys } from '../api/queryKeys';
import type { Currency, OrderInput } from '../api/types';
import { POLL_INTERVAL_MS } from '../constants';
import { isOrderSettling } from '../lib/status';

export function useCustomer(email: string | null) {
  return useQuery({
    queryKey: queryKeys.customers.byEmail(email ?? ''),
    queryFn: () => api.lookupCustomer(email!),
    enabled: !!email,
  });
}

export function useProducts(currency: Currency) {
  return useQuery({ queryKey: queryKeys.products.byCurrency(currency), queryFn: () => api.products(currency) });
}

/** Live price preview. Keeps showing the previous result while the next one loads. */
export function useQuote(input: OrderInput) {
  return useQuery({
    queryKey: queryKeys.quote(input),
    queryFn: () => api.quote(input),
    enabled: input.items.length > 0,
    placeholderData: keepPreviousData,
    retry: false, // a rejected quote (e.g. coupon not applicable) is an answer, not a failure
  });
}

/** Polls while the worker may still change the order (payment window, refund, e-mail). */
export function useOrder(id: string) {
  return useQuery({
    queryKey: queryKeys.order(id),
    queryFn: () => api.order(id),
    refetchInterval: (q) => (q.state.data && isOrderSettling(q.state.data) ? POLL_INTERVAL_MS.order : false),
  });
}

export function useOrders(email: string | undefined) {
  return useQuery({
    queryKey: queryKeys.orders.list(email),
    queryFn: () => api.orders(email),
    refetchInterval: POLL_INTERVAL_MS.orders,
  });
}

export function useNotifications() {
  return useQuery({ queryKey: queryKeys.notifications, queryFn: api.notifications, refetchInterval: POLL_INTERVAL_MS.mailbox });
}
