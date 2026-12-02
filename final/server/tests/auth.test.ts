import { describe, expect, it } from 'vitest';
import { api, bearer, KITCHEN, MANAGER } from './helpers';

describe('auth', () => {
  it('logs the manager in with the demo PIN and returns a bearer token', async () => {
    const res = await api().post('/api/auth/login').send({ username: MANAGER, pinCode: '123456' });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.role).toBe('MANAGER');
    expect(typeof res.body.data.accessToken).toBe('string');
  });

  it('rejects a wrong PIN with 401 and counts the remaining attempts', async () => {
    const res = await api().post('/api/auth/login').send({ username: MANAGER, pinCode: '000000' });
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/còn 4 lần thử/);
    // a correct login resets the counter
    expect((await api().post('/api/auth/login').send({ username: MANAGER, pinCode: '123456' })).status).toBe(200);
  });

  it('returns 401 without a token and 403 with the wrong role', async () => {
    expect((await api().get('/api/admin/staff')).status).toBe(401);
    expect((await api().get('/api/admin/staff').set(bearer(KITCHEN))).status).toBe(403);
    expect((await api().get('/api/admin/staff').set(bearer(MANAGER))).status).toBe(200);
  });

  it('validates the login body', async () => {
    const res = await api().post('/api/auth/login').send({ username: '' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBeTruthy();
  });
});
