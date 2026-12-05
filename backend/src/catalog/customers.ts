/** Read access to customers (owned by the Customers module; the Orders module only reads them). */
import type { Prisma } from '@prisma/client';
import type { Deps } from '../deps.js';
import { notFound } from '../errors.js';

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

const withCoupons = { discountCoupons: { orderBy: { code: 'asc' } } } satisfies Prisma.CustomerInclude;
export type CustomerWithCoupons = Prisma.CustomerGetPayload<{ include: typeof withCoupons }>;

export function findCustomerByEmail(deps: Deps, email: string): Promise<CustomerWithCoupons | null> {
  return deps.prisma.customer.findUnique({ where: { email: normalizeEmail(email) }, include: withCoupons });
}

export const CUSTOMER_NOT_FOUND_MESSAGE = 'No customer is registered with this e-mail address.';
export const customerNotFound = () => notFound('CUSTOMER_NOT_FOUND', CUSTOMER_NOT_FOUND_MESSAGE);

export function toCustomerDto(customer: CustomerWithCoupons) {
  return {
    id: customer.id,
    name: customer.name,
    email: customer.email,
    deliveryCountry: customer.deliveryCountry,
    orderCurrency: customer.orderCurrency,
    completedOrdersCount: customer.completedOrdersCount,
    abandonedOrdersCount: customer.abandonedOrdersCount,
    discountCoupons: customer.discountCoupons.map((c) => ({
      code: c.code,
      discountPercentage: Number(c.discountPercentage),
      category: c.category,
      expired: c.expired,
      used: c.redeemedByOrderId !== null,
    })),
  };
}
