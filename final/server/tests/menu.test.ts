import { describe, expect, it } from 'vitest';
import { api, bearer, MANAGER } from './helpers';

describe('menu', () => {
  it('serves the public guest menu grouped by category', async () => {
    const res = await api().get('/api/customer/dining/menu');
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBe(4);
    const items = res.body.data.flatMap((c: { items: unknown[] }) => c.items);
    expect(items.length).toBe(15);
  });

  it('lets a manager create a dish with an integer VND price and rejects a duplicate SKU', async () => {
    const cats = await api().get('/api/admin/menu/categories').set(bearer(MANAGER));
    const categoryId = cats.body.data[0].id;
    const body = { categoryId, sku: 'test-001', name: 'Món thử nghiệm', price: 42000, costPrice: 15000, station: 'KITCHEN' };
    const created = await api().post('/api/admin/menu/items').set(bearer(MANAGER)).send(body);
    expect(created.status).toBe(201);
    expect(created.body.data.sku).toBe('TEST-001');
    expect(created.body.data.price).toBe(42000);

    const dup = await api().post('/api/admin/menu/items').set(bearer(MANAGER)).send(body);
    expect(dup.status).toBe(409);
  });

  it('returns 400 for a non-numeric id and 404 for a missing dish', async () => {
    expect((await api().get('/api/admin/menu/items/abc').set(bearer(MANAGER))).status).toBe(400);
    expect((await api().get('/api/admin/menu/items/99999').set(bearer(MANAGER))).status).toBe(404);
  });

  it('returns a JSON 404 for unknown API paths', async () => {
    const res = await api().get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error).toBeTruthy();
  });
});
