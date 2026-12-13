import { afterAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma';
import {
  buildReservationCancelledHtml,
  buildReservationConfirmedHtml,
  buildReservationCreatedHtml,
  escapeHtml,
  zoneDisplayName,
  type ReservationMail,
} from '../src/services/email-service';
import { seedDemoHistory } from '../prisma/demo-history';
import { api, bearer, CASHIER, MANAGER } from './helpers';

// Features of the old Spring app that the first port left out (see docs/PORTING.md, section 5).

describe('Actuator (RestaurantOperationalHealthIndicator)', () => {
  it('GET /actuator/health is public and reports live table / session / kitchen counts from the DB', async () => {
    const res = await api().get('/actuator/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('UP');
    const d = res.body.details;
    expect(d.operationalStatus).toBe('RESTAURANT_ONLINE');
    expect(d.totalTables).toBe(await prisma.restaurantTable.count({ where: { isActive: true } }));
    expect(d.activeDiningSessions).toBe(await prisma.diningSession.count({ where: { status: 'ACTIVE' } }));
    expect(d.cookingDishesInKitchen).toBe(await prisma.orderItem.count({ where: { status: { in: ['PENDING', 'COOKING'] } } }));
  });

  it('GET /actuator/info is public; /actuator/metrics needs a manager', async () => {
    expect((await api().get('/actuator/info')).body.app.name).toBe('ROMS');
    expect((await api().get('/actuator/metrics')).status).toBe(401);
    expect((await api().get('/actuator/metrics').set(bearer(CASHIER))).status).toBe(403);
    const ok = await api().get('/actuator/metrics').set(bearer(MANAGER));
    expect(ok.status).toBe(200);
    expect(ok.body.uptimeSeconds).toBeGreaterThanOrEqual(0);
  });
});

describe('API docs (springdoc /v3/api-docs + /swagger-ui.html)', () => {
  it('lists every legacy endpoint with the roles that guard it', async () => {
    const res = await api().get('/v3/api-docs');
    expect(res.status).toBe(200);
    const paths = res.body.paths as Record<string, Record<string, { 'x-roles'?: string[] }>>;
    const ops = Object.values(paths).reduce((n, m) => n + Object.keys(m).length, 0);
    expect(ops).toBeGreaterThanOrEqual(119); // 119 mappings in the old Spring controllers
    expect(paths['/api/admin/reports/summary'].get['x-roles']).toEqual(['MANAGER']);
    expect(paths['/api/admin/menu/items'].post['x-roles']).toEqual(['MANAGER']);
    expect(paths['/api/admin/menu/items'].get['x-roles']).toEqual(['MANAGER', 'WAITER', 'CASHIER']);
    expect(paths['/api/customer/tables/verify-qr'].post['x-roles']).toBeUndefined();
    expect(paths['/api/kitchen/items/{itemId}/status'].patch).toBeDefined();
  });

  it('serves the docs page without loading anything from a CDN', async () => {
    const res = await api().get('/swagger-ui.html');
    expect(res.status).toBe(200);
    expect(res.text).toContain('/v3/api-docs');
    expect(res.text).not.toMatch(/https?:\/\//);
  });
});

describe('Reservation emails (EmailServiceImpl templates)', () => {
  const r: ReservationMail = {
    customerEmail: 'khach@example.com',
    customerName: '<script>x</script>An',
    customerPhone: '0900000001',
    bookingCode: 'RES-20261213-1234',
    reservationTime: new Date('2026-12-20T12:00:00Z'),
    guestCount: 4,
    requestedZone: 'ZONE_2',
    note: 'Sinh nhật',
    items: [
      { quantity: 2, subtotal: 90000, menuItem: { name: 'Gỏi Cuốn Tôm Thịt' } },
      { quantity: 1, subtotal: 65000, menuItem: { name: 'Phở Bò' } },
    ],
  };

  it('created email shows phone, zone, note and the pre-order table with its total', () => {
    const html = buildReservationCreatedHtml(r);
    expect(html).toContain('0900000001');
    expect(html).toContain('Tầng 2 - Ban Công Thoáng Mát');
    expect(html).toContain('Sinh nhật');
    expect(html).toContain('Danh Sách Món Ăn Đặt Trước');
    expect(html).toContain('Gỏi Cuốn Tôm Thịt');
    expect(html).toContain(`${(155000).toLocaleString('vi-VN')}₫`);
  });

  it('escapes guest-typed text', () => {
    const html = buildReservationConfirmedHtml(r, 'T1-01', 'Tầng 1');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(escapeHtml(`"a'&`)).toBe('&quot;a&#39;&amp;');
  });

  it('cancelled email falls back to the old default reason; zone names match the old mapping', () => {
    expect(buildReservationCancelledHtml({ ...r, items: [] }, '  ')).toContain('Quản lý cập nhật theo yêu cầu khách hàng');
    expect(zoneDisplayName('vip')).toBe('Phòng VIP Riêng Tư');
    expect(zoneDisplayName(null)).toBe('Tùy chọn sắp xếp của nhà hàng');
  });
});

describe('Demo history (old SEED_ROMS_DATABASE + reset_database_for_demo.py)', () => {
  let maxSessionId = 0;
  let maxReservationId = 0;
  // Remove only the rows this test added, so other test files see the plain seed.
  afterAll(async () => {
    const sessions = { sessionId: { gt: maxSessionId } };
    await prisma.bill.deleteMany({ where: sessions });
    await prisma.orderItem.deleteMany({ where: { order: sessions } });
    await prisma.order.deleteMany({ where: sessions });
    await prisma.diningSession.deleteMany({ where: { id: { gt: maxSessionId } } });
    await prisma.reservation.deleteMany({ where: { id: { gt: maxReservationId } } });
  });

  it('adds paid bills that the manager report picks up, and past + upcoming reservations', async () => {
    maxSessionId = (await prisma.diningSession.aggregate({ _max: { id: true } }))._max.id ?? 0;
    maxReservationId = (await prisma.reservation.aggregate({ _max: { id: true } }))._max.id ?? 0;
    const billsBefore = await prisma.bill.count({ where: { status: 'PAID' } });
    const result = await seedDemoHistory(prisma, 3);
    expect(result.bills).toBeGreaterThanOrEqual(9);
    expect(await prisma.bill.count({ where: { status: 'PAID' } })).toBe(billsBefore + result.bills);
    expect(result.reservations).toBe(17);

    const bill = await prisma.bill.findFirst({ where: { billCode: { startsWith: 'BILL-' }, paymentMethod: 'CASH' }, orderBy: { id: 'desc' } });
    expect(bill!.finalAmount % 1000).toBe(0); // cash rounded to 1.000đ

    const report = await api().get('/api/admin/reports/summary?timeframe=WEEK').set(bearer(MANAGER));
    expect(report.status).toBe(200);
    const audit = report.body.data.invoiceAudit as { id: number }[];
    const newest = await prisma.bill.findFirst({ where: { status: 'PAID', id: { in: audit.map((a) => a.id) } }, orderBy: { paymentTime: 'desc' } });
    expect(audit[0].id).toBe(newest!.id); // audit list is newest first
    expect(report.body.data.shiftBreakdown[0]).toHaveProperty('billsCount');
    const upcoming = await prisma.reservation.count({ where: { status: { in: ['PENDING', 'CONFIRMED'] }, reservationTime: { gt: new Date() } } });
    expect(upcoming).toBeGreaterThanOrEqual(7);
  });
});
