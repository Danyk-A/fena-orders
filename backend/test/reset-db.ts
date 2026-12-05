import type { PrismaClient } from '@prisma/client';
import { seedDatabase } from '../prisma/seed-lib.js';

/** Order matters only for readability; CASCADE handles foreign keys. */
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

/** Wipes all application data and loads the seed again. Used by integration and e2e tests. */
export async function resetDatabase(prisma: PrismaClient) {
  await prisma.$executeRawUnsafe(`TRUNCATE ${APP_TABLES.join(', ')} CASCADE`);
  await seedDatabase(prisma);
}
