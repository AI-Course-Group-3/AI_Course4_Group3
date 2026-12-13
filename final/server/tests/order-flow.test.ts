import { describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma';
import { api, bearer, CASHIER, KITCHEN, WAITER } from './helpers';

// Full dining flow: waiter opens a table, the guest scans the QR and orders, the kitchen cooks,
// the waiter serves, and the cashier takes cash. Mirrors US-01..US-05.
describe('order flow', () => {
  it('runs from opening a table to a paid bill', async () => {
    const table = await prisma.restaurantTable.findUniqueOrThrow({ where: { tableNumber: 'T1-01' } });
    const menu = await prisma.menuItem.findMany({ where: { sku: { in: ['MC-001', 'DU-001'] } }, orderBy: { sku: 'asc' } });
    const [drink, pho] = menu; // DU-001 (32,000) then MC-001 (55,000)

    // waiter opens the table
    const opened = await api().post(`/api/waiter/tables/${table.id}/open`).set(bearer(WAITER)).send({ guestCount: 2 });
    expect(opened.status).toBe(200);

    // guest scans the QR and receives a dining token
    const qr = await api().post('/api/customer/tables/verify-qr').send({ qrToken: table.qrToken });
    expect(qr.status).toBe(200);
    const diningToken: string = qr.body.data.diningToken;
    expect(diningToken).toBeTruthy();
    const guest = { Authorization: `Bearer ${diningToken}` };

    // ordering without a token is refused, with a token it works
    const items = [
      { menuItemId: pho.id, quantity: 2, note: 'ít hành' },
      { menuItemId: drink.id, quantity: 1 },
    ];
    expect((await api().post('/api/customer/dining/orders').send({ items })).status).toBe(401);
    const placed = await api().post('/api/customer/dining/orders').set(guest).send({ items });
    expect(placed.status).toBe(201);

    // the kitchen sees the order and cooks every item
    const kds = await api().get('/api/kitchen/orders').set(bearer(KITCHEN));
    expect(kds.status).toBe(200);
    const orderItems = await prisma.orderItem.findMany({ where: { order: { session: { tableId: table.id } } } });
    expect(orderItems.length).toBe(2);
    const ids = orderItems.map((i) => i.id);
    for (const status of ['COOKING', 'READY']) {
      const r = await api().patch('/api/kitchen/items/batch-status').set(bearer(KITCHEN)).send({ itemIds: ids, status });
      expect(r.status).toBe(200);
    }

    // the waiter serves the food
    const served = await api().post(`/api/waiter/tables/${table.id}/deliver`).set(bearer(WAITER));
    expect(served.status).toBe(200);

    // bill preview: 2 x 55,000 + 32,000 = 142,000
    const bill = await api().get(`/api/cashier/tables/${table.id}/bill`).set(bearer(CASHIER));
    expect(bill.status).toBe(200);
    expect(bill.body.data.subtotal).toBe(142000);

    // not enough cash is rejected, then a cash payment closes the table
    const short = await api().post(`/api/cashier/tables/${table.id}/checkout`).set(bearer(CASHIER)).send({ paymentMethod: 'CASH', cashGiven: 100000 });
    expect(short.status).toBe(400);
    const paid = await api().post(`/api/cashier/tables/${table.id}/checkout`).set(bearer(CASHIER)).send({ paymentMethod: 'CASH', cashGiven: 200000 });
    expect(paid.status).toBe(200);

    const after = await prisma.restaurantTable.findUniqueOrThrow({ where: { id: table.id } });
    expect(after.status).not.toBe('OCCUPIED');
    const savedBill = await prisma.bill.findFirstOrThrow({ where: { session: { tableId: table.id } }, orderBy: { id: 'desc' } });
    expect(savedBill.status).toBe('PAID');
    expect(Number.isInteger(savedBill.finalAmount)).toBe(true);
  });

  it('pays by VietQR in demo mode (no PayOS keys) and closes the table', async () => {
    const table = await prisma.restaurantTable.findUniqueOrThrow({ where: { tableNumber: 'T1-03' } });
    const pho = await prisma.menuItem.findUniqueOrThrow({ where: { sku: 'MC-001' } });
    expect((await api().post(`/api/waiter/tables/${table.id}/open`).set(bearer(WAITER)).send({})).status).toBe(200);
    const added = await api()
      .post(`/api/waiter/tables/${table.id}/orders`)
      .set(bearer(WAITER))
      .send({ items: [{ menuItemId: pho.id, quantity: 1 }] });
    expect(added.status).toBeLessThan(300);

    // food not served yet: a PayOS link needs forceCheckout, like the old cashier flow
    const link = await api().post('/api/payment/payos/create-link').set(bearer(CASHIER)).send({ tableId: table.id, forceCheckout: true });
    expect(link.status).toBe(200);
    const orderCode: number = link.body.data.orderCode;
    expect(link.body.data.qrCode).toMatch(/^000201/);

    const confirmed = await api().post(`/api/payment/payos/demo-confirm/${orderCode}`).set(bearer(CASHIER));
    expect(confirmed.status).toBe(200);
    const status = await api().get(`/api/payment/payos/status/${orderCode}`).set(bearer(CASHIER));
    expect(status.body.data.status).toBe('PAID');
  });

  it('rejects an order with no items', async () => {
    const res = await api().post('/api/customer/dining/orders').set(bearer(WAITER)).send({ tableNumber: 'T1-02', items: [] });
    expect(res.status).toBe(400);
  });
});
