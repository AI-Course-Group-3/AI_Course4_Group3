// US-05 acceptance tests, written BEFORE the code (test-first, as in Lab 04).
// Drafted by the agent (Claude Code) for Lab 05 Feature 4; the team reviews them in the PR.
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { createMenuItem, createTable } from './helpers';

/** Sends one batch from a table: [[menuItemId, quantity], ...]. */
async function sendBatch(tableNumber: number, lines: Array<[number, number]>) {
  const res = await request(app)
    .post(`/api/tables/${tableNumber}/orders`)
    .send({ items: lines.map(([menuItemId, quantity]) => ({ menuItemId, quantity })) });
  expect(res.status).toBe(201);
  return res.body;
}

/** Table with 3 items: 2 × 45000 and 1 × 30000 (PRD US-05 AC1). */
async function tableWithThreeItems(tableNumber: number) {
  await createTable(tableNumber);
  const pho = await createMenuItem({ name: 'Phở bò', price: 45000 });
  const tea = await createMenuItem({ name: 'Trà đá chanh', price: 30000 });
  await sendBatch(tableNumber, [
    [pho.id, 2],
    [tea.id, 1],
  ]);
  return { pho, tea };
}

function openBill(tableNumber: unknown) {
  return request(app).post('/api/bills').send({ tableNumber });
}

function pay(billId: number | string, paymentMethod: unknown) {
  return request(app).post(`/api/bills/${billId}/payment`).send({ paymentMethod });
}

describe('US-05 Cashier closes a table', () => {
  it('US-05 AC1: a table with 2 × 45000 and 1 × 30000 has a bill total of 120000', async () => {
    await tableWithThreeItems(5);

    const res = await openBill(5);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ tableNumber: 5, status: 'OPEN', total: 120000 });
    expect(res.body.lines).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'Phở bò', quantity: 2, unitPrice: 45000, lineTotal: 90000 }),
        expect.objectContaining({ name: 'Trà đá chanh', quantity: 1, unitPrice: 30000, lineTotal: 30000 }),
      ]),
    );
    const bill = await prisma.bill.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(bill).toMatchObject({ total: 120000, status: 'OPEN', paymentMethod: null, paidAt: null });
  });

  it('US-05 AC1: the bill adds up every batch of the table and nothing from other tables', async () => {
    const { pho, tea } = await tableWithThreeItems(5);
    await sendBatch(5, [[tea.id, 2]]); // batch 2 at table 5: +60000
    await createTable(6);
    await sendBatch(6, [[pho.id, 3]]); // another table, must not be billed to table 5

    const res = await openBill(5);

    expect(res.body.total).toBe(180000);
    expect(res.body.lines).toHaveLength(3);
  });

  it('US-05 AC1: opening the bill twice returns the same OPEN bill (no duplicate row)', async () => {
    await tableWithThreeItems(5);

    const first = await openBill(5);
    const second = await openBill(5);

    expect(second.status).toBe(200);
    expect(second.body.id).toBe(first.body.id);
    expect(await prisma.bill.count()).toBe(1);
  });

  it('US-05 AC1: GET /api/bills/:id returns the bill with its lines', async () => {
    await tableWithThreeItems(5);
    const opened = await openBill(5);

    const res = await request(app).get(`/api/bills/${opened.body.id}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: opened.body.id, tableNumber: 5, total: 120000 });
    expect(res.body.lines).toHaveLength(2);
  });

  it.each(['CASH', 'CARD'])(
    'US-05 AC2: paying by %s makes the bill PAID and the table FREE',
    async (paymentMethod) => {
      await tableWithThreeItems(5);
      const opened = await openBill(5);

      const res = await pay(opened.body.id, paymentMethod);

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ status: 'PAID', paymentMethod, total: 120000 });
      const bill = await prisma.bill.findUniqueOrThrow({ where: { id: opened.body.id } });
      expect(bill.status).toBe('PAID');
      expect(bill.paymentMethod).toBe(paymentMethod);
      expect(bill.paidAt).not.toBeNull();
      const table = await prisma.diningTable.findUniqueOrThrow({ where: { number: 5 } });
      expect(table.status).toBe('FREE');
    },
  );

  it('US-05 AC2: after payment the batches are closed and linked to the bill, so the next guests start empty', async () => {
    await tableWithThreeItems(5);
    const opened = await openBill(5);

    await pay(opened.body.id, 'CASH');

    const orders = await prisma.order.findMany({ where: { table: { number: 5 } } });
    expect(orders.every((o) => o.status === 'CLOSED' && o.billId === opened.body.id)).toBe(true);
    const tracking = await request(app).get('/api/tables/5/orders');
    expect(tracking.body).toEqual([]);
  });

  it('US-05 AC2: a new guest at the freed table gets a new bill with only the new items', async () => {
    const { tea } = await tableWithThreeItems(5);
    const first = await openBill(5);
    await pay(first.body.id, 'CASH');

    await sendBatch(5, [[tea.id, 1]]);
    const second = await openBill(5);

    expect(second.body.id).not.toBe(first.body.id);
    expect(second.body.total).toBe(30000);
    expect((await prisma.bill.findUniqueOrThrow({ where: { id: first.body.id } })).total).toBe(120000);
  });

  it('US-05 AC3: confirming payment of a PAID bill returns 400 and records no second payment', async () => {
    await tableWithThreeItems(5);
    const opened = await openBill(5);
    await pay(opened.body.id, 'CASH');
    const before = await prisma.bill.findUniqueOrThrow({ where: { id: opened.body.id } });

    const res = await pay(opened.body.id, 'CARD');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: expect.any(String) });
    const after = await prisma.bill.findUniqueOrThrow({ where: { id: opened.body.id } });
    expect(after).toEqual(before); // still CASH, same paidAt
    expect(await prisma.bill.count()).toBe(1);
  });

  it('US-05 AC2: if the guest orders more after the bill was shown, payment is refused (400) until the bill is reopened', async () => {
    const { tea } = await tableWithThreeItems(5);
    const shown = await openBill(5); // cashier sees 120000
    await sendBatch(5, [[tea.id, 1]]); // guest adds 30000 before the cashier confirms

    const refused = await pay(shown.body.id, 'CASH');

    expect(refused.status).toBe(400);
    expect(refused.body.error).toMatch(/reopen/i);
    expect((await prisma.bill.findUniqueOrThrow({ where: { id: shown.body.id } })).status).toBe('OPEN');
    expect((await prisma.diningTable.findUniqueOrThrow({ where: { number: 5 } })).status).toBe('OCCUPIED');

    const reopened = await openBill(5);
    expect(reopened.body).toMatchObject({ id: shown.body.id, total: 150000 });
    const paid = await pay(shown.body.id, 'CASH');
    expect(paid.body).toMatchObject({ status: 'PAID', total: 150000 });
  });

  it('an unknown payment method returns 400 and the bill stays OPEN', async () => {
    await tableWithThreeItems(5);
    const opened = await openBill(5);

    const res = await pay(opened.body.id, 'BITCOIN');

    expect(res.status).toBe(400);
    expect(res.body.error).toEqual(expect.any(String));
    expect((await prisma.bill.findUniqueOrThrow({ where: { id: opened.body.id } })).status).toBe('OPEN');
    expect((await prisma.diningTable.findUniqueOrThrow({ where: { number: 5 } })).status).toBe('OCCUPIED');
  });

  it('a table with nothing ordered cannot open a bill (400) and no bill is saved', async () => {
    await createTable(3);

    const res = await openBill(3);

    expect(res.status).toBe(400);
    expect(res.body.error).toEqual(expect.any(String));
    expect(await prisma.bill.count()).toBe(0);
  });

  it('unknown table → 404, unknown bill → 404, invalid ids → 400', async () => {
    expect((await openBill(99)).status).toBe(404);
    expect((await openBill('abc')).status).toBe(400);
    expect((await request(app).get('/api/bills/999999')).status).toBe(404);
    expect((await pay(999999, 'CASH')).status).toBe(404);
    expect((await pay('abc', 'CASH')).status).toBe(400);
  });

  it('GET /api/tables?status=OCCUPIED lists only occupied tables; an empty status means no filter', async () => {
    await tableWithThreeItems(5);
    await createTable(2);

    const occupied = await request(app).get('/api/tables?status=OCCUPIED');
    const all = await request(app).get('/api/tables?status=');

    expect(occupied.status).toBe(200);
    expect(occupied.body.map((t: { number: number }) => t.number)).toEqual([5]);
    expect(all.body.map((t: { number: number }) => t.number)).toEqual([2, 5]);
    expect((await request(app).get('/api/tables?status=BUSY')).status).toBe(400);
  });
});
