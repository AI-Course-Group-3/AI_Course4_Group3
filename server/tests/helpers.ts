import { prisma } from '../src/lib/prisma';

export function createMenuItem(data: { name: string; price: number; isAvailable?: boolean; categoryId?: number }) {
  return prisma.menuItem.create({ data });
}

export function createTable(number: number) {
  return prisma.diningTable.create({ data: { number } });
}
