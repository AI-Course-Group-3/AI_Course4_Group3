import { defineConfig } from 'vitest/config';

// Tests use their own SQLite file (prisma/test.db), created fresh by tests/global-setup.ts.
// The JWT secret below is a throwaway value for tests only.
export default defineConfig({
  test: {
    environment: 'node',
    globalSetup: ['tests/global-setup.ts'],
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 60_000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: 'file:./test.db',
      JWT_SECRET: 'test-only-secret-not-for-production',
      UPLOAD_DIR: 'tests/.uploads',
    },
  },
});
