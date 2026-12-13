import { PrismaClient } from '@prisma/client';
import { clearOperationalData, seedDemoHistory } from './demo-history';

// `npm run db:demo-reset`: the local replacement for the old ops/reset_database_for_demo.py.
// Wipes orders, bills, sessions, requests and reservations, frees every table, signs every staff member off
// shift, refills daily stock, then loads 30 days of demo history. Menu, tables, staff and profile are kept.
const prisma = new PrismaClient();

async function main() {
  const days = Number(process.argv[2] ?? 30);
  if (!Number.isInteger(days) || days < 1 || days > 365) throw new Error('Số ngày phải từ 1 đến 365');
  await clearOperationalData(prisma);
  const r = await seedDemoHistory(prisma, days);
  console.log(`[demo-reset] Đã làm sạch dữ liệu vận hành và nạp ${days} ngày lịch sử: ${r.bills} hóa đơn, ${r.orders} đơn, ${r.reservations} đặt bàn.`);
  console.log('[demo-reset] Tài khoản demo: MGR-001 / EMP-001 / KDS-001 / CSH-001, PIN 123456.');
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
