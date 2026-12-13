import type { PrismaClient } from '@prisma/client';

// Demo history for the reports, invoice audit and reservation screens. The old project loaded the same
// kind of data with SEED_ROMS_DATABASE_14112026.sql (≈130 paid bills, 17 reservations) through
// ops/reset_database_for_demo.py. Here it is generated with a fixed random seed, so every run gives
// the same numbers. Guest names, phones and emails are made up (example.com).

const VN_OFFSET_H = 7;

/** Deterministic PRNG (mulberry32), so demo numbers are stable between runs. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** UTC instant for a Vietnam wall-clock time `daysAgo` days before today (VN). */
function vnTime(now: Date, daysAgo: number, hour: number, minute: number) {
  const vnNow = new Date(now.getTime() + VN_OFFSET_H * 3600_000);
  return new Date(Date.UTC(vnNow.getUTCFullYear(), vnNow.getUTCMonth(), vnNow.getUTCDate() - daysAgo, hour - VN_OFFSET_H, minute));
}

const ymd = (d: Date) => new Date(d.getTime() + VN_OFFSET_H * 3600_000).toISOString().slice(0, 10).replace(/-/g, '');

const GUESTS = ['Nguyễn Văn An', 'Trần Thị Bình', 'Lê Hoàng Cường', 'Phạm Thu Dung', 'Hoàng Minh Em', 'Vũ Thị Giang', 'Đặng Quốc Huy', 'Bùi Lan Khanh', 'Đỗ Thành Long', 'Ngô Mỹ Linh'];

export type DemoHistoryResult = { bills: number; orders: number; reservations: number };

/** Delete every transactional row (bills, orders, sessions, requests, reservations) and reset tables, staff and stock. */
export async function clearOperationalData(prisma: PrismaClient) {
  await prisma.$transaction([
    prisma.bill.deleteMany(),
    prisma.orderItem.deleteMany(),
    prisma.order.deleteMany(),
    prisma.serviceRequest.deleteMany(),
    prisma.diningSession.deleteMany(),
    prisma.reservationItem.deleteMany(),
    prisma.reservation.deleteMany(),
    prisma.restaurantTable.updateMany({ data: { status: 'AVAILABLE', blockedReason: null, reservationInfo: null, reservedTime: null } }),
    prisma.staff.updateMany({ data: { isOnShift: false, failedPinAttempts: 0 } }),
  ]);
  const stocked = await prisma.menuItem.findMany({ where: { dailyStock: { not: null } } });
  for (const m of stocked) await prisma.menuItem.update({ where: { id: m.id }, data: { remainingStock: m.dailyStock, isAvailable: true } });
}

/** Generate `days` days of paid dining sessions plus past and upcoming reservations. Needs the base seed (menu, tables, staff). */
export async function seedDemoHistory(prisma: PrismaClient, days = 30, now = new Date()): Promise<DemoHistoryResult> {
  const rand = rng(20261114);
  const pick = <T>(list: T[]) => list[Math.floor(rand() * list.length)];
  const between = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));

  const menu = await prisma.menuItem.findMany({ where: { isActive: true } });
  const tables = await prisma.restaurantTable.findMany({ where: { isActive: true } });
  const cashier = await prisma.staff.findFirst({ where: { role: 'CASHIER' } });
  const waiter = await prisma.staff.findFirst({ where: { role: 'WAITER' } });
  if (menu.length === 0 || tables.length === 0) throw new Error('Chưa có thực đơn / bàn. Hãy chạy `npm run db:seed` trước.');

  // Busy slots (VN time) weighted towards lunch and dinner, like the old demo data.
  const SLOTS: [number, number][] = [
    [10, 30], [11, 15], [11, 45], [12, 10], [12, 40], [13, 20], [15, 30], [17, 30], [18, 10], [18, 45], [19, 20], [19, 50], [20, 30], [21, 15],
  ];
  const METHODS = ['CASH', 'CASH', 'CASH', 'CASH', 'CASH', 'BANK_TRANSFER', 'BANK_TRANSFER', 'BANK_TRANSFER', 'CARD', 'CARD'];

  let bills = 0;
  let orders = 0;
  for (let d = days; d >= 1; d--) {
    const sessionsToday = between(3, 7);
    for (let s = 0; s < sessionsToday; s++) {
      const [h, m] = pick(SLOTS);
      const start = vnTime(now, d, h, m + between(0, 9));
      const end = new Date(start.getTime() + between(35, 95) * 60_000);
      const table = pick(tables);
      const session = await prisma.diningSession.create({
        data: {
          tableId: table.id,
          sessionToken: `demo-${ymd(start)}-${d}-${s}-${between(1000, 9999)}`,
          status: 'COMPLETED',
          guestCount: between(1, Math.max(1, table.capacity)),
          startTime: start,
          endTime: end,
        },
      });
      let subtotal = 0;
      const orderCount = between(1, 2);
      for (let o = 0; o < orderCount; o++) {
        const lines = Array.from({ length: between(2, 5) }, () => {
          const item = pick(menu);
          const quantity = between(1, 3);
          return { menuItemId: item.id, quantity, unitPrice: item.price, subtotal: item.price * quantity, status: 'SERVED' };
        });
        const total = lines.reduce((sum, l) => sum + l.subtotal, 0);
        subtotal += total;
        await prisma.order.create({
          data: {
            sessionId: session.id,
            staffId: o === 0 && rand() < 0.4 ? (waiter?.id ?? null) : null,
            orderCode: `ORD-${table.tableNumber}-${ymd(start)}-${session.id}-${o + 1}`,
            totalAmount: total,
            status: 'SERVED',
            orderTime: new Date(start.getTime() + o * 20 * 60_000),
            items: { create: lines },
          },
        });
        orders++;
      }
      const method = pick(METHODS);
      // Cash is rounded to 1.000đ like the real checkout.
      const finalAmount = method === 'CASH' ? Math.round(subtotal / 1000) * 1000 : subtotal;
      await prisma.bill.create({
        data: {
          sessionId: session.id,
          cashierId: cashier?.id ?? null,
          billCode: `BILL-${ymd(start)}-${String(session.id).padStart(5, '0')}`,
          subtotal,
          finalAmount,
          paymentMethod: method,
          status: 'PAID',
          paymentTime: end,
        },
      });
      bills++;
    }
  }

  // Reservations: finished and cancelled ones in the past, pending and confirmed ones ahead.
  const plan: { daysAgo: number; status: string }[] = [
    ...[12, 10, 8, 6, 5, 3, 2].map((daysAgo) => ({ daysAgo, status: 'COMPLETED' })),
    ...[9, 4, 1].map((daysAgo) => ({ daysAgo, status: 'CANCELLED' })),
    ...[-2, -3, -5].map((daysAgo) => ({ daysAgo, status: 'CONFIRMED' })),
    ...[-1, -2, -4, -6].map((daysAgo) => ({ daysAgo, status: 'PENDING' })),
  ];
  const zones = ['ZONE_1', 'ZONE_2', 'VIP'];
  let reservations = 0;
  for (const [i, p] of plan.entries()) {
    const when = vnTime(now, p.daysAgo, pick([11, 12, 18, 19]), pick([0, 30]));
    const guest = GUESTS[i % GUESTS.length];
    const zone = pick(zones);
    const table = p.status === 'CONFIRMED' || p.status === 'COMPLETED' ? (tables.find((t) => t.zone === zone) ?? pick(tables)) : null;
    const preOrder = rand() < 0.5 ? [pick(menu), pick(menu)].filter((v, idx, arr) => arr.findIndex((x) => x.id === v.id) === idx) : [];
    await prisma.reservation.create({
      data: {
        bookingCode: `RES-${ymd(when)}-${String(1000 + i)}`,
        tableId: table?.id ?? null,
        requestedZone: zone,
        customerName: guest,
        customerPhone: `0900${String(100000 + i).slice(-6)}`,
        customerEmail: `khach${i + 1}@example.com`,
        guestCount: between(2, 8),
        reservationTime: when,
        status: p.status,
        note: rand() < 0.3 ? 'Sinh nhật, xin bàn yên tĩnh' : null,
        cancelReason: p.status === 'CANCELLED' ? 'Khách báo bận đột xuất' : null,
        items: { create: preOrder.map((m) => ({ menuItemId: m.id, quantity: 1, unitPrice: m.price, subtotal: m.price })) },
      },
    });
    reservations++;
  }
  return { bills, orders, reservations };
}
