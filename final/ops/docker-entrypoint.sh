#!/bin/sh
# Apply migrations, seed demo data on the first start only, then run the server.
set -e
cd /app/server
npx prisma migrate deploy
if [ ! -f /data/.seeded ]; then
  npx tsx prisma/seed.ts
  if [ "${SEED_DEMO_HISTORY:-true}" = "true" ]; then npx tsx prisma/demo-reset.ts 30; fi
  touch /data/.seeded
fi
exec node dist/index.js
