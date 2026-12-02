import { prisma } from '../lib/prisma';
import { HttpError } from '../lib/http-error';
import type { PlaceOrderInput } from '../schemas/order';
import { getTableByNumber } from './table-service';

const orderInclude = {
  items: {
    orderBy: { id: 'asc' as const },
    include: { menuItem: { select: { id: true, name: true } } },
  },
};

/** Open batches of a table, oldest first (batch 1, batch 2, ...). */
export async function listOpenOrders(tableNumber: number) {
  const table = await getTableByNumber(tableNumber);
  return prisma.order.findMany({
    where: { tableId: table.id, status: 'OPEN' },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    include: orderInclude,
  });
}

/** Saves one new batch; earlier batches are never touched. */
export async function placeOrder(tableNumber: number, input: PlaceOrderInput) {
  const table = await getTableByNumber(tableNumber);

  // The same dish sent twice in one batch becomes one line with the summed quantity.
  const quantities = new Map<number, number>();
  for (const { menuItemId, quantity } of input.items) {
    quantities.set(menuItemId, (quantities.get(menuItemId) ?? 0) + quantity);
  }
  for (const [menuItemId, quantity] of quantities) {
    if (quantity > 50) throw new HttpError(400, `Quantity for menu item ${menuItemId} must be at most 50`);
  }

  const ids = [...quantities.keys()];
  const menuItems = await prisma.menuItem.findMany({ where: { id: { in: ids } } });
  const byId = new Map(menuItems.map((m) => [m.id, m]));
  for (const id of ids) {
    const menuItem = byId.get(id);
    if (!menuItem) throw new HttpError(400, `Menu item ${id} does not exist`);
    if (!menuItem.isAvailable) throw new HttpError(400, `"${menuItem.name}" is sold out`);
  }

  return prisma.$transaction(async (tx) => {
    const order = await tx.order.create({
      data: {
        tableId: table.id,
        items: {
          create: ids.map((id) => ({
            menuItemId: id,
            quantity: quantities.get(id)!,
            unitPrice: byId.get(id)!.price,
          })),
        },
      },
      include: orderInclude,
    });
    if (table.status !== 'OCCUPIED') {
      await tx.diningTable.update({ where: { id: table.id }, data: { status: 'OCCUPIED' } });
    }
    return order;
  });
}
