// US-04 acceptance tests, written BEFORE the code (Lab 04 Part B, test-first).
// Drafted by the agent (Claude Code) at the team's request and reviewed by the team.
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { createMenuItem, createTable } from './helpers';

/** Sends one batch from the table and returns its single order item id. */
async function sendItem(tableNumber: number, name: string, price: number, quantity = 1) {
  await prisma.diningTable.upsert({ where: { number: tableNumber }, update: {}, create: { number: tableNumber } });
  const menuItem = await createMenuItem({ name, price });
  const res = await request(app)
    .post(`/api/tables/${tableNumber}/orders`)
    .send({ items: [{ menuItemId: menuItem.id, quantity }] });
  expect(res.status).toBe(201);
  return res.body.items[0].id as number;
}

/** Puts an item straight into a status, as if the earlier steps had happened. */
async function forceStatus(id: number, status: string) {
  await prisma.orderItem.update({ where: { id }, data: { status } });
}

function setStatus(id: number, status: string) {
  return request(app).patch(`/api/order-items/${id}/status`).send({ status });
}

async function statusInDb(id: number) {
  return (await prisma.orderItem.findUniqueOrThrow({ where: { id } })).status;
}

describe('US-04 Waiter serves items', () => {
  it('US-04 AC1: READY items are listed with their table number, other statuses are not', async () => {
    const ready9 = await sendItem(9, 'Bò kho', 75000, 2);
    const ready2 = await sendItem(2, 'Hủ tiếu Nam Vang', 65000);
    const cooking = await sendItem(2, 'Bánh canh cua', 70000);
    await forceStatus(ready9, 'READY');
    await forceStatus(ready2, 'READY');
    await forceStatus(cooking, 'COOKING');

    const res = await request(app).get('/api/order-items?status=READY');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject([
      { id: ready9, tableNumber: 9, quantity: 2, status: 'READY', menuItem: { name: 'Bò kho' } },
      { id: ready2, tableNumber: 2, quantity: 1, status: 'READY', menuItem: { name: 'Hủ tiếu Nam Vang' } },
    ]);
  });

  it('US-04 AC2: pressing Served moves READY to SERVED and it is stored', async () => {
    const id = await sendItem(4, 'Cháo lòng', 40000);
    await forceStatus(id, 'READY');

    const res = await setStatus(id, 'SERVED');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id, status: 'SERVED' });
    expect(await statusInDb(id)).toBe('SERVED');
  });

  it('US-04 AC2: the guest tracking data shows the item as SERVED', async () => {
    const id = await sendItem(6, 'Bánh cuốn', 35000);
    await forceStatus(id, 'READY');

    await setStatus(id, 'SERVED');
    const res = await request(app).get('/api/tables/6/orders');

    expect(res.status).toBe(200);
    expect(res.body[0].items).toMatchObject([{ id, status: 'SERVED' }]);
  });

  it('US-04 AC2: a served item leaves the waiter list', async () => {
    const served = await sendItem(1, 'Xôi gà', 30000);
    const stillReady = await sendItem(1, 'Sữa đậu nành', 15000);
    await forceStatus(served, 'READY');
    await forceStatus(stillReady, 'READY');

    await setStatus(served, 'SERVED');
    const res = await request(app).get('/api/order-items?status=READY');

    expect(res.body.map((item: { id: number }) => item.id)).toEqual([stillReady]);
  });

  it.each(['PENDING', 'COOKING'])('an item that is %s cannot be served (400) and keeps its status', async (from) => {
    const id = await sendItem(3, 'Bánh flan', 20000);
    await forceStatus(id, from);

    const res = await setStatus(id, 'SERVED');

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(new RegExp(`${from} to SERVED`));
    expect(await statusInDb(id)).toBe(from);
  });

  it('a SERVED item cannot go back to READY (400)', async () => {
    const id = await sendItem(7, 'Kem dừa', 25000);
    await forceStatus(id, 'SERVED');

    const res = await setStatus(id, 'READY');

    expect(res.status).toBe(400);
    expect(await statusInDb(id)).toBe('SERVED');
  });

  it('kitchen moves still work: COOKING to READY is allowed, READY to COOKING is not', async () => {
    const id = await sendItem(5, 'Ốc len xào dừa', 90000);
    await forceStatus(id, 'COOKING');

    expect((await setStatus(id, 'READY')).status).toBe(200);
    expect((await setStatus(id, 'COOKING')).status).toBe(400);
    expect(await statusInDb(id)).toBe('READY');
  });

  it('serving an unknown item returns 404', async () => {
    await createTable(10);
    const res = await setStatus(999999, 'SERVED');

    expect(res.status).toBe(404);
  });
});
