import { execSync } from 'node:child_process';
import { TEST_DATABASE_URL } from '../vitest.config.js';

/** Applies migrations to the dedicated test database once per test run. */
export default function setup() {
  execSync('npx prisma migrate deploy', {
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
    stdio: 'pipe',
  });
}
