import { execSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import path from 'node:path';

// Build a fresh throwaway SQLite file (prisma/test.db) for the test run: delete the old test file,
// apply the migrations with `migrate deploy`, then load the demo seed. dev.db is never touched.
export default function setup() {
  const testDb = path.resolve(__dirname, '../prisma/test.db');
  for (const f of [testDb, `${testDb}-journal`]) rmSync(f, { force: true });
  const env = { ...process.env, DATABASE_URL: 'file:./test.db' };
  execSync('npx prisma migrate deploy', { env, stdio: 'pipe' });
  execSync('npx tsx prisma/seed.ts', { env, stdio: 'pipe' });
}
