import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { placeOrderSchema } from '../src/schemas/order';
import { createMenuItem, createTable } from './helpers';

// Lab 07: one test per finding fixed in docs/security-report.md (F2..F5).
// Each one failed on the code before its fix.

describe('SEC F2: an oversized order cannot exhaust server memory', () => {
  it('stops at the size limit instead of validating 10 000 bad lines one by one', () => {
    const result = placeOrderSchema.safeParse({ items: Array.from({ length: 10_000 }, () => ({})) });

    expect(result.success).toBe(false);
    expect(result.error?.issues).toHaveLength(1);
    expect(result.error?.issues[0].message).toBe('Order can contain at most 50 lines');
  });

  it('POST /api/tables/:n/orders with 51 lines returns 400 and saves nothing', async () => {
    await createTable(3);
    const item = await createMenuItem({ name: 'Trà đá', price: 5000 });

    const res = await request(app)
      .post('/api/tables/3/orders')
      .send({ items: Array.from({ length: 51 }, () => ({ menuItemId: item.id, quantity: 1 })) });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Order can contain at most 50 lines');
    expect(await prisma.order.count()).toBe(0);
  });
});

describe('SEC F3: money values stay inside what the database can store', () => {
  it('a price above 100 000 000 VND returns 400 (was 500) and nothing is saved', async () => {
    for (const price of [100_000_001, 3_000_000_000]) {
      const res = await request(app).post('/api/menu-items').send({ name: 'Tôm hùm', price });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Price must be at most 100000000 VND');
    }
    expect(await prisma.menuItem.count()).toBe(0);
  });

  it('exactly 100 000 000 VND is still accepted by the API', async () => {
    const res = await request(app).post('/api/menu-items').send({ name: 'Tôm hùm', price: 100_000_000 });

    expect(res.status).toBe(201);
    expect((await prisma.menuItem.findUnique({ where: { id: res.body.id } }))?.price).toBe(100_000_000);
  });

  it('a table total of exactly 2 147 483 647 VND is accepted and billed; 1 VND more is refused', async () => {
    await createTable(6);
    const big = await createMenuItem({ name: 'Rượu vang', price: 100_000_000 });
    const rest = await createMenuItem({ name: 'Tiệc', price: 47_483_647 });
    const oneVnd = await createMenuItem({ name: 'Tăm', price: 1 });

    const atLimit = await request(app)
      .post('/api/tables/6/orders')
      .send({ items: [{ menuItemId: big.id, quantity: 21 }, { menuItemId: rest.id, quantity: 1 }] });
    expect(atLimit.status).toBe(201);

    const over = await request(app).post('/api/tables/6/orders').send({ items: [{ menuItemId: oneVnd.id, quantity: 1 }] });
    expect(over.status).toBe(400);
    expect(await prisma.order.count()).toBe(1);

    const bill = await request(app).post('/api/bills').send({ tableNumber: 6 });
    expect(bill.status).toBe(200);
    expect(bill.body.total).toBe(2_147_483_647);
  });

  it('a batch that would push the table total past the bill limit returns 400 and the table can still be billed', async () => {
    await createTable(4);
    const item = await createMenuItem({ name: 'Rượu vang', price: 100_000_000 });

    const first = await request(app).post('/api/tables/4/orders').send({ items: [{ menuItemId: item.id, quantity: 21 }] });
    expect(first.status).toBe(201);

    const tooMuch = await request(app).post('/api/tables/4/orders').send({ items: [{ menuItemId: item.id, quantity: 1 }] });
    expect(tooMuch.status).toBe(400);
    expect(tooMuch.body.error).toMatch(/bill would be too large/i);
    expect(await prisma.order.count()).toBe(1);

    const bill = await request(app).post('/api/bills').send({ tableNumber: 4 });
    expect(bill.status).toBe(200);
    expect(bill.body.total).toBe(2_100_000_000);
  });
});

describe('SEC F4: client errors from the body parser keep their status', () => {
  it('a body over the 100 kB limit returns 413 with a generic message, not 500', async () => {
    const res = await request(app)
      .post('/api/menu-items')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ name: 'a'.repeat(200_000), price: 1000 }));

    expect(res.status).toBe(413);
    expect(res.body).toEqual({ error: 'Request body too large' });
    expect(await prisma.menuItem.count()).toBe(0);
  });
});

describe('SEC F5: responses do not advertise the framework', () => {
  it('has no X-Powered-By header and tells browsers not to sniff the content type', async () => {
    const res = await request(app).get('/api/health');

    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
});
