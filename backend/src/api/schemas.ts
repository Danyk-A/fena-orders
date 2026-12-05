/** Request validation schemas: the single place that defines what the API accepts. */
import { z } from 'zod';

export const MAX_ITEMS_PER_ORDER = 50;
export const MAX_QUANTITY_PER_ITEM = 99;
export const MAX_PAGE_SIZE = 100;

export const emailSchema = z.string().trim().email().max(254);

export const orderInputSchema = z.object({
  email: emailSchema,
  items: z
    .array(z.object({ productId: z.string().min(1).max(100), quantity: z.number().int().min(1).max(MAX_QUANTITY_PER_ITEM) }))
    .min(1, 'Add at least one product')
    .max(MAX_ITEMS_PER_ORDER),
  couponCode: z.string().trim().max(50).nullish(),
  /** The total the customer saw. If prices changed since, the order is rejected instead of charging a different amount. */
  expectedTotalMinor: z.number().int().min(0).optional(),
});

export const idParamSchema = z.object({ id: z.string().uuid() });

export const paymentBodySchema = z.object({ outcome: z.enum(['success', 'failure']) });

export const listOrdersQuerySchema = z.object({
  email: emailSchema.optional(),
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
  cursor: z.string().uuid().optional(),
});

export const productsQuerySchema = z.object({ currency: z.enum(['GBP', 'EUR']).optional() });

export const customerLookupQuerySchema = z.object({ email: emailSchema });

export const limitQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(50) });

/** Optional `Idempotency-Key` header: lets clients retry POSTs safely. */
export function idempotencyKey(headers: Record<string, unknown>): string | undefined {
  const key = headers['idempotency-key'];
  return typeof key === 'string' && key.length > 0 && key.length <= 200 ? key : undefined;
}
