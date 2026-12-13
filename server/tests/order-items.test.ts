import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { createMenuItem, createTable } from './helpers';

async function sendBatch(tableNumber: number, menuItemId: number, quantity: number) {
  const res = await request(app).post(`/api/tables/${tableNumber}/orders`).send({ items: [{ menuItemId, quantity }] });
  expect(res.status).toBe(201);
  return res.body.items[0] as { id: number };
}

function setStatus(id: number, status: string) {
  return request(app).patch(`/api/order-items/${id}/status`).send({ status });
}

describe('US-03 Kitchen processes items – /api/order-items', () => {
  it('US-03 AC1: PENDING items are listed oldest first with table number and quantity', async () => {
    await createTable(3);
    await createTable(7);
    const lau = await createMenuItem({ name: 'Lẩu nấm', price: 199000 });
    const ga = await createMenuItem({ name: 'Gà nướng', price: 150000 });
    await sendBatch(7, lau.id, 1);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await sendBatch(3, ga.id, 2);

    const res = await request(app).get('/api/order-items?status=PENDING');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject([
      { tableNumber: 7, quantity: 1, status: 'PENDING', menuItem: { name: 'Lẩu nấm' } },
      { tableNumber: 3, quantity: 2, status: 'PENDING', menuItem: { name: 'Gà nướng' } },
    ]);
  });

  it('US-03 AC2: Start moves PENDING to COOKING and it is stored', async () => {
    await createTable(2);
    const item = await sendBatch(2, (await createMenuItem({ name: 'Mì xào', price: 60000 })).id, 1);

    const res = await setStatus(item.id, 'COOKING');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('COOKING');
    expect((await prisma.orderItem.findUnique({ where: { id: item.id } }))?.status).toBe('COOKING');
  });

  it('US-03 AC3: Ready moves COOKING to READY', async () => {
    await createTable(4);
    const item = await sendBatch(4, (await createMenuItem({ name: 'Canh chua', price: 70000 })).id, 1);
    await setStatus(item.id, 'COOKING');

    const res = await setStatus(item.id, 'READY');

    expect(res.status).toBe(200);
    expect((await prisma.orderItem.findUnique({ where: { id: item.id } }))?.status).toBe('READY');
  });

  it('US-03 AC3: a PENDING item cannot jump to READY (400) and stays PENDING', async () => {
    await createTable(4);
    const item = await sendBatch(4, (await createMenuItem({ name: 'Rau muống xào', price: 40000 })).id, 1);

    const res = await setStatus(item.id, 'READY');

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/PENDING to READY/);
    expect((await prisma.orderItem.findUnique({ where: { id: item.id } }))?.status).toBe('PENDING');
  });

  it('changing the status of an unknown item returns 404', async () => {
    const res = await setStatus(999999, 'COOKING');

    expect(res.status).toBe(404);
  });

  it('an empty status filter means "no filter", not "match nothing"', async () => {
    await createTable(6);
    const item = await sendBatch(6, (await createMenuItem({ name: 'Sinh tố bơ', price: 35000 })).id, 1);
    await setStatus(item.id, 'COOKING');
    await sendBatch(6, (await createMenuItem({ name: 'Nước cam', price: 30000 })).id, 1);

    const res = await request(app).get('/api/order-items?status=');

    expect(res.status).toBe(200);
    expect(res.body.map((i: { status: string }) => i.status)).toEqual(['COOKING', 'PENDING']);
  });
});
