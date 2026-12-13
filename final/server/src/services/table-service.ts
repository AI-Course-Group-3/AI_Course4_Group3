import type { Prisma, RestaurantTable } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { env } from '../lib/env';
import { AppError, NotFoundError, conflict } from '../lib/errors';
import { generateDiningToken } from '../lib/jwt';
import type { TableStatus } from '../lib/enums';
import { fmtHHmm, minutesBetween } from '../lib/time';
import * as realtime from '../realtime/realtime-service';
import {
  ITEM_STATUS_TEXT_TABLE,
  clearDraftPrinted,
  decreaseStock,
  deductStockForQuantity,
  findActiveSession,
  findSessionOrders,
  isDrink,
  newOrderCode,
  newPreOrderCode,
  newQrToken,
  newSessionToken,
  recalcOrderTotal,
  restoreStockForQuantity,
  sessionTotal,
} from './dining-helpers';
import type { CreateTableInput, MergeTableInput, TransferTableInput, UpdateTableInput, UpdateTableStatusInput, WaiterAddOrderInput } from '../schemas/table';

// Port of RestaurantTableServiceImpl (manager table map, QR, status, transfer/merge, items at a table).

const STATUS_TEXT: Record<TableStatus, string> = {
  AVAILABLE: 'Bàn Trống',
  OCCUPIED: 'Đang Phục Vụ',
  DIRTY: 'Cần Dọn',
  RESERVED: 'Đã Đặt',
  BLOCKED: 'Đã Khóa / Bảo Trì',
};

const FALLBACK_ZONE_NAMES: Record<string, string> = { ZONE_1: 'Tầng 1 - Sảnh Chính', ZONE_2: 'Tầng 2 - Ban Công', VIP: 'Phòng VIP' };

export async function resolveZoneName(zoneCode: string | null): Promise<string> {
  if (!zoneCode) return 'Chưa phân khu';
  const zone = await prisma.zone.findUnique({ where: { zoneCode } });
  return zone ? zone.name : (FALLBACK_ZONE_NAMES[zoneCode] ?? zoneCode);
}

const BUFFER_BEFORE_MIN = 60;
const BUFFER_AFTER_MIN = 45;

export function buildQrUrl(table: Pick<RestaurantTable, 'id' | 'qrToken'>) {
  const base = env.APP_FRONTEND_URL.replace(/\/+$/, '');
  const target = `${base}/dining/welcome?table=${table.id}&token=${table.qrToken ?? ''}`;
  return `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(target)}`;
}

/** Full TableResponse incl. live session, bill, pending service requests and reservation buffer lock. */
export async function toTableResponse(tableIn: RestaurantTable) {
  const table = { ...tableIn };
  const zoneName = await resolveZoneName(table.zone);
  const now = new Date();
  let guests = 0;
  let currentBill = 0;
  let timeIn: string | null = null;
  let durationMinutes = 0;
  let activeSessionId: number | null = null;

  if (table.status === 'OCCUPIED') {
    const session = await findActiveSession(table.id);
    if (session) {
      activeSessionId = session.id;
      guests = session.guestCount ?? table.capacity;
      timeIn = fmtHHmm(session.startTime);
      durationMinutes = Math.max(0, minutesBetween(session.startTime, now));
      currentBill = sessionTotal(await findSessionOrders(session.id));
    }
  }

  const pending = await prisma.serviceRequest.findMany({ where: { tableId: table.id, status: 'PENDING' }, orderBy: { createdAt: 'desc' } });
  const latest = pending[0];

  let isBufferLocked = false;
  let bufferLockMinutesRemaining: number | null = null;
  let bufferLockTargetTime: string | null = null;
  let bufferLockCustomer: string | null = null;
  let bufferLockReservationId: number | null = null;
  let bufferLockBookingCode: string | null = null;
  let bufferLockPreOrderCount = 0;
  let bufferLockGuestCount: number | null = null;

  const confirmed = await prisma.reservation.findMany({
    where: { tableId: table.id, status: 'CONFIRMED' },
    include: { items: true },
    orderBy: { reservationTime: 'asc' },
  });
  let nextUpcoming: (typeof confirmed)[number] | null = null;
  let activeBuffer: (typeof confirmed)[number] | null = null;
  for (const r of confirmed) {
    const start = r.reservationTime.getTime() - BUFFER_BEFORE_MIN * 60000;
    const end = r.reservationTime.getTime() + BUFFER_AFTER_MIN * 60000;
    if (now.getTime() >= start && now.getTime() <= end) {
      activeBuffer = r;
      break;
    } else if (r.reservationTime > now && !nextUpcoming) {
      nextUpcoming = r;
    }
  }
  const pick = activeBuffer ?? nextUpcoming;
  if (pick) {
    isBufferLocked = Boolean(activeBuffer);
    bufferLockReservationId = pick.id;
    bufferLockBookingCode = pick.bookingCode;
    bufferLockMinutesRemaining = minutesBetween(now, pick.reservationTime);
    bufferLockTargetTime = fmtHHmm(pick.reservationTime);
    bufferLockCustomer = `${pick.customerName} (${pick.customerPhone})`;
    bufferLockGuestCount = pick.guestCount;
    bufferLockPreOrderCount = pick.items.reduce((a, it) => a + (it.quantity ?? 0), 0);
  }
  if (!isBufferLocked && table.status === 'RESERVED' && bufferLockTargetTime == null) {
    isBufferLocked = true;
    bufferLockTargetTime = table.reservedTime;
    bufferLockCustomer = table.reservationInfo;
  }

  let status = table.status as TableStatus;
  if (isBufferLocked) {
    if (status === 'AVAILABLE') status = 'RESERVED';
  } else if (status === 'RESERVED' && nextUpcoming) {
    // The next reservation is outside the lock window: the table is free until then.
    status = 'AVAILABLE';
    await prisma.restaurantTable.update({ where: { id: table.id }, data: { status: 'AVAILABLE' } });
  }

  return {
    id: table.id,
    code: table.tableNumber,
    tableNumber: table.tableNumber,
    name: table.tableNumber,
    zone: table.zone,
    zoneName,
    capacity: table.capacity,
    status,
    statusText: STATUS_TEXT[status] ?? status,
    guests,
    currentBill,
    timeIn,
    durationMinutes,
    activeSessionId,
    reservationInfo: table.reservationInfo,
    reservedTime: table.reservedTime,
    blockedReason: table.blockedReason,
    isBufferLocked,
    bufferLockMinutesRemaining,
    bufferLockTargetTime,
    bufferLockCustomer,
    bufferLockReservationId,
    bufferLockBookingCode,
    bufferLockPreOrderCount,
    bufferLockGuestCount,
    pendingServiceRequestId: latest ? latest.id : null,
    pendingServiceRequestType: latest ? latest.requestType : null,
    pendingServiceRequestNote: latest ? latest.note : null,
    pendingServiceRequestCreatedAt: latest ? fmtHHmm(latest.createdAt) : null,
    pendingServiceRequestElapsedMinutes: latest ? Math.max(0, minutesBetween(latest.createdAt, now)) : 0,
    pendingServiceRequestCount: pending.length,
    qrToken: table.qrToken,
    qrUrl: buildQrUrl(table),
    diningToken: null as string | null,
    isActive: table.isActive,
    updatedAt: table.updatedAt,
  };
}

async function findTableOr404(id: number, message = `Bàn ăn không tồn tại với ID: ${id}`) {
  const table = await prisma.restaurantTable.findUnique({ where: { id } });
  if (!table) throw new NotFoundError(message);
  return table;
}

export async function getTableSummary() {
  const [totalTables, capacity, occupiedTables, availableTables, reservedTables, blockedTables, sessions] = await Promise.all([
    prisma.restaurantTable.count({ where: { isActive: true } }),
    prisma.restaurantTable.aggregate({ where: { isActive: true }, _sum: { capacity: true } }),
    prisma.restaurantTable.count({ where: { isActive: true, status: 'OCCUPIED' } }),
    prisma.restaurantTable.count({ where: { isActive: true, status: 'AVAILABLE' } }),
    prisma.restaurantTable.count({ where: { isActive: true, status: 'RESERVED' } }),
    prisma.restaurantTable.count({ where: { isActive: true, status: 'BLOCKED' } }),
    prisma.diningSession.findMany({ where: { status: 'ACTIVE' } }),
  ]);
  return {
    totalTables,
    totalSeats: capacity._sum.capacity ?? 0,
    occupiedTables,
    occupiedGuests: sessions.reduce((a, s) => a + (s.guestCount ?? 0), 0),
    availableTables,
    reservedTables,
    blockedTables,
  };
}

export async function searchTables(keyword: string) {
  const k = keyword.toLowerCase();
  const tables = await prisma.restaurantTable.findMany({ where: { isActive: true }, orderBy: { tableNumber: 'asc' } });
  return tables.filter((t) => t.tableNumber.toLowerCase().includes(k) || (t.name ?? '').toLowerCase().includes(k));
}

export async function getTables(filter: { zone?: string; status?: TableStatus; search?: string }) {
  let tables: RestaurantTable[];
  const zone = filter.zone && filter.zone.toUpperCase() !== 'ALL' ? filter.zone : undefined;
  if (filter.search && filter.search.trim()) {
    tables = await searchTables(filter.search.trim());
  } else if (zone || filter.status) {
    tables = await prisma.restaurantTable.findMany({
      where: { isActive: true, ...(zone ? { zone } : {}), ...(filter.status ? { status: filter.status } : {}) },
      orderBy: { id: 'asc' },
    });
  } else {
    tables = await prisma.restaurantTable.findMany({ where: { isActive: true }, orderBy: { tableNumber: 'asc' } });
  }
  const result = [];
  for (const t of tables) result.push(await toTableResponse(t));
  return result;
}

export async function getTableById(id: number) {
  return toTableResponse(await findTableOr404(id));
}

export async function createTable(input: CreateTableInput) {
  const code = input.tableNumber.trim().toUpperCase();
  if (await prisma.restaurantTable.findUnique({ where: { tableNumber: code } })) {
    throw conflict(`Mã bàn '${code}' đã tồn tại trong hệ thống!`);
  }
  const saved = await prisma.restaurantTable.create({
    data: { tableNumber: code, name: code, zone: input.zone, capacity: input.capacity, status: 'AVAILABLE', qrToken: newQrToken(code), isActive: true },
  });
  return toTableResponse(saved);
}

export async function updateTable(id: number, input: UpdateTableInput) {
  const table = await findTableOr404(id);
  const code = input.tableNumber.trim().toUpperCase();
  if (await prisma.restaurantTable.findFirst({ where: { tableNumber: code, NOT: { id } } })) {
    throw conflict(`Mã bàn '${code}' đã tồn tại ở một bàn khác trong hệ thống!`);
  }
  if (table.status === 'OCCUPIED') {
    const session = await findActiveSession(id);
    if (session) {
      const current = session.guestCount ?? 1;
      if (input.capacity < current) {
        throw new AppError(`Không thể giảm sức chứa xuống ${input.capacity} chỗ vì bàn đang có ${current} khách đang ngồi dùng bữa!`, 400);
      }
    }
  }
  const updated = await prisma.restaurantTable.update({
    where: { id },
    data: { tableNumber: code, name: code, zone: input.zone, capacity: input.capacity },
  });
  return toTableResponse(updated);
}

export async function updateTableStatus(id: number, input: UpdateTableStatusInput) {
  const table = await findTableOr404(id);
  const target = input.status;
  const activeSession = await findActiveSession(id);

  if (table.status === 'OCCUPIED' && target !== 'OCCUPIED' && activeSession) {
    const orders = await prisma.order.findMany({ where: { sessionId: activeSession.id } });
    if (orders.some((o) => o.status !== 'CANCELLED')) {
      throw new AppError(
        'Bàn đang có đơn gọi món chưa hoàn tất thanh toán! Vui lòng thanh toán hóa đơn POS hoặc hủy đơn trước khi đổi trạng thái bàn.',
        400,
      );
    }
    await prisma.diningSession.update({ where: { id: activeSession.id }, data: { status: 'COMPLETED', endTime: new Date() } });
  }

  if (table.status === 'RESERVED' && target === 'OCCUPIED') {
    let list = await prisma.reservation.findMany({ where: { tableId: id, status: 'CONFIRMED' }, orderBy: { reservationTime: 'asc' } });
    if (list.length === 0) list = await prisma.reservation.findMany({ where: { tableId: id, status: 'PENDING' }, orderBy: { reservationTime: 'asc' } });
    if (list.length > 0) return checkInReservationForTable(id, list[0].id);
  }

  const data: Prisma.RestaurantTableUpdateInput = { status: target };
  if (target === 'OCCUPIED') {
    const now = new Date();
    const confirmed = await prisma.reservation.findMany({ where: { tableId: id, status: 'CONFIRMED' }, orderBy: { reservationTime: 'asc' } });
    const inWindow = confirmed.filter(
      (r) => now.getTime() > r.reservationTime.getTime() - BUFFER_BEFORE_MIN * 60000 && now.getTime() < r.reservationTime.getTime() + BUFFER_AFTER_MIN * 60000,
    );
    if (!input.forceOverride) {
      const r = inWindow[0];
      if (r) {
        const diff = minutesBetween(now, r.reservationTime);
        const prompt = diff > 0 ? `còn ${diff} phút nữa` : 'đã đến giờ hẹn';
        throw new AppError(
          `BÀN ĐANG ĐƯỢC KHÓA AN TOÀN! Bàn này đang giữ chỗ cho khách đặt: ${r.customerName} (${r.customerPhone} - ${r.guestCount} khách) lúc ${fmtHHmm(
            r.reservationTime,
          )} (${prompt}). Không thể xếp khách vãng lai trừ khi Quản lý chọn 'Mở cưỡng chế'!`,
          400,
        );
      }
    } else {
      for (const r of inWindow) {
        await prisma.reservation.update({
          where: { id: r.id },
          data: {
            status: 'CANCELLED',
            cancelReason: 'Tự động hủy do Quản lý mở cưỡng chế bàn cho khách vãng lai (Khách quá giờ hẹn / No-Show)',
            tableId: null,
          },
        });
        console.warn(`[BufferLock Override] Đã tự động hủy đơn đặt bàn #${r.id} (${r.bookingCode}) do Quản lý mở cưỡng chế bàn ${table.tableNumber}`);
      }
    }
    if (!activeSession) {
      await prisma.diningSession.create({
        data: {
          tableId: table.id,
          sessionToken: newSessionToken(table.tableNumber),
          status: 'ACTIVE',
          guestCount: input.guestsCount != null && input.guestsCount > 0 ? input.guestsCount : table.capacity,
          startTime: new Date(),
          note: input.forceOverride ? 'Quản lý mở cưỡng chế bỏ qua khóa an toàn đặt bàn' : 'Quản lý mở bàn trực tiếp',
        },
      });
    }
    Object.assign(data, { blockedReason: null, reservationInfo: null, reservedTime: null });
  } else if (target === 'BLOCKED') {
    Object.assign(data, { blockedReason: input.blockedReason ?? 'Bảo trì thiết bị', reservationInfo: null, reservedTime: null });
  } else if (target === 'RESERVED') {
    Object.assign(data, { reservationInfo: input.reservationInfo ?? null, reservedTime: input.reservedTime ?? 'Đặt lúc 19:30', blockedReason: null });
  } else {
    Object.assign(data, { blockedReason: null, reservationInfo: null, reservedTime: null });
  }
  const updated = await prisma.restaurantTable.update({ where: { id }, data });
  realtime.notifyTableUpdate(updated.id, updated.tableNumber, target, 'Cập nhật trạng thái bàn');
  return toTableResponse(updated);
}

export async function refreshQrToken(id: number) {
  const table = await findTableOr404(id);
  const updated = await prisma.restaurantTable.update({ where: { id }, data: { qrToken: newQrToken(table.tableNumber) } });
  return toTableResponse(updated);
}

/** Guest scans the table QR: returns the table and, when a session is open, a 4-hour dining token. */
export async function verifyQrToken(qrToken: string | undefined) {
  if (!qrToken || !qrToken.trim()) throw new AppError('Mã QR token không hợp lệ!', 400);
  const table = await prisma.restaurantTable.findFirst({ where: { qrToken: qrToken.trim() } });
  if (!table) throw new AppError('Mã QR không đúng hoặc bàn không tồn tại!', 404);
  if (!table.isActive) throw new AppError('Bàn ăn này hiện đang tạm ngưng phục vụ!', 403);
  if (table.status === 'BLOCKED') {
    throw new AppError(`Bàn ăn này hiện đang tạm khóa (${table.blockedReason ?? 'Bảo trì kỹ thuật'})! Vui lòng liên hệ nhân viên phục vụ.`, 403);
  }
  const response = await toTableResponse(table);
  response.diningToken = table.status === 'OCCUPIED' && response.activeSessionId != null ? generateDiningToken(table.id, table.tableNumber) : null;
  return response;
}

export async function deleteTable(id: number) {
  const table = await findTableOr404(id);
  if (table.status === 'OCCUPIED') throw new AppError('Không thể xóa bàn đang có khách phục vụ!', 409);
  await prisma.restaurantTable.update({ where: { id }, data: { isActive: false, tableNumber: `${table.tableNumber}_DEL_${table.id}` } });
}

export async function getTableActiveOrders(tableId: number) {
  const table = await findTableOr404(tableId, `Bàn không tồn tại: ${tableId}`);
  const zoneName = await resolveZoneName(table.zone);
  const session = await findActiveSession(tableId);
  if (!session) {
    return { tableId: table.id, tableNumber: table.tableNumber, tableName: table.tableNumber, zoneName, totalAmount: 0, totalItems: 0, items: [] };
  }
  const orders = await findSessionOrders(session.id);
  const items = [];
  let totalAmount = 0;
  let pending = 0;
  let cooking = 0;
  let ready = 0;
  let served = 0;
  for (const order of orders) {
    if (order.status === 'CANCELLED') continue;
    for (const item of order.items) {
      const s = item.status || 'PENDING';
      if (s === 'PENDING') pending += item.quantity;
      else if (s === 'COOKING') cooking += item.quantity;
      else if (s === 'READY') ready += item.quantity;
      else if (s === 'SERVED') served += item.quantity;
      if (s !== 'CANCELLED') totalAmount += item.subtotal;
      items.push({
        orderItemId: item.id,
        menuItemId: item.menuItem.id,
        orderId: order.id,
        orderCode: order.orderCode,
        itemName: item.menuItem.name,
        imageUrl: item.menuItem.imageUrl,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        subtotal: item.subtotal,
        note: item.note,
        status: s,
        statusText: ITEM_STATUS_TEXT_TABLE[s] ?? 'Chờ bếp nhận',
      });
    }
  }
  return {
    tableId: table.id,
    tableNumber: table.tableNumber,
    tableName: table.tableNumber,
    zoneName,
    sessionId: session.id,
    sessionToken: session.sessionToken,
    guestCount: session.guestCount,
    timeIn: fmtHHmm(session.startTime),
    durationMinutes: Math.max(0, minutesBetween(session.startTime)),
    totalItems: items.length,
    pendingItems: pending,
    cookingItems: cooking,
    readyItems: ready,
    servedItems: served,
    totalAmount,
    items,
  };
}

export async function resolveServiceRequest(requestId: number) {
  const req = await prisma.serviceRequest.findUnique({ where: { id: requestId }, include: { table: true } });
  if (!req) throw new NotFoundError(`Yêu cầu phục vụ không tồn tại với ID: ${requestId}`);
  await prisma.serviceRequest.update({ where: { id: requestId }, data: { status: 'RESOLVED' } });
  realtime.notifyServiceRequest(req.id, req.table.id, req.table.tableNumber, req.requestType, 'RESOLVED');
}

export async function resolveAllRequestsForTable(tableId: number) {
  await prisma.serviceRequest.updateMany({ where: { tableId, status: 'PENDING' }, data: { status: 'RESOLVED' } });
}

/** Manager adds dishes to a table from the table map (no stock deduction, same as before). */
export async function addItemsToTable(tableId: number, input: WaiterAddOrderInput) {
  const table = await findTableOr404(tableId);
  let session = await findActiveSession(tableId);
  if (!session) {
    session = await prisma.diningSession.create({
      data: { tableId, sessionToken: crypto.randomUUID(), guestCount: table.capacity ?? 2, startTime: new Date(), status: 'ACTIVE' },
    });
  }
  await clearDraftPrinted(session);
  const lines = [];
  let total = 0;
  let hasCooking = false;
  for (const req of input.items) {
    const menuItem = await prisma.menuItem.findUnique({ where: { id: req.menuItemId }, include: { category: true } });
    if (!menuItem) throw new NotFoundError(`Món ăn không tồn tại với ID: ${req.menuItemId}`);
    if (!menuItem.isAvailable) throw new AppError(`Món '${menuItem.name}' hiện đã tạm hết hàng!`, 400);
    const qty = req.quantity > 0 ? req.quantity : 1;
    const subtotal = menuItem.price * qty;
    total += subtotal;
    const drink = isDrink(menuItem);
    if (!drink) hasCooking = true;
    lines.push({ menuItemId: menuItem.id, quantity: qty, unitPrice: menuItem.price, subtotal, note: req.note ?? null, status: drink ? 'READY' : 'COOKING' });
  }
  await prisma.order.create({
    data: {
      sessionId: session.id,
      orderCode: newOrderCode(table.tableNumber),
      orderTime: new Date(),
      note: input.note ?? null,
      status: hasCooking ? 'CONFIRMED' : 'READY',
      totalAmount: total,
      items: { create: lines },
    },
  });
  if (table.status !== 'OCCUPIED') await prisma.restaurantTable.update({ where: { id: tableId }, data: { status: 'OCCUPIED' } });
  return getTableActiveOrders(tableId);
}

async function tableIdOfOrderItem(orderId: number) {
  const order = await prisma.order.findUnique({ where: { id: orderId }, include: { session: { include: { table: true } } } });
  return order ? { order, table: order.session.table } : null;
}

export async function updateOrderItemQuantity(orderItemId: number, quantity: number | undefined) {
  if (quantity == null || quantity <= 0) {
    throw new AppError('Số lượng món phải lớn hơn 0! Để hủy món, vui lòng chọn thao tác Hủy món.', 400);
  }
  const item = await prisma.orderItem.findUnique({ where: { id: orderItemId } });
  if (!item) throw new NotFoundError(`Không tìm thấy món ăn với ID: ${orderItemId}`);
  if (item.status === 'CANCELLED') throw new AppError('Món ăn này đã bị hủy, không thể chỉnh sửa số lượng!', 400);
  const diff = quantity - item.quantity;
  if (diff < 0) await restoreStockForQuantity(item.menuItemId, -diff);
  else if (diff > 0) await deductStockForQuantity(item.menuItemId, diff);
  await prisma.orderItem.update({ where: { id: orderItemId }, data: { quantity, subtotal: item.unitPrice * quantity } });
  await recalcOrderTotal(item.orderId, false);
  const ctx = await tableIdOfOrderItem(item.orderId);
  return ctx ? getTableActiveOrders(ctx.table.id) : {};
}

export async function cancelOrderItem(orderItemId: number, reason: string | undefined) {
  const item = await prisma.orderItem.findUnique({ where: { id: orderItemId } });
  if (!item) throw new NotFoundError(`Không tìm thấy món ăn với ID: ${orderItemId}`);
  if (item.status === 'CANCELLED') throw new AppError('Món ăn này đã được hủy trước đó!', 400);
  const reasonStr = reason && reason.trim() ? reason.trim() : 'Quản lý hủy';
  await prisma.orderItem.update({
    where: { id: orderItemId },
    data: { status: 'CANCELLED', note: `${item.note ? `${item.note} - ` : ''}[HỦY BỞI QUẢN LÝ: ${reasonStr}]` },
  });
  await restoreStockForQuantity(item.menuItemId, item.quantity);
  await recalcOrderTotal(item.orderId, true);
  const ctx = await tableIdOfOrderItem(item.orderId);
  if (ctx) realtime.notifyOrderStatus(ctx.order.id, ctx.table.id, ctx.table.tableNumber, 'CANCELLED', item.id);
  return ctx ? getTableActiveOrders(ctx.table.id) : {};
}

/** Check in a reservation at a table: open the session and load its pre-ordered dishes as a first order. */
export async function checkInReservationForTable(tableId: number, reservationId?: number | null) {
  const table = await findTableOr404(tableId, `Bàn không tồn tại với ID: ${tableId}`);
  let reservation = reservationId != null ? await prisma.reservation.findUnique({ where: { id: reservationId } }) : null;
  if (!reservation) {
    reservation =
      (await prisma.reservation.findFirst({ where: { tableId, status: 'CONFIRMED' }, orderBy: { reservationTime: 'asc' } })) ??
      (await prisma.reservation.findFirst({ where: { tableId, status: 'PENDING' }, orderBy: { reservationTime: 'asc' } }));
  }
  if (reservation && reservation.status === 'CANCELLED') throw new AppError('Đơn đặt bàn này đã bị hủy, không thể nhận bàn!', 400);

  let session = await findActiveSession(tableId);
  if (!session) {
    session = await prisma.diningSession.create({
      data: {
        tableId,
        sessionToken: newSessionToken(table.tableNumber),
        status: 'ACTIVE',
        guestCount: reservation && reservation.guestCount > 0 ? reservation.guestCount : table.capacity,
        startTime: new Date(),
        note: reservation ? `Khách đặt trước: ${reservation.customerName} (${reservation.bookingCode})` : 'Mở bàn đón khách',
      },
    });
  }

  if (reservation) {
    const preItems = await prisma.reservationItem.findMany({
      where: { reservationId: reservation.id },
      include: { menuItem: { include: { category: true } } },
    });
    const lines = [];
    let total = 0;
    let hasCooking = false;
    for (const ri of preItems) {
      if (!ri.quantity || ri.quantity <= 0) continue;
      let menuItem = ri.menuItem;
      if (menuItem.remainingStock != null) {
        const updated = await decreaseStock(menuItem, ri.quantity);
        menuItem = { ...menuItem, ...updated };
        realtime.notifyMenuItemAvailability(menuItem.id, menuItem.name, menuItem.isAvailable, menuItem.remainingStock);
      }
      const unitPrice = ri.unitPrice ?? menuItem.price;
      const subtotal = unitPrice * ri.quantity;
      const ready = isDrink(menuItem) || menuItem.station.toUpperCase() === 'WAITER';
      if (!ready) hasCooking = true;
      lines.push({ menuItemId: menuItem.id, quantity: ri.quantity, unitPrice, subtotal, note: ri.note ?? 'Món đặt trước', status: ready ? 'READY' : 'COOKING' });
      total += subtotal;
    }
    if (lines.length > 0) {
      await prisma.order.create({
        data: {
          sessionId: session.id,
          orderCode: newPreOrderCode(),
          orderTime: new Date(),
          note: `Món đặt trước - Đơn #${reservation.bookingCode}`,
          status: hasCooking ? 'CONFIRMED' : 'READY',
          totalAmount: total,
          items: { create: lines },
        },
      });
    }
    await prisma.reservation.update({ where: { id: reservation.id }, data: { status: 'COMPLETED' } });
  }
  const updated = await prisma.restaurantTable.update({
    where: { id: tableId },
    data: { status: 'OCCUPIED', reservationInfo: null, reservedTime: null, blockedReason: null },
  });
  return toTableResponse(updated);
}

export async function transferTable(input: TransferTableInput) {
  if (input.sourceTableId === input.targetTableId) throw new AppError('Không thể chuyển bàn sang chính nó!', 400);
  const source = await findTableOr404(input.sourceTableId, `Bàn nguồn không tồn tại với ID: ${input.sourceTableId}`);
  const target = await findTableOr404(input.targetTableId, `Bàn đích không tồn tại với ID: ${input.targetTableId}`);
  if (target.status !== 'AVAILABLE') {
    throw new AppError(`Bàn đích (${target.tableNumber}) phải ở trạng thái Trống (AVAILABLE) mới có thể chuyển đến!`, 400);
  }
  const now = Date.now();
  const targetRes = await prisma.reservation.findMany({ where: { tableId: target.id, status: 'CONFIRMED' }, orderBy: { reservationTime: 'asc' } });
  for (const r of targetRes) {
    const t = r.reservationTime.getTime();
    if (t > now - 15 * 60000 && t < now + 60 * 60000) {
      throw new AppError(`Bàn đích đang trong khung giờ khóa an toàn cho đơn đặt bàn #${r.bookingCode} lúc ${fmtHHmm(r.reservationTime)}!`, 400);
    }
  }
  const session = await findActiveSession(source.id);
  if (!session) throw new AppError('Bàn nguồn hiện không có phiên ăn đang hoạt động!', 400);
  const reasonStr = input.reason && input.reason.trim() ? ` (Lý do: ${input.reason.trim()})` : '';
  const note = `[CHUYỂN TỪ ${source.tableNumber} SANG ${target.tableNumber} lúc ${fmtHHmm(new Date())}${reasonStr}]`;
  await prisma.diningSession.update({
    where: { id: session.id },
    data: { tableId: target.id, note: session.note ? `${session.note} | ${note}` : note },
  });
  await prisma.serviceRequest.updateMany({ where: { tableId: source.id, status: 'PENDING' }, data: { tableId: target.id } });
  const markDirty = input.markSourceDirty ?? true;
  const sourceStatus = markDirty ? 'DIRTY' : 'AVAILABLE';
  await prisma.restaurantTable.update({ where: { id: source.id }, data: { status: sourceStatus } });
  const updatedTarget = await prisma.restaurantTable.update({ where: { id: target.id }, data: { status: 'OCCUPIED' } });
  realtime.notifyTableUpdate(source.id, source.tableNumber, sourceStatus, `Chuyển bàn sang ${target.tableNumber}`);
  realtime.notifyTableUpdate(target.id, target.tableNumber, 'OCCUPIED', `Nhận bàn chuyển từ ${source.tableNumber}`);
  return toTableResponse(updatedTarget);
}

export async function mergeTables(input: MergeTableInput) {
  if (input.sourceTableId === input.targetTableId) throw new AppError('Không thể gộp một bàn vào chính nó!', 400);
  const source = await findTableOr404(input.sourceTableId, `Bàn nguồn không tồn tại với ID: ${input.sourceTableId}`);
  const target = await findTableOr404(input.targetTableId, `Bàn đích không tồn tại với ID: ${input.targetTableId}`);
  if (source.status !== 'OCCUPIED') throw new AppError(`Bàn nguồn (${source.tableNumber}) không có khách đang ngồi (OCCUPIED)!`, 400);
  if (target.status !== 'OCCUPIED') throw new AppError(`Bàn đích (${target.tableNumber}) không có khách đang ngồi (OCCUPIED)!`, 400);
  const sourceSession = await findActiveSession(source.id);
  if (!sourceSession) throw new AppError('Bàn nguồn không có phiên ăn đang hoạt động!', 400);
  const targetSession = await findActiveSession(target.id);
  if (!targetSession) throw new AppError('Bàn đích không có phiên ăn đang hoạt động!', 400);
  const time = fmtHHmm(new Date());
  const reasonStr = input.reason && input.reason.trim() ? ` (Lý do: ${input.reason.trim()})` : '';
  const mergeTag = `[Gộp từ ${source.tableNumber}]`;

  await prisma.$transaction(async (tx) => {
    const sourceOrders = await tx.order.findMany({ where: { sessionId: sourceSession.id } });
    for (const o of sourceOrders) {
      await tx.order.update({ where: { id: o.id }, data: { sessionId: targetSession.id, note: o.note ? `${o.note} ${mergeTag}` : mergeTag } });
    }
    const mergeNote = `[GỘP TỪ ${source.tableNumber} lúc ${time}${reasonStr}]`;
    await tx.diningSession.update({
      where: { id: targetSession.id },
      data: {
        guestCount: (targetSession.guestCount ?? 0) + (sourceSession.guestCount ?? 0),
        note: targetSession.note ? `${targetSession.note} | ${mergeNote}` : mergeNote,
      },
    });
    const closeNote = `[ĐÃ GỘP VÀO BÀN ${target.tableNumber} lúc ${time}]`;
    await tx.diningSession.update({
      where: { id: sourceSession.id },
      data: { status: 'COMPLETED', endTime: new Date(), note: sourceSession.note ? `${sourceSession.note} | ${closeNote}` : closeNote },
    });
    const pending = await tx.serviceRequest.findMany({ where: { tableId: source.id, status: 'PENDING' } });
    for (const r of pending) {
      await tx.serviceRequest.update({ where: { id: r.id }, data: { tableId: target.id, note: `${r.note ? `${r.note} ` : ''}${mergeTag}` } });
    }
  });
  const markDirty = input.markSourceDirty ?? true;
  const sourceStatus = markDirty ? 'DIRTY' : 'AVAILABLE';
  await prisma.restaurantTable.update({ where: { id: source.id }, data: { status: sourceStatus } });
  const updatedTarget = await prisma.restaurantTable.update({ where: { id: target.id }, data: { status: 'OCCUPIED' } });
  realtime.notifyTableUpdate(source.id, source.tableNumber, sourceStatus, `Đã gộp vào ${target.tableNumber}`);
  realtime.notifyTableUpdate(target.id, target.tableNumber, 'OCCUPIED', `Đã gộp từ ${source.tableNumber}`);
  return toTableResponse(updatedTarget);
}
