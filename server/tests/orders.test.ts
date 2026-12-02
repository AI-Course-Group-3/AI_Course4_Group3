import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { createMenuItem, createTable } from './helpers';

describe('US-02 Browse the menu and order in batches – /api/tables/:number/orders', () => {
  it('US-02 AC2: a batch with 2 items is saved as PENDING with the current prices', async () => {
    await createTable(5);
    const goi = await createMenuItem({ name: 'Gỏi cuốn', price: 45000 });
    const tra = await createMenuItem({ name: 'Trà đá', price: 5000 });

    const res = await request(app)
      .post('/api/tables/5/orders')
      .send({ items: [{ menuItemId: goi.id, quantity: 2 }, { menuItemId: tra.id, quantity: 1 }] });

    expect(res.status).toBe(201);
    const saved = await prisma.orderItem.findMany({ orderBy: { id: 'asc' } });
    expect(saved).toMatchObject([
      { menuItemId: goi.id, quantity: 2, unitPrice: 45000, status: 'PENDING' },
      { menuItemId: tra.id, quantity: 1, unitPrice: 5000, status: 'PENDING' },
    ]);
    const table = await prisma.diningTable.findUnique({ where: { number: 5 } });
    expect(table?.status).toBe('OCCUPIED');
  });

  it('US-02 AC3: sending batch 2 keeps batch 1 unchanged and both are listed oldest first', async () => {
    await createTable(8);
    const pho = await createMenuItem({ name: 'Phở gà', price: 50000 });
    const che = await createMenuItem({ name: 'Chè ba màu', price: 25000 });

    const first = await request(app).post('/api/tables/8/orders').send({ items: [{ menuItemId: pho.id, quantity: 1 }] });
    const second = await request(app).post('/api/tables/8/orders').send({ items: [{ menuItemId: che.id, quantity: 3 }] });
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);

    const list = await request(app).get('/api/tables/8/orders');
    expect(list.status).toBe(200);
    expect(list.body.map((order: { id: number }) => order.id)).toEqual([first.body.id, second.body.id]);
    expect(list.body[0].items).toMatchObject([{ menuItemId: pho.id, quantity: 1, status: 'PENDING' }]);
    expect(list.body[1].items).toMatchObject([{ menuItemId: che.id, quantity: 3, status: 'PENDING' }]);
  });

  it('US-02 AC4: a sold-out item cannot be sent (400) and no batch is saved', async () => {
    await createTable(5);
    const soldOut = await createMenuItem({ name: 'Cá kho tộ', price: 80000, isAvailable: false });

    const res = await request(app).post('/api/tables/5/orders').send({ items: [{ menuItemId: soldOut.id, quantity: 1 }] });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/sold out/i);
    expect(await prisma.order.count()).toBe(0);
    expect(await prisma.orderItem.count()).toBe(0);
  });

  it('ordering for a table that does not exist returns 404 and saves nothing', async () => {
    const item = await createMenuItem({ name: 'Bò lúc lắc', price: 120000 });

    const res = await request(app).post('/api/tables/99/orders').send({ items: [{ menuItemId: item.id, quantity: 1 }] });

    expect(res.status).toBe(404);
    expect(await prisma.order.count()).toBe(0);
  });

  it('an empty batch is rejected with 400', async () => {
    await createTable(5);

    const res = await request(app).post('/api/tables/5/orders').send({ items: [] });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/at least one item/i);
    expect(await prisma.order.count()).toBe(0);
  });
});
