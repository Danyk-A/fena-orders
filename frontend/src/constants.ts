/** How often views refresh while the worker may still change the data. */
export const POLL_INTERVAL_MS = {
  order: 2_000,
  orders: 5_000,
  mailbox: 3_000,
} as const;

export const ORDER_LIST_LIMIT = 50;

/** Must match the API's validation (backend/src/api/schemas.ts). */
export const MAX_QUANTITY_PER_ITEM = 99;

/** At or below this stock level the shop says "Only N left". */
export const LOW_STOCK_THRESHOLD = 3;

/** The countdown turns red in the last minute. */
export const URGENT_COUNTDOWN_MS = 60_000;

export const STORAGE_KEYS = { email: 'fena.email' } as const;

/** Seeded customers, listed so reviewers can try the rules without reading the seed file. */
export const DEMO_CUSTOMERS = [
  { email: 'alice@example.com', note: 'UK, pays in GBP, has coupons' },
  { email: 'liam@example.ie', note: 'Ireland, pays in EUR, electronics coupon' },
  { email: 'siobhan@example.ie', note: 'Ireland, 12.5% furniture coupon' },
  { email: 'oliver@example.ie', note: 'Ireland, pays in GBP' },
  { email: 'emma@example.com', note: 'UK, no coupons' },
] as const;
