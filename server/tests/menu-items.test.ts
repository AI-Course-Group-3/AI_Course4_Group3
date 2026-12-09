import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { createMenuItem } from './helpers';

describe('US-01 Manage menu items – /api/menu-items', () => {
  it('US-01 AC1: POST saves the item (price 45000) and GET /:id returns it', async () => {
    const res = await request(app).post('/api/menu-items').send({ name: 'Phở bò tái', price: 45000 });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ id: expect.any(Number), name: 'Phở bò tái', price: 45000, isAvailable: true });
    expect(await prisma.menuItem.count()).toBe(1);

    const get = await request(app).get(`/api/menu-items/${res.body.id}`);
    expect(get.status).toBe(200);
    expect(get.body).toMatchObject({ id: res.body.id, name: 'Phở bò tái', price: 45000 });
  });

  it('US-01 AC1: the newest item is first in the list', async () => {
    await request(app).post('/api/menu-items').send({ name: 'Bánh mì chảo', price: 39000 });
    await new Promise((resolve) => setTimeout(resolve, 5));
    await request(app).post('/api/menu-items').send({ name: 'Nem rán', price: 52000 });

    const res = await request(app).get('/api/menu-items');
    expect(res.status).toBe(200);
    expect(res.body.map((item: { name: string }) => item.name)).toEqual(['Nem rán', 'Bánh mì chảo']);
  });

  it.each(['', '   '])('US-01 AC2: name %j is rejected with 400 and nothing is saved', async (name) => {
    const res = await request(app).post('/api/menu-items').send({ name, price: 45000 });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/name is required/i);
    expect(await prisma.menuItem.count()).toBe(0);
  });

  it.each([0, -1000, 45000.5])('US-01 AC3: price %d is rejected with 400 and nothing is saved', async (price) => {
    const res = await request(app).post('/api/menu-items').send({ name: 'Cà phê sữa', price });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: expect.stringMatching(/price/i) });
    expect(await prisma.menuItem.count()).toBe(0);
  });

  it('US-01 AC4: PUT changes the name and the change is stored', async () => {
    const item = await createMenuItem({ name: 'Cơm tấm', price: 50000 });

    const res = await request(app)
      .put(`/api/menu-items/${item.id}`)
      .send({ name: 'Cơm tấm sườn bì', price: 50000 });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: item.id, name: 'Cơm tấm sườn bì' });
    const stored = await prisma.menuItem.findUnique({ where: { id: item.id } });
    expect(stored?.name).toBe('Cơm tấm sườn bì');
  });

  it('US-01 AC5: DELETE removes the item and GET /:id then returns 404', async () => {
    const item = await createMenuItem({ name: 'Bún chả', price: 55000 });

    const res = await request(app).delete(`/api/menu-items/${item.id}`);

    expect(res.status).toBe(204);
    expect(await prisma.menuItem.count()).toBe(0);
    const get = await request(app).get(`/api/menu-items/${item.id}`);
    expect(get.status).toBe(404);
  });

  // Lab 08 bug hunt B1: deleting a dish that is already on an order returned 500 (FK constraint).
  it('bug B1 (PO decision pending, see PR #22): DELETE of an item that was already ordered returns 409 and keeps the item and the order', async () => {
    await prisma.diningTable.create({ data: { number: 4 } });
    const item = await createMenuItem({ name: 'Bánh xèo', price: 60000 });
    const order = await request(app).post('/api/tables/4/orders').send({ items: [{ menuItemId: item.id, quantity: 1 }] });
    expect(order.status).toBe(201);

    const res = await request(app).delete(`/api/menu-items/${item.id}`);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: expect.stringContaining('sold out') });
    expect(await prisma.menuItem.count({ where: { id: item.id } })).toBe(1);
    expect(await prisma.orderItem.count({ where: { menuItemId: item.id } })).toBe(1);
  });

  it('AI review F6: two DELETEs of the same item at the same time give 204 and 404, never 500', async () => {
    const item = await createMenuItem({ name: 'Chả giò', price: 40000 });

    const [a, b] = await Promise.all([
      request(app).delete(`/api/menu-items/${item.id}`),
      request(app).delete(`/api/menu-items/${item.id}`),
    ]);

    expect([a.status, b.status].sort()).toEqual([204, 404]);
    expect(await prisma.menuItem.count()).toBe(0);
  });

  it('US-01 AC6: GET /api/menu-items/999999 returns 404 with an error message', async () => {
    const res = await request(app).get('/api/menu-items/999999');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: expect.any(String) });
  });

  it('PUT on an unknown id returns 404 and creates nothing', async () => {
    const res = await request(app).put('/api/menu-items/999999').send({ name: 'Lẩu thái', price: 250000 });

    expect(res.status).toBe(404);
    expect(await prisma.menuItem.count()).toBe(0);
  });

  it('a non-numeric id returns 400, not 500', async () => {
    const res = await request(app).get('/api/menu-items/abc');

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/invalid id/i);
  });
});
