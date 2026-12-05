import type { Prisma } from '@prisma/client';
import { normalizeEmail } from '../catalog/customers.js';
import type { Deps } from '../deps.js';
import { notFound } from '../errors.js';
import { orderDetailsInclude, toOrderDetails, toOrderSummary } from './dto.js';
import type { OrderInput } from './validation.js';
import { prepareOrder } from './validation.js';

export async function getOrder(deps: Deps, orderId: string) {
  const order = await deps.prisma.order.findUnique({ where: { id: orderId }, include: orderDetailsInclude });
  if (!order) throw notFound('ORDER_NOT_FOUND', 'Order not found.');
  return toOrderDetails(order, deps.now());
}

export interface ListOrdersQuery {
  email?: string;
  limit: number;
  cursor?: string;
}

/** Newest first, cursor-paginated (stable under concurrent inserts, unlike offsets). */
export async function listOrders(deps: Deps, query: ListOrdersQuery) {
  const where: Prisma.OrderWhereInput = query.email ? { customerEmail: normalizeEmail(query.email) } : {};
  const rows = await deps.prisma.order.findMany({
    where,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: query.limit + 1, // one extra row tells whether there is a next page
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    include: { _count: { select: { items: true } } },
  });
  const page = rows.slice(0, query.limit);
  const now = deps.now();
  return {
    items: page.map((o) => toOrderSummary(o, now)),
    nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null,
  };
}

/** Price preview for the checkout page. Same validation as order creation, nothing is stored. */
export async function quoteOrder(deps: Deps, input: OrderInput) {
  const { priced } = await prepareOrder(deps, input);
  return priced;
}
