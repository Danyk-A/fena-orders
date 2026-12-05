import { defineConfig } from 'vitest/config';

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://fena:fena@localhost:5432/fena_test';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    globalSetup: ['test/global-setup.ts'],
    env: { DATABASE_URL: TEST_DATABASE_URL },
    // Integration tests share one database and reset it between tests, so files run serially.
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
