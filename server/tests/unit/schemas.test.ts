import { describe, expect, it } from 'vitest';
import { menuItemSchema } from '../../src/schemas/menu-item';
import { orderItemStatusFilterSchema } from '../../src/schemas/order';

describe('menuItemSchema', () => {
  it('accepts a name of 100 characters and rejects 101', () => {
    expect(menuItemSchema.safeParse({ name: 'a'.repeat(100), price: 45000 }).success).toBe(true);

    const tooLong = menuItemSchema.safeParse({ name: 'a'.repeat(101), price: 45000 });
    expect(tooLong.success).toBe(false);
    expect(tooLong.error?.issues[0].message).toBe('Name must be at most 100 characters');
  });

  it('trims the name and defaults isAvailable to true', () => {
    expect(menuItemSchema.parse({ name: '  Bánh xèo  ', price: 65000 })).toMatchObject({
      name: 'Bánh xèo',
      isAvailable: true,
    });
  });

  it('rejects a price sent as a string (prices are integer VND numbers)', () => {
    const result = menuItemSchema.safeParse({ name: 'Bánh xèo', price: '65000' });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toBe('Price must be a number');
  });
});

describe('orderItemStatusFilterSchema', () => {
  it.each([undefined, '', ' , '])('treats %j as no filter', (raw) => {
    expect(orderItemStatusFilterSchema.parse(raw)).toBeUndefined();
  });

  it('splits a comma list and trims spaces', () => {
    expect(orderItemStatusFilterSchema.parse('PENDING, COOKING')).toEqual(['PENDING', 'COOKING']);
  });

  it('rejects an unknown status', () => {
    expect(orderItemStatusFilterSchema.safeParse('DONE').success).toBe(false);
  });
});
