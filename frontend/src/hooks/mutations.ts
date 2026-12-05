/** Write hooks: each one knows which cached data its change makes stale. */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '../api/client';
import { api } from '../api/endpoints';
import { queryKeys } from '../api/queryKeys';
import type { OrderDetails, OrderInput, PaymentOutcome } from '../api/types';
import { useSession } from '../session';
import { useIdempotencyKey } from './useIdempotencyKey';

/** Checks the e-mail against the API and, if it belongs to a customer, remembers it. */
export function useIdentify() {
  const { setEmail } = useSession();
  return useMutation({
    mutationFn: (email: string) => api.lookupCustomer(email),
    onSuccess: (customer) => setEmail(customer.email),
  });
}

export function useCreateOrder({ onCreated }: { onCreated: (order: OrderDetails) => void }) {
  const queryClient = useQueryClient();
  const idempotency = useIdempotencyKey();
  return useMutation({
    mutationFn: (input: OrderInput) => api.createOrder(input, idempotency.key),
    onSuccess: (order) => {
      idempotency.renew(); // the next checkout is a new order
      // Stock levels and coupon availability changed.
      void queryClient.invalidateQueries({ queryKey: queryKeys.products.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.customers.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders.all });
      onCreated(order);
    },
    onError: (error) => {
      // Prices moved since the preview: refresh it so the customer sees the new total.
      if (error instanceof ApiError && error.code === 'PRICE_CHANGED') {
        void queryClient.invalidateQueries({ queryKey: queryKeys.quotes });
        void queryClient.invalidateQueries({ queryKey: queryKeys.products.all });
      }
    },
  });
}

/** Pay, cancel and refund for one order. The response is the updated order, put straight into the cache. */
export function useOrderActions(orderId: string) {
  const queryClient = useQueryClient();
  const idempotency = useIdempotencyKey();

  const applyUpdate = (order: OrderDetails) => {
    queryClient.setQueryData(queryKeys.order(orderId), order);
    void queryClient.invalidateQueries({ queryKey: queryKeys.orders.all });
  };

  const pay = useMutation({
    mutationFn: (outcome: PaymentOutcome) => api.pay(orderId, outcome, idempotency.key),
    onSuccess: applyUpdate,
    onSettled: () => {
      idempotency.renew(); // every click is a new payment attempt
      void queryClient.invalidateQueries({ queryKey: queryKeys.order(orderId) });
    },
  });

  const cancel = useMutation({
    mutationFn: () => api.cancel(orderId),
    onSuccess: (order) => {
      applyUpdate(order);
      // Stock and the coupon went back to the shop.
      void queryClient.invalidateQueries({ queryKey: queryKeys.products.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.customers.all });
    },
  });
  const refund = useMutation({ mutationFn: () => api.refund(orderId), onSuccess: applyUpdate });

  const all = [pay, cancel, refund];
  return { pay, cancel, refund, isBusy: all.some((m) => m.isPending), error: all.find((m) => m.error)?.error ?? null };
}

export function useResendNotification() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.resendNotification,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.notifications }),
  });
}
