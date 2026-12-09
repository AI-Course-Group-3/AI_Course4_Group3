import { prisma } from '../lib/prisma';
import { HttpError } from '../lib/http-error';
import { MAX_BILL_TOTAL } from '../schemas/bill';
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

  const batchTotal = ids.reduce((total, id) => total + quantities.get(id)! * byId.get(id)!.price, 0);

  return prisma.$transaction(async (tx) => {
    // Lab 07 F3: the table's bill must still fit Bill.total, otherwise the cashier can never close it.
    const openItems = await tx.orderItem.findMany({
      where: { order: { tableId: table.id, status: 'OPEN' } },
      select: { quantity: true, unitPrice: true },
    });
    const openTotal = openItems.reduce((total, item) => total + item.quantity * item.unitPrice, 0);
    if (openTotal + batchTotal > MAX_BILL_TOTAL) {
      throw new HttpError(400, `Table ${tableNumber} bill would be too large, please ask the staff`);
    }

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
