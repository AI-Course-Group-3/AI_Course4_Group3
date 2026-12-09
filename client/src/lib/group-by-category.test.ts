// Lab 08 bug hunt B4 (issue #18): "Khác" (no category) came first on the guest menu
// because groups followed the API order, which is newest dish first.
import { describe, expect, it } from 'vitest';
import type { MenuItem } from '../types';
import { groupByCategory, NO_CATEGORY } from './group-by-category';

function dish(id: number, category: { id: number; name: string } | null): MenuItem {
  return { id, name: `Dish ${id}`, description: null, price: 10000, isAvailable: true, categoryId: category?.id ?? null, category };
}

const khaiVi = { id: 1, name: 'Khai vị' };
const monChinh = { id: 2, name: 'Món chính' };

describe('groupByCategory', () => {
  it('US-02 AC1 (bug B4): categories follow the menu order (category id) and "Khác" is always last', () => {
    // API order: newest first, so the uncategorised dish and "Món chính" come before "Khai vị".
    const groups = groupByCategory([dish(5, null), dish(4, monChinh), dish(3, khaiVi), dish(2, monChinh)]);

    expect(groups.map(([name]) => name)).toEqual(['Khai vị', 'Món chính', NO_CATEGORY]);
  });

  it('keeps the dishes of one category together in the order they came', () => {
    const groups = groupByCategory([dish(4, monChinh), dish(3, khaiVi), dish(2, monChinh)]);

    expect(groups.find(([name]) => name === 'Món chính')?.[1].map((item) => item.id)).toEqual([4, 2]);
  });
});
