/** `npm run db:reset`: back to the seed data (all orders deleted, stock and coupons restored). */
import { PrismaClient } from '@prisma/client';
import { resetDatabase } from './seed-lib.js';

const prisma = new PrismaClient();

resetDatabase(prisma)
  .then(({ customers, products }) => console.log(`Database reset: ${customers} customers and ${products} products, no orders`))
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
