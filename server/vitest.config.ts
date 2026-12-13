import { defineConfig } from 'vitest/config';
import { TEST_DATABASE_URL } from './tests/test-database-url';

export default defineConfig({
  test: {
    name: 'server',
    include: ['tests/**/*.test.ts'],
    // Never the dev database: tests delete every row before each test.
    env: { DATABASE_URL: TEST_DATABASE_URL },
    globalSetup: ['tests/global-setup.ts'],
    setupFiles: ['tests/setup.ts'],
    // All files share one SQLite file, so run them one after another.
    fileParallelism: false,
  },
});
