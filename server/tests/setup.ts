import { afterAll, beforeEach } from 'vitest';
import { prisma } from '../src/lib/prisma';

// Every test starts from an empty database (children before parents).
beforeEach(async () => {
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.bill.deleteMany();
  await prisma.diningTable.deleteMany();
  await prisma.menuItem.deleteMany();
  await prisma.category.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});
