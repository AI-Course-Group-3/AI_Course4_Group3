// AI review F6 (Lab 08): a DELETE that loses the race to another DELETE of the same dish.
// The existence check passes, then the row is gone before our delete runs, so Prisma throws
// P2025. A unit test with a mocked Prisma makes that race deterministic (round-2 review N2).
import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../src/lib/http-error';
import { deleteMenuItem } from '../../src/services/menu-item-service';

const db = vi.hoisted(() => ({ findUnique: vi.fn(), delete: vi.fn() }));
vi.mock('../../src/lib/prisma', () => ({ prisma: { menuItem: db } }));

function prismaError(code: string) {
  return new Prisma.PrismaClientKnownRequestError(`mock ${code}`, { code, clientVersion: Prisma.prismaVersion.client });
}

beforeEach(() => {
  db.findUnique.mockReset().mockResolvedValue({ id: 7, name: 'Chả giò' });
  db.delete.mockReset();
});

describe('deleteMenuItem', () => {
  it('AI review F6: P2025 (row already deleted by a concurrent request) becomes 404, not 500', async () => {
    db.delete.mockRejectedValue(prismaError('P2025'));

    const error = await deleteMenuItem(7).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ status: 404, message: 'Menu item not found' });
  });

  it('bug B1: P2003 (dish is on an order) becomes 409', async () => {
    db.delete.mockRejectedValue(prismaError('P2003'));

    await expect(deleteMenuItem(7)).rejects.toMatchObject({ status: 409 });
  });

  it('any other database error is passed on unchanged (the error handler answers 500)', async () => {
    const other = prismaError('P1001');
    db.delete.mockRejectedValue(other);

    await expect(deleteMenuItem(7)).rejects.toBe(other);
  });
});
