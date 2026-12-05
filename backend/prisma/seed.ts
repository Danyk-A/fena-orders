import { PrismaClient } from '@prisma/client';
import { seedDatabase } from './seed-lib.js';

const prisma = new PrismaClient();

seedDatabase(prisma)
  .then(({ customers, products }) => console.log(`Seeded ${customers} customers and ${products} products`))
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
