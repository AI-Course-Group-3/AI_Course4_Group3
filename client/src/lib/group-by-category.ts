import type { MenuItem } from '../types';

export const NO_CATEGORY = 'Khác';

/**
 * Groups items by category. Categories come in menu order (category id, i.e. the order the manager
 * created them: Khai vị, Món chính, ...) and dishes without a category ("Khác") always come last.
 * Lab 08 bug B4 (#18): groups used to follow the API order (newest dish first), so "Khác" could lead.
 * Dishes keep their API order inside a group.
 */
export function groupByCategory(items: MenuItem[]): [string, MenuItem[]][] {
  const groups = new Map<number | null, { name: string; items: MenuItem[] }>();
  for (const item of items) {
    const key = item.category?.id ?? null;
    const group = groups.get(key) ?? { name: item.category?.name ?? NO_CATEGORY, items: [] };
    group.items.push(item);
    groups.set(key, group);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a === null ? 1 : b === null ? -1 : a - b))
    .map(([, group]) => [group.name, group.items]);
}
