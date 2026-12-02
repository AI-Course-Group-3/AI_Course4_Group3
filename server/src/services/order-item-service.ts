import { prisma } from '../lib/prisma';
import { HttpError } from '../lib/http-error';
import { KITCHEN_TRANSITIONS, type OrderItemStatus } from '../schemas/order';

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

export async function changeOrderItemStatus(id: number, to: OrderItemStatus) {
  const item = await prisma.orderItem.findUnique({ where: { id } });
  if (!item) throw new HttpError(404, 'Order item not found');

  const from = item.status as OrderItemStatus;
  if (KITCHEN_TRANSITIONS[from] !== to) {
    throw new HttpError(400, `Cannot change status from ${from} to ${to}`);
  }

  // Only update if nobody changed the item in the meantime (two cooks pressing at once).
  const { count } = await prisma.orderItem.updateMany({ where: { id, status: from }, data: { status: to } });
  if (count === 0) throw new HttpError(400, 'Item status was changed by someone else, reload and try again');

  return prisma.orderItem.findUniqueOrThrow({ where: { id } });
}
