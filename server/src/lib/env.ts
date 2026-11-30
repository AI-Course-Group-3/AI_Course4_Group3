// Loads the repo-root .env (cwd is server/ when started through npm workspaces).
// Import this module first so variables exist before Prisma is created.
try {
  process.loadEnvFile('../.env');
} catch {
  // .env is optional: defaults are used when it does not exist
}
