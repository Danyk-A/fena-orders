/** URL paths, so links and routes cannot drift apart. */
export const paths = {
  shop: '/',
  orders: '/orders',
  order: (id = ':id') => `/orders/${id}`,
  mailbox: '/mailbox',
} as const;
