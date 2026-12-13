import { execSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import path from 'node:path';
import { TEST_DATABASE_URL } from './test-database-url';

// Runs once before all server tests: recreate test.db from the migrations.
export default function setup() {
  if (!TEST_DATABASE_URL.endsWith('test.db')) {
    throw new Error(`Refusing to reset ${TEST_DATABASE_URL}: tests must use test.db`);
  }
  const prismaDir = path.resolve(__dirname, '../prisma');
  for (const file of ['test.db', 'test.db-journal']) {
    rmSync(path.join(prismaDir, file), { force: true });
  }
  execSync('npx prisma migrate deploy', {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
    stdio: 'pipe',
  });
}
