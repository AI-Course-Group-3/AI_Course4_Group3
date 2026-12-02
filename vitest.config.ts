import { defineConfig } from 'vitest/config';

// One `npm test` runs both workspaces; each project has its own vitest.config.ts.
export default defineConfig({
  test: {
    projects: ['server', 'client'],
    // Server test files share one SQLite file; this option only works here, not per project.
    fileParallelism: false,
  },
});
