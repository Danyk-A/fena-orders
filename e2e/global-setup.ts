import { execSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';
import { resetDatabase } from '../backend/prisma/seed-lib';
import { E2E_DATABASE_URL } from './env';

/** Fresh e2e database for every run: migrate, wipe, seed. */
export default async function globalSetup() {
  execSync('npx prisma migrate deploy', { cwd: 'backend', env: { ...process.env, DATABASE_URL: E2E_DATABASE_URL }, stdio: 'pipe' });

  const prisma = new PrismaClient({ datasourceUrl: E2E_DATABASE_URL });
  await resetDatabase(prisma);
  await prisma.$disconnect();
}
