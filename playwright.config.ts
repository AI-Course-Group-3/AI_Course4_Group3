import { defineConfig, devices } from '@playwright/test';

// E2E uses its own database (server/prisma/e2e.db), never dev.db.
const E2E_DATABASE_URL = 'file:./e2e.db';

export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    // Apply migrations + seed to e2e.db, then start server (3000) and client (5173).
    command: 'npm run db:e2e -w server && npm run dev',
    url: 'http://localhost:5173',
    // Stop `npm run dev` first: reusing it would run E2E against dev.db.
    reuseExistingServer: false,
    timeout: 120_000,
    env: { DATABASE_URL: E2E_DATABASE_URL },
  },
});
