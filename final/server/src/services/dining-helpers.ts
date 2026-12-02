import { randomInt, randomUUID } from 'node:crypto';
import type { Category, MenuItem, Order, OrderItem } from '@prisma/client';
import { prisma, type Tx } from '../lib/prisma';
import { AppError, NotFoundError } from '../lib/errors';
import { fmtYYYYMMDD } from '../lib/time';
import * as realtime from '../realtime/realtime-service';
import { SOLD_OUT_TAG } from './menu-service';

// Shared helpers used by the table, waiter, guest, kitchen and cashier services
// (ports of MenuItem.decreaseStock/increaseStock and repeated snippets in the old service classes).

export type OrderWithItems = Order & { items: (OrderItem & { menuItem: MenuItem & { category?: Category | null } })[] };

/** "ORD-<table>-<millis % 100000>-<3 random digits>" (same format as before). */
export const newOrderCode = (tableNumber: string) => `ORD-${tableNumber}-${Date.now() % 100000}-${randomInt(100, 1000)}`;
export const newPreOrderCode = () => `ORD-PRE-${fmtYYYYMMDD(new Date())}-${randomInt(1000, 10000)}`;
export const newSessionToken = (tableNumber: string) => `sess-${tableNumber.toLowerCase()}-${randomUUID().slice(0, 8)}`;
export const newQrToken = (tableNumber: string) => `qr-${tableNumber.toLowerCase()}-${randomUUID().slice(0, 8)}`;

export const DRAFT_PRINTED_TAG = '[DRAFT_PRINTED]';

/** The table's ACTIVE dining session, if any. */
export const findActiveSession = (tableId: number, db: Tx = prisma) =>
  db.diningSession.findFirst({ where: { tableId, status: 'ACTIVE' }, orderBy: { id: 'desc' } });

/** Orders of a session with items + menu item + category (OrderRepository.findBySessionId). */
export const findSessionOrders = (sessionId: number, db: Tx = prisma): Promise<OrderWithItems[]> =>
  db.order.findMany({
    where: { sessionId },
    include: { items: { include: { menuItem: { include: { category: true } } }, orderBy: { id: 'asc' } } },
    orderBy: { id: 'asc' },
  });

/** Sum of non-cancelled item subtotals of non-cancelled orders. */
export const sessionTotal = (orders: OrderWithItems[]) =>
  orders
    .filter((o) => o.status !== 'CANCELLED')
    .flatMap((o) => o.items)
    .filter((i) => i.status !== 'CANCELLED')
    .reduce((acc, i) => acc + i.subtotal, 0);

/** Remove the "[DRAFT_PRINTED]" marker when new items are ordered after the draft bill was printed. */
export async function clearDraftPrinted(session: { id: number; note: string | null }, db: Tx = prisma) {
  if (session.note && session.note.includes(DRAFT_PRINTED_TAG)) {
    const cleaned = session.note.replace(DRAFT_PRINTED_TAG, '').trim();
    await db.diningSession.update({ where: { id: session.id }, data: { note: cleaned || null } });
  }
}

const categoryName = (m: { category?: Category | null }) => (m.category?.name ?? '').toLowerCase();
/** Drinks / waiter-station dishes skip the kitchen (guest QR order rule). */
export const isWaiterStationForGuest = (m: MenuItem & { category?: Category | null }) =>
  m.station.toUpperCase() === 'WAITER' || categoryName(m).includes('uống') || categoryName(m).includes('nước');
/** Drink rule used by staff-entered orders ("uống" / "drink" / "nước"). */
export const isDrink = (m: { category?: Category | null }) => {
  const c = categoryName(m);
  return c.includes('uống') || c.includes('drink') || c.includes('nước');
};

/** MenuItem.decreaseStock: sold out (86'd) when the remaining stock hits 0. */
export async function decreaseStock(item: MenuItem, qty: number, db: Tx = prisma): Promise<MenuItem> {
  if (item.remainingStock == null) return item;
  const remaining = Math.max(0, item.remainingStock - qty);
  return db.menuItem.update({
    where: { id: item.id },
    data: { remainingStock: remaining, ...(remaining <= 0 ? { isAvailable: false, tag: SOLD_OUT_TAG } : {}) },
  });
}

/** MenuItem.increaseStock: capped at dailyStock, re-opens a sold-out dish. */
export async function increaseStock(item: MenuItem, qty: number, db: Tx = prisma): Promise<MenuItem> {
  if (item.remainingStock == null) return item;
  let remaining = item.remainingStock + qty;
  if (item.dailyStock != null && remaining > item.dailyStock) remaining = item.dailyStock;
  const reopen = remaining > 0;
  return db.menuItem.update({
    where: { id: item.id },
    data: {
      remainingStock: remaining,
      ...(reopen ? { isAvailable: true, ...(item.tag && item.tag.includes('86d') ? { tag: 'Đang Bán' } : {}) } : {}),
    },
  });
}

/** Give stock back for a cancelled / reduced item and broadcast the new availability. */
export async function restoreStockForQuantity(menuItemId: number | null, qty: number, db: Tx = prisma) {
  if (menuItemId == null || qty <= 0) return;
  const item = await db.menuItem.findFirst({ where: { id: menuItemId, isActive: true } });
  if (item && item.remainingStock != null) {
    const updated = await increaseStock(item, qty, db);
    realtime.notifyMenuItemAvailability(updated.id, updated.name, updated.isAvailable, updated.remainingStock);
  }
}

/** Take stock for extra quantity; rejects sold-out or insufficient stock. */
export async function deductStockForQuantity(menuItemId: number | null, qty: number, db: Tx = prisma) {
  if (menuItemId == null || qty <= 0) return;
  const item = await db.menuItem.findFirst({ where: { id: menuItemId, isActive: true } });
  if (!item) throw new NotFoundError(`Món ăn không tồn tại với ID: ${menuItemId}`);
  if (!item.isAvailable) throw new AppError(`Món '${item.name}' hiện đã tạm hết hàng (86'd)!`, 400);
  if (item.remainingStock != null && item.remainingStock < qty) {
    throw new AppError(`Món '${item.name}' chỉ còn lại ${item.remainingStock} phần! Không đủ để bổ sung.`, 400);
  }
  const updated = await decreaseStock(item, qty, db);
  if (!updated.isAvailable) realtime.notifyMenuItemAvailability(updated.id, updated.name, false, updated.remainingStock);
}

/** Recalculate an order's total from its non-cancelled items; optionally cancel it when every item is cancelled. */
export async function recalcOrderTotal(orderId: number, cancelWhenEmpty: boolean, db: Tx = prisma) {
  const order = await db.order.findUnique({ where: { id: orderId }, include: { items: true } });
  if (!order) return null;
  const total = order.items.filter((i) => i.status !== 'CANCELLED').reduce((a, i) => a + i.subtotal, 0);
  const allCancelled = order.items.length > 0 && order.items.every((i) => i.status === 'CANCELLED');
  return db.order.update({
    where: { id: orderId },
    data: { totalAmount: total, ...(cancelWhenEmpty && allCancelled ? { status: 'CANCELLED' } : {}) },
  });
}

export const ITEM_STATUS_TEXT_TABLE: Record<string, string> = {
  COOKING: 'Đang nấu',
  READY: 'Đã nấu xong',
  SERVED: 'Đã lên bàn',
  CANCELLED: 'Đã hủy',
};
