/**
 * Loads the "existing" customers and products, given in the shape described in the assessment
 * (nested priceList / discountCoupons), into the relational schema.
 *
 * Idempotent: master data is upserted, so it can run on every deploy. Runtime state
 * (stock levels, order counters, coupon redemptions) is only set when a row is first created.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Category, Country, Currency, PrismaClient } from '@prisma/client';

interface SeedCoupon {
  code: string;
  expired: boolean;
  discountPercentage: number;
  category: Category | null;
}
export interface SeedCustomer {
  id: string;
  name: string;
  email: string;
  deliveryCountry: Country;
  orderCurrency: Currency;
  completedOrdersCount: number;
  abandonedOrdersCount: number;
  discountCoupons: SeedCoupon[];
}
export interface SeedProduct {
  id: string;
  name: string;
  shortDescription: string;
  inStock: number;
  allowSellingWhenOutOfStock: boolean;
  category: Category | null;
  priceList: { gbpMinor?: number; eurMinor?: number };
}
export interface SeedData {
  customers: SeedCustomer[];
  products: SeedProduct[];
}

export function loadSeedData(): SeedData {
  // seed-data.json sits next to this file in the source tree (prisma/), and is resolved from
  // the backend root when running the compiled version in dist/prisma/.
  const candidates = [new URL('./seed-data.json', import.meta.url), new URL('../../prisma/seed-data.json', import.meta.url)];
  for (const url of candidates) {
    try {
      return JSON.parse(readFileSync(fileURLToPath(url), 'utf8')) as SeedData;
    } catch {
      /* try next */
    }
  }
  throw new Error('seed-data.json not found');
}

export async function seedDatabase(prisma: PrismaClient, data: SeedData = loadSeedData()) {
  for (const c of data.customers) {
    const master = {
      name: c.name,
      email: c.email.trim().toLowerCase(),
      deliveryCountry: c.deliveryCountry,
      orderCurrency: c.orderCurrency,
    };
    await prisma.customer.upsert({
      where: { id: c.id },
      update: master,
      create: { id: c.id, ...master, completedOrdersCount: c.completedOrdersCount, abandonedOrdersCount: c.abandonedOrdersCount },
    });
    for (const k of c.discountCoupons) {
      const fields = { expired: k.expired, discountPercentage: k.discountPercentage, category: k.category };
      await prisma.discountCoupon.upsert({
        where: { customerId_code: { customerId: c.id, code: k.code } },
        update: fields,
        create: { customerId: c.id, code: k.code, ...fields },
      });
    }
  }

  for (const p of data.products) {
    const master = {
      name: p.name,
      shortDescription: p.shortDescription,
      allowSellingWhenOutOfStock: p.allowSellingWhenOutOfStock,
      category: p.category,
      priceGbpMinor: p.priceList.gbpMinor ?? null,
      priceEurMinor: p.priceList.eurMinor ?? null,
    };
    await prisma.product.upsert({
      where: { id: p.id },
      update: master,
      create: { id: p.id, ...master, inStock: p.inStock },
    });
  }

  return { customers: data.customers.length, products: data.products.length };
}

/** Every application table. CASCADE handles foreign keys; the queue's own schema is left alone. */
const APP_TABLES = [
  'order_events',
  'notifications',
  'refunds',
  'payment_attempts',
  'order_items',
  'orders',
  'discount_coupons',
  'products',
  'customers',
];

/**
 * Wipes all application data and loads the seed again: the demo starts fresh, and tests start
 * from a known state. Jobs still queued for deleted rows are harmless: every handler skips
 * rows that no longer exist.
 */
export async function resetDatabase(prisma: PrismaClient) {
  await prisma.$executeRawUnsafe(`TRUNCATE ${APP_TABLES.join(', ')} CASCADE`);
  return seedDatabase(prisma);
}
