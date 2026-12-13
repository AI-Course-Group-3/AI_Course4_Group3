import type { DiningSession, MenuItem, Order, OrderItem, RestaurantTable, Staff } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError, NotFoundError } from '../lib/errors';
import { isOneOf, ORDER_ITEM_STATUS, ORDER_STATUS } from '../lib/enums';
import { vnDateString, vnStartOfDay } from '../lib/time';
import * as realtime from '../realtime/realtime-service';
import { restoreStockForQuantity } from './dining-helpers';
import { resolveZoneName } from './table-service';

// Port of KitchenServiceImpl (KDS screen: active orders, item / order status, rush flags, summary, history).

type KitchenOrder = Order & {
  items: (OrderItem & { menuItem: MenuItem })[];
  session: (DiningSession & { table: RestaurantTable }) | null;
  staff: Staff | null;
};

const ACTIVE = ['SUBMITTED', 'CONFIRMED', 'COOKING', 'READY'];
const RUSH = '[RUSH]';
const include = { items: { include: { menuItem: true }, orderBy: { id: 'asc' as const } }, session: { include: { table: true } }, staff: true };

const isKitchenItem = (i: { menuItem: MenuItem | null }) => !(i.menuItem && i.menuItem.station.toUpperCase() === 'WAITER');
const hasOpenKitchenItem = (o: KitchenOrder) => o.items.some((i) => isKitchenItem(i) && i.status !== 'SERVED' && i.status !== 'CANCELLED');

const loadOrder = async (id: number) => {
  const order = await prisma.order.findUnique({ where: { id }, include });
  if (!order) throw new NotFoundError(`Không tìm thấy đơn hàng với ID: ${id}`);
  return order;
};

const loadActiveOrders = async () => {
  const orders = await prisma.order.findMany({ where: { status: { in: ACTIVE } }, include, orderBy: { createdAt: 'asc' } });
  return orders.filter((o) => o.session?.status === 'ACTIVE' && hasOpenKitchenItem(o));
};

const splitRush = (note: string | null) => {
  const isRush = !!note && note.includes(RUSH);
  let display = note;
  if (isRush) {
    display = note!.replace(RUSH, '').trim() || null;
  }
  return { isRush, display };
};

const itemStatusText = (s: string, readyText: string, pendingText = 'Chờ tiếp nhận') =>
  ({ COOKING: 'Đang nấu', READY: readyText, SERVED: 'Đã lên bàn', CANCELLED: 'Đã hủy' })[s] ?? pendingText;

const elapsedSince = (d: Date) => Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));

export async function toKitchenOrder(order: KitchenOrder) {
  const table = order.session?.table ?? null;
  const startedAt = order.orderTime ?? order.createdAt;
  const items = order.items.filter(isKitchenItem).map((item) => {
    const { isRush, display } = splitRush(item.note);
    return {
      id: item.id,
      menuItemId: item.menuItem?.id ?? null,
      name: item.menuItem?.name ?? 'Món chưa đặt tên',
      imageUrl: item.menuItem?.imageUrl ?? null,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      note: display,
      isRush,
      status: item.status ?? 'PENDING',
      statusText: itemStatusText(item.status, 'Đã xong'),
    };
  });
  let combinedNote = order.note ?? '';
  const sessionNote = order.session?.note;
  if (sessionNote && sessionNote.includes('[CHUYỂN TỪ')) {
    const start = sessionNote.indexOf('[CHUYỂN TỪ');
    const end = sessionNote.indexOf(']', start);
    if (start >= 0 && end >= start) {
      const tag = sessionNote.slice(start, end + 1);
      if (!combinedNote.includes(tag)) combinedNote = (tag + (combinedNote ? ` - ${combinedNote}` : '')).trim();
    }
  }
  const sessionId = order.session?.id ?? null;
  return {
    id: order.id,
    orderCode: order.orderCode,
    sessionId,
    sessionCode: sessionId != null ? `SES-${sessionId}` : null,
    tableId: table?.id ?? null,
    tableNumber: table?.tableNumber ?? 'Mang về',
    tableName: table ? table.name : 'Khách vãng lai',
    zoneName: await resolveZoneName(table?.zone ?? null),
    staffName: order.staff?.fullName ?? 'Khách quét QR',
    status: order.status ?? 'CONFIRMED',
    note: combinedNote || null,
    isRush: !!order.note && order.note.includes(RUSH),
    startedAt,
    elapsedSeconds: elapsedSince(startedAt),
    items,
  };
}

export async function getActiveKitchenOrders() {
  const orders = await loadActiveOrders();
  const mapped = [];
  for (const o of orders) {
    const r = await toKitchenOrder(o);
    if (r.items.length > 0) mapped.push(r);
  }
  // Rush orders first, then oldest first (stable sort).
  mapped.sort((a, b) => {
    if (a.isRush !== b.isRush) return a.isRush ? -1 : 1;
    return a.startedAt.getTime() - b.startedAt.getTime();
  });
  return mapped;
}

/** Re-derive the order status and total after item changes (the same rules as before). */
async function syncOrderAfterItemChange(orderId: number) {
  const order = await prisma.order.findUnique({ where: { id: orderId }, include: { items: true } });
  if (!order) return;
  const items = order.items;
  const allCancelled = items.every((i) => i.status === 'CANCELLED');
  const allDone = items.every((i) => i.status === 'READY' || i.status === 'SERVED' || i.status === 'CANCELLED');
  const anyCooking = items.some((i) => i.status === 'COOKING');
  let status = order.status;
  if (allCancelled) status = 'CANCELLED';
  else if (allDone) status = 'READY';
  else if (anyCooking) status = 'COOKING';
  const total = items.filter((i) => i.status !== 'CANCELLED').reduce((a, i) => a + i.subtotal, 0);
  await prisma.order.update({ where: { id: orderId }, data: { status, totalAmount: total } });
}

export async function updateItemStatus(itemId: number, statusRaw: string) {
  const item = await prisma.orderItem.findUnique({ where: { id: itemId } });
  if (!item) throw new NotFoundError(`Không tìm thấy món ăn với ID: ${itemId}`);
  const status = statusRaw.toUpperCase();
  if (!isOneOf(ORDER_ITEM_STATUS, status)) throw new AppError(`Trạng thái món ăn không hợp lệ: ${statusRaw}`, 400);
  await prisma.orderItem.update({ where: { id: itemId }, data: { status } });
  if (status === 'CANCELLED' && item.status !== 'CANCELLED') await restoreStockForQuantity(item.menuItemId, item.quantity);
  await syncOrderAfterItemChange(item.orderId);
  const order = await loadOrder(item.orderId);
  realtime.notifyOrderStatus(order.id, order.session?.table.id ?? null, order.session?.table.tableNumber ?? 'Bàn', statusRaw, item.id);
  return toKitchenOrder(order);
}

export async function batchUpdateItemStatus(itemIds: number[], statusRaw: string) {
  if (itemIds.length === 0) return [];
  const status = statusRaw.toUpperCase();
  if (!isOneOf(ORDER_ITEM_STATUS, status)) throw new AppError(`Trạng thái món không hợp lệ: ${statusRaw}`, 400);
  const items = await prisma.orderItem.findMany({ where: { id: { in: itemIds } } });
  const orderIds = new Set<number>();
  for (const item of items) {
    await prisma.orderItem.update({ where: { id: item.id }, data: { status } });
    if (status === 'CANCELLED' && item.status !== 'CANCELLED') await restoreStockForQuantity(item.menuItemId, item.quantity);
    orderIds.add(item.orderId);
  }
  const results = [];
  for (const orderId of orderIds) {
    await syncOrderAfterItemChange(orderId);
    const order = await loadOrder(orderId);
    realtime.notifyOrderStatus(order.id, order.session?.table.id ?? null, order.session?.table.tableNumber ?? 'Bàn', statusRaw, null);
    results.push(await toKitchenOrder(order));
  }
  return results;
}

export async function batchToggleItemRush(itemIds: number[]) {
  if (itemIds.length === 0) return [];
  const items = await prisma.orderItem.findMany({ where: { id: { in: itemIds } } });
  const allRushed = items.every((i) => !!i.note && i.note.includes(RUSH));
  const orderIds = new Set<number>();
  for (const item of items) {
    const current = (item.note ?? '').trim();
    let note: string | null = item.note;
    if (allRushed) note = current.replace(RUSH, '').trim() || null;
    else if (!current.includes(RUSH)) note = current ? `${RUSH} ${current}` : RUSH;
    await prisma.orderItem.update({ where: { id: item.id }, data: { note } });
    orderIds.add(item.orderId);
  }
  const results = [];
  for (const id of orderIds) results.push(await toKitchenOrder(await loadOrder(id)));
  return results;
}

export async function updateOrderStatus(orderId: number, statusRaw: string) {
  const order = await loadOrder(orderId);
  const status = statusRaw.toUpperCase();
  if (!isOneOf(ORDER_STATUS, status)) throw new AppError(`Trạng thái đơn hàng không hợp lệ: ${statusRaw}`, 400);
  const itemStatus = ({ COOKING: 'COOKING', READY: 'READY', SERVED: 'SERVED', CANCELLED: 'CANCELLED' } as Record<string, string>)[status];
  await prisma.order.update({ where: { id: orderId }, data: { status } });
  if (itemStatus) {
    for (const item of order.items) {
      if (item.status === 'CANCELLED') continue;
      await prisma.orderItem.update({ where: { id: item.id }, data: { status: itemStatus } });
      if (itemStatus === 'CANCELLED') await restoreStockForQuantity(item.menuItemId, item.quantity);
    }
  }
  const updated = await loadOrder(orderId);
  realtime.notifyOrderStatus(updated.id, updated.session?.table.id ?? null, updated.session?.table.tableNumber ?? 'Bàn', statusRaw, updated.id);
  return toKitchenOrder(updated);
}

export async function toggleRushOrder(orderId: number) {
  const order = await loadOrder(orderId);
  const current = (order.note ?? '').trim();
  const note = current.includes(RUSH) ? current.replace(RUSH, '').trim() || null : current ? `${RUSH} ${current}` : RUSH;
  await prisma.order.update({ where: { id: orderId }, data: { note } });
  return toKitchenOrder(await loadOrder(orderId));
}

export async function getKitchenSummary() {
  const orders = await loadActiveOrders();
  let pending = 0;
  let cooking = 0;
  let ready = 0;
  let totalElapsed = 0;
  let onTime = 0;
  for (const o of orders) {
    if (o.status === 'CONFIRMED' || o.status === 'SUBMITTED') pending++;
    else if (o.status === 'COOKING') cooking++;
    else if (o.status === 'READY') ready++;
    const elapsed = elapsedSince(o.orderTime ?? o.createdAt);
    totalElapsed += elapsed;
    if (elapsed <= 900) onTime++; // SLA 15 minutes
  }
  let avgPrepTime = '0m 00s';
  let performanceRate = 100.0;
  if (orders.length > 0) {
    const avg = Math.floor(totalElapsed / orders.length);
    avgPrepTime = `${Math.floor(avg / 60)}m ${String(avg % 60).padStart(2, '0')}s`;
    performanceRate = Math.round((onTime / orders.length) * 100 * 10) / 10;
  }
  return { totalActiveOrders: orders.length, pendingOrders: pending, cookingOrders: cooking, readyOrders: ready, avgPrepTime, performanceRate };
}

const SESSION_STATUS_TEXT: Record<string, string> = { ACTIVE: 'Đang dùng bữa', COMPLETED: 'Đã thanh toán', CANCELLED: 'Đã hủy' };

export async function getTodayCookingHistory() {
  const orders = await prisma.order.findMany({
    where: { createdAt: { gte: vnStartOfDay(vnDateString()) } },
    include,
    orderBy: { createdAt: 'desc' },
  });
  const groups = new Map<string, KitchenOrder[]>();
  for (const o of orders) {
    const key = o.session ? `${o.session.table?.tableNumber ?? 'MANG_VE'}_SES_${o.session.id}` : `MANG_VE_ORD_${o.id}`;
    const list = groups.get(key) ?? [];
    list.push(o);
    groups.set(key, list);
  }
  const history = [];
  for (const tblOrders of groups.values()) {
    const session = tblOrders.find((o) => o.session)?.session ?? null;
    const table = session?.table ?? null;
    const sessionStatus = session ? (session.status ?? 'ACTIVE') : null;
    let readyCount = 0;
    let servedCount = 0;
    const items = [];
    for (const order of tblOrders) {
      for (const item of order.items) {
        if (!isKitchenItem(item)) continue;
        const status = item.status ?? 'PENDING';
        if (status === 'READY') readyCount++;
        if (status === 'SERVED') servedCount++;
        const { isRush, display } = splitRush(item.note);
        items.push({
          id: item.id,
          menuItemId: item.menuItem?.id ?? null,
          orderCode: order.orderCode ?? String(order.id),
          name: item.menuItem?.name ?? 'Món chưa đặt tên',
          imageUrl: item.menuItem?.imageUrl ?? null,
          quantity: item.quantity,
          note: display,
          isRush,
          status,
          statusText: itemStatusText(status, 'Đã xong (Chờ bưng)'),
          orderTime: order.orderTime ?? order.createdAt,
          completedTime: item.updatedAt ?? item.createdAt,
        });
      }
    }
    if (items.length === 0) continue;
    items.sort((a, b) => b.completedTime.getTime() - a.completedTime.getTime());
    history.push({
      tableId: table?.id ?? null,
      tableNumber: table?.tableNumber ?? 'Mang về',
      tableName: table ? table.name : 'Khách mang về',
      zoneName: table ? await resolveZoneName(table.zone) : 'Quầy',
      sessionId: session?.id ?? null,
      sessionCode: session ? `SES-${session.id}` : null,
      sessionStatus,
      sessionStatusText: sessionStatus ? (SESSION_STATUS_TEXT[sessionStatus] ?? 'Đang phục vụ') : null,
      totalItems: items.length,
      readyItems: readyCount,
      servedItems: servedCount,
      items,
    });
  }
  history.sort((a, b) => b.items[0].completedTime.getTime() - a.items[0].completedTime.getTime());
  return history;
}
