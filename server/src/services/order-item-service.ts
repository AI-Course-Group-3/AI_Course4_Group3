import { prisma } from '../lib/prisma';
import type { OrderItemStatus } from '../schemas/order';

/** Items of open batches, oldest batch first. Used by the kitchen screen (and later the waiter screen). */
export async function listOrderItems(statuses?: OrderItemStatus[]) {
  const items = await prisma.orderItem.findMany({
    where: { order: { status: 'OPEN' }, ...(statuses ? { status: { in: statuses } } : {}) },
    orderBy: [{ order: { createdAt: 'asc' } }, { id: 'asc' }],
    include: {
      menuItem: { select: { id: true, name: true } },
      order: { select: { id: true, createdAt: true, table: { select: { number: true } } } },
    },
  });
  return items.map(({ order, ...item }) => ({
    ...item,
    orderId: order.id,
    orderCreatedAt: order.createdAt,
    tableNumber: order.table.number,
  }));
}
