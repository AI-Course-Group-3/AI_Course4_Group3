import { prisma } from '../lib/prisma';
import { HttpError } from '../lib/http-error';
import type { MenuItemInput } from '../schemas/menu-item';

const include = { category: { select: { id: true, name: true } } };

async function assertCategoryExists(categoryId: number | null | undefined) {
  if (categoryId == null) return;
  const category = await prisma.category.findUnique({ where: { id: categoryId } });
  if (!category) throw new HttpError(400, 'Category does not exist');
}

export function listMenuItems() {
  return prisma.menuItem.findMany({ include, orderBy: { createdAt: 'desc' } });
}

export async function getMenuItem(id: number) {
  const item = await prisma.menuItem.findUnique({ where: { id }, include });
  if (!item) throw new HttpError(404, 'Menu item not found');
  return item;
}

export async function createMenuItem(input: MenuItemInput) {
  await assertCategoryExists(input.categoryId);
  return prisma.menuItem.create({
    data: {
      name: input.name,
      description: input.description ?? null,
      price: input.price,
      isAvailable: input.isAvailable,
      categoryId: input.categoryId ?? null,
    },
    include,
  });
}

export async function updateMenuItem(id: number, input: MenuItemInput) {
  await getMenuItem(id);
  await assertCategoryExists(input.categoryId);
  return prisma.menuItem.update({
    where: { id },
    data: {
      name: input.name,
      description: input.description ?? null,
      price: input.price,
      isAvailable: input.isAvailable,
      categoryId: input.categoryId ?? null,
    },
    include,
  });
}

export async function deleteMenuItem(id: number) {
  await getMenuItem(id);
  await prisma.menuItem.delete({ where: { id } });
}
