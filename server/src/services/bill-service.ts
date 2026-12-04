import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { HttpError } from '../lib/http-error';
import type { PaymentMethod } from '../schemas/bill';
import { getTableByNumber } from './table-service';

type Tx = Prisma.TransactionClient;

const itemInclude = { menuItem: { select: { id: true, name: true } } };

/** Integer VND only: quantity × unitPrice summed, no floats. */
function toLines(items: Array<{ id: number; menuItemId: number; quantity: number; unitPrice: number; menuItem: { name: string } }>) {
  return items.map((item) => ({
    orderItemId: item.id,
    menuItemId: item.menuItemId,
    name: item.menuItem.name,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    lineTotal: item.quantity * item.unitPrice,
  }));
}

const sum = (lines: Array<{ lineTotal: number }>) => lines.reduce((total, line) => total + line.lineTotal, 0);

/** Items the bill covers: OPEN batches of the table while the bill is OPEN, its own batches once PAID. */
async function billItems(db: Tx, bill: { id?: number; tableId: number; status: string }) {
  const where = bill.status === 'PAID' ? { billId: bill.id } : { tableId: bill.tableId, status: 'OPEN' };
  return db.orderItem.findMany({
    where: { order: where },
    orderBy: [{ order: { createdAt: 'asc' } }, { id: 'asc' }],
    include: itemInclude,
  });
}

async function toDto(db: Tx, bill: Prisma.BillGetPayload<{ include: { table: true } }>) {
  const lines = toLines(await billItems(db, bill));
  return {
    id: bill.id,
    tableNumber: bill.table.number,
    status: bill.status,
    total: bill.total,
    paymentMethod: bill.paymentMethod,
    createdAt: bill.createdAt,
    paidAt: bill.paidAt,
    lines,
  };
}

/** Opens the table's bill, or refreshes the total of the OPEN one (guests may order more meanwhile). */
export async function openBill(tableNumber: number) {
  const table = await getTableByNumber(tableNumber);
  return prisma.$transaction(async (tx) => {
    const lines = toLines(await billItems(tx, { tableId: table.id, status: 'OPEN' }));
    const existing = await tx.bill.findFirst({ where: { tableId: table.id, status: 'OPEN' } });
    if (lines.length === 0 && !existing) {
      throw new HttpError(400, `Table ${tableNumber} has nothing to pay`);
    }
    const bill = existing
      ? await tx.bill.update({ where: { id: existing.id }, data: { total: sum(lines) }, include: { table: true } })
      : await tx.bill.create({ data: { tableId: table.id, total: sum(lines) }, include: { table: true } });
    return toDto(tx, bill);
  });
}

export async function getBill(id: number) {
  const bill = await prisma.bill.findUnique({ where: { id }, include: { table: true } });
  if (!bill) throw new HttpError(404, 'Bill not found');
  return toDto(prisma, bill);
}

/**
 * Records the payment once: bill → PAID, its batches → CLOSED and linked to it, table → FREE.
 * A second confirmation (or two cashiers at once) gets 400 and changes nothing.
 * If the guest ordered more after the bill was shown, the stored total no longer matches the
 * table's batches: refuse (400) so the cashier reopens the bill and confirms the new amount.
 */
export async function payBill(id: number, paymentMethod: PaymentMethod) {
  // Checked before the transaction too, so the common "already paid" case never opens one.
  const bill = await prisma.bill.findUnique({ where: { id } });
  if (!bill) throw new HttpError(404, 'Bill not found');
  if (bill.status === 'PAID') throw new HttpError(400, `Bill ${id} is already paid`);

  return prisma.$transaction(async (tx) => {
    const lines = toLines(await billItems(tx, bill));
    if (sum(lines) !== bill.total) {
      throw new HttpError(400, `Table has new items since bill ${id} was shown, reopen the bill to see the new total`);
    }
    const { count } = await tx.bill.updateMany({
      where: { id, status: 'OPEN', total: bill.total },
      data: { status: 'PAID', paymentMethod, paidAt: new Date() },
    });
    if (count === 0) throw new HttpError(400, `Bill ${id} is already paid`);

    await tx.order.updateMany({
      where: { tableId: bill.tableId, status: 'OPEN' },
      data: { status: 'CLOSED', billId: id },
    });
    await tx.diningTable.update({ where: { id: bill.tableId }, data: { status: 'FREE' } });

    const paid = await tx.bill.findUniqueOrThrow({ where: { id }, include: { table: true } });
    return toDto(tx, paid);
  });
}
