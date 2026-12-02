import type { RestaurantTable } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError, NotFoundError } from '../lib/errors';
import { fmtHHmm, minutesBetween } from '../lib/time';
import * as realtime from '../realtime/realtime-service';
import type { CloseEmptySessionInput, MergeTableInput, OpenTableInput, TransferTableInput, WaiterAddOrderInput } from '../schemas/table';
import { clearDraftPrinted, decreaseStock, findActiveSession, findSessionOrders, isDrink, newOrderCode, newPreOrderCode, newSessionToken } from './dining-helpers';
import { resolveZoneName } from './table-service';

// Port of WaiterServiceImpl (floor plan, open / clean / transfer / merge tables, deliver food, add orders, request bill).

async function findTable(id: number, message = `Bàn không tồn tại: ${id}`) {
  const t = await prisma.restaurantTable.findUnique({ where: { id } });
  if (!t) throw new NotFoundError(message);
  return t;
}

const pendingRequests = (tableId: number) =>
  prisma.serviceRequest.findMany({ where: { tableId, status: 'PENDING' }, orderBy: { createdAt: 'desc' } });

export async function toWaiterTable(tableIn: RestaurantTable) {
  const table = (await prisma.restaurantTable.findUnique({ where: { id: tableIn.id } })) ?? tableIn;
  const zoneName = await resolveZoneName(table.zone);
  let actualGuests = 0;
  let orderTotal = 0;
  let duration: string | null = null;
  let durationMinutes = 0;
  const items = [];
  let readyCount = 0;
  let cookingCount = 0;
  let servedCount = 0;
  const session = await findActiveSession(table.id);
  if (session) {
    actualGuests = session.guestCount ?? table.capacity;
    durationMinutes = Math.max(0, minutesBetween(session.startTime));
    duration = `${durationMinutes} phút`;
    for (const order of await findSessionOrders(session.id)) {
      if (order.status === 'CANCELLED') continue;
      for (const item of order.items) {
        if (item.status !== 'CANCELLED') orderTotal += item.subtotal;
        if (item.status === 'READY') readyCount += item.quantity;
        else if (item.status === 'COOKING') cookingCount += item.quantity;
        else if (item.status === 'SERVED') servedCount += item.quantity;
        items.push({
          orderItemId: item.id,
          name: item.menuItem?.name ?? 'Món ăn',
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          subtotal: item.subtotal,
          status: item.status ?? 'PENDING',
          note: item.note,
        });
      }
    }
  }
  const calls = await pendingRequests(table.id);
  const isCalling = calls.length > 0;
  const callNote = isCalling ? calls[0].note : null;
  const isBillRequest = calls.some((r) => r.requestType.toUpperCase() === 'BILL');
  let status: string = table.status;
  let statusNote = '';
  if (table.status === 'AVAILABLE') statusNote = 'Bàn sạch sẽ, sẵn sàng đón khách.';
  else if (table.status === 'DIRTY') statusNote = 'Khách đã thanh toán rời đi. Cần thu dọn đĩa.';
  else if (table.status === 'RESERVED') statusNote = `Khách đặt hẹn lúc: ${table.reservedTime ?? 'Hôm nay'}`;
  else if (isBillRequest) {
    status = 'AWAITING_PAYMENT';
    statusNote = 'Đã báo Thu ngân - Chờ in phiếu tạm tính & quẹt thẻ POS';
  } else if (isCalling) {
    status = 'CALLING';
    statusNote = callNote ?? 'Khách yêu cầu hỗ trợ tại bàn';
  } else if (readyCount > 0) {
    status = 'FOOD_READY';
    statusNote = 'Bếp KDS đã nấu xong món. Chờ bưng ra bàn!';
  } else if (table.status === 'OCCUPIED') {
    statusNote = cookingCount > 0 ? 'Đang ăn & chờ bếp ra thêm món' : 'Đang dùng bữa';
  }
  return {
    id: table.id,
    tableNumber: table.tableNumber,
    name: table.name,
    zone: table.zone,
    zoneName,
    capacity: table.capacity,
    actualGuests,
    status,
    statusNote,
    duration,
    durationMinutes,
    orderTotal,
    reservationInfo: table.reservationInfo,
    reservedTime: table.reservedTime,
    blockedReason: table.blockedReason,
    qrToken: table.qrToken,
    calling: isCalling,
    callNote,
    callTime: 'Vừa gọi',
    activeRequestId: isCalling ? calls[0].id : null,
    totalItems: items.length,
    readyItems: readyCount,
    cookingItems: cookingCount,
    servedItems: servedCount,
    items,
  };
}

export async function getFloorPlan(zone?: string) {
  const tables =
    zone && zone.toUpperCase() !== 'ALL'
      ? await prisma.restaurantTable.findMany({ where: { zone, isActive: true }, orderBy: { id: 'asc' } })
      : await prisma.restaurantTable.findMany({ where: { isActive: true }, orderBy: { tableNumber: 'asc' } });
  const result = [];
  for (const t of tables) result.push(await toWaiterTable(t));
  return result;
}

export async function openTableSession(tableId: number, input: OpenTableInput | undefined) {
  const table = await findTable(tableId);
  if (table.status !== 'AVAILABLE' && table.status !== 'RESERVED') {
    throw new AppError('Chỉ có thể mở phiên cho bàn đang Trống hoặc bàn Đặt Trước!', 400);
  }
  const soldOutEvents: { id: number; name: string; isAvailable: boolean; remainingStock: number | null }[] = [];
  await prisma.$transaction(async (tx) => {
    const reservation =
      (await tx.reservation.findFirst({ where: { tableId, status: 'CONFIRMED' }, orderBy: { reservationTime: 'asc' } })) ??
      (await tx.reservation.findFirst({ where: { tableId, status: 'PENDING' }, orderBy: { reservationTime: 'asc' } }));
    let sessionNote = input?.note ?? null;
    if (reservation) {
      sessionNote = `Khách đặt trước: ${reservation.customerName} (${reservation.bookingCode})`;
      await tx.reservation.update({ where: { id: reservation.id }, data: { status: 'COMPLETED' } });
    } else if (table.status === 'RESERVED' && sessionNote == null && table.reservationInfo != null) {
      sessionNote = `Khách đặt trước: ${table.reservationInfo}`;
    }
    let session = await findActiveSession(tableId, tx);
    if (!session) {
      const guests = input?.guestCount && input.guestCount > 0 ? input.guestCount : (reservation?.guestCount ?? table.capacity);
      session = await tx.diningSession.create({
        data: { tableId, sessionToken: newSessionToken(table.tableNumber), status: 'ACTIVE', guestCount: guests, startTime: new Date(), note: sessionNote },
      });
    }
    if (reservation) {
      const preItems = await tx.reservationItem.findMany({
        where: { reservationId: reservation.id },
        include: { menuItem: { include: { category: true } } },
      });
      const rows = [];
      let total = 0;
      let hasCooking = false;
      for (const r of preItems) {
        if (!r.quantity || r.quantity <= 0) continue;
        const menuItem = r.menuItem;
        if (menuItem.remainingStock != null) {
          const updated = await decreaseStock(menuItem, r.quantity, tx);
          soldOutEvents.push({ id: updated.id, name: updated.name, isAvailable: updated.isAvailable, remainingStock: updated.remainingStock });
        }
        const unitPrice = r.unitPrice ?? menuItem.price;
        const subtotal = unitPrice * r.quantity;
        const ready = isDrink(menuItem) || menuItem.station.toUpperCase() === 'WAITER';
        if (!ready) hasCooking = true;
        rows.push({ menuItemId: menuItem.id, quantity: r.quantity, unitPrice, subtotal, note: r.note ?? 'Món đặt trước', status: ready ? 'READY' : 'COOKING' });
        total += subtotal;
      }
      if (rows.length > 0) {
        await tx.order.create({
          data: {
            sessionId: session.id,
            orderCode: newPreOrderCode(),
            orderTime: new Date(),
            note: `Món đặt trước - Đơn #${reservation.bookingCode}`,
            status: hasCooking ? 'CONFIRMED' : 'READY',
            totalAmount: total,
            items: { create: rows },
          },
        });
      }
    }
    await tx.restaurantTable.update({
      where: { id: tableId },
      data: { status: 'OCCUPIED', reservationInfo: null, reservedTime: null, blockedReason: null },
    });
  });
  for (const e of soldOutEvents) realtime.notifyMenuItemAvailability(e.id, e.name, e.isAvailable, e.remainingStock);
  realtime.notifyTableUpdate(table.id, table.tableNumber, 'OCCUPIED', 'Mở bàn đón khách');
  return toWaiterTable(table);
}

export async function completeCleaning(tableId: number) {
  const table = await findTable(tableId);
  await prisma.restaurantTable.update({ where: { id: tableId }, data: { status: 'AVAILABLE' } });
  const session = await findActiveSession(tableId);
  if (session) await prisma.diningSession.update({ where: { id: session.id }, data: { status: 'COMPLETED', endTime: new Date() } });
  await prisma.serviceRequest.updateMany({ where: { tableId, status: 'PENDING' }, data: { status: 'RESOLVED' } });
  realtime.notifyTableUpdate(table.id, table.tableNumber, 'AVAILABLE', 'Đã dọn sạch bàn');
  return toWaiterTable(table);
}

export async function transferTable(input: TransferTableInput) {
  const source = await findTable(input.sourceTableId, `Bàn nguồn không tồn tại: ${input.sourceTableId}`);
  const target = await findTable(input.targetTableId, `Bàn đích không tồn tại: ${input.targetTableId}`);
  if (target.status !== 'AVAILABLE') throw new AppError('Bàn đích phải là bàn Trống (AVAILABLE) mới có thể chuyển đến!', 400);
  const session = await findActiveSession(source.id);
  if (!session) throw new AppError('Bàn nguồn hiện không có phiên ăn đang hoạt động!', 400);
  const tag = `[CHUYỂN TỪ ${source.tableNumber} SANG ${target.tableNumber} lúc ${fmtHHmm(new Date())}]`;
  await prisma.$transaction([
    prisma.diningSession.update({ where: { id: session.id }, data: { tableId: target.id, note: session.note ? `${session.note} ${tag}` : tag } }),
    prisma.serviceRequest.updateMany({ where: { tableId: source.id, status: 'PENDING' }, data: { tableId: target.id } }),
    prisma.restaurantTable.update({ where: { id: source.id }, data: { status: 'DIRTY' } }),
    prisma.restaurantTable.update({ where: { id: target.id }, data: { status: 'OCCUPIED' } }),
  ]);
  realtime.notifyTableUpdate(source.id, source.tableNumber, 'DIRTY', `Chuyển bàn sang ${target.tableNumber}`);
  realtime.notifyTableUpdate(target.id, target.tableNumber, 'OCCUPIED', `Nhận bàn chuyển từ ${source.tableNumber}`);
}

export async function mergeTables(input: MergeTableInput) {
  if (input.sourceTableId === input.targetTableId) throw new AppError('Không thể gộp một bàn vào chính nó!', 400);
  const source = await findTable(input.sourceTableId, `Bàn nguồn không tồn tại: ${input.sourceTableId}`);
  const target = await findTable(input.targetTableId, `Bàn đích không tồn tại: ${input.targetTableId}`);
  if (source.status !== 'OCCUPIED') throw new AppError(`Bàn nguồn (${source.tableNumber}) không có khách đang ngồi!`, 400);
  if (target.status !== 'OCCUPIED') throw new AppError(`Bàn đích (${target.tableNumber}) không có khách đang ngồi!`, 400);
  const sourceSession = await findActiveSession(source.id);
  if (!sourceSession) throw new AppError('Bàn nguồn không có phiên ăn đang hoạt động!', 400);
  const targetSession = await findActiveSession(target.id);
  if (!targetSession) throw new AppError('Bàn đích không có phiên ăn đang hoạt động!', 400);
  const time = fmtHHmm(new Date());
  const reasonStr = input.reason && input.reason.trim() ? ` (Lý do: ${input.reason.trim()})` : '';
  const mergeTag = `[Gộp từ ${source.tableNumber}]`;
  const markDirty = input.markSourceDirty !== false;
  await prisma.$transaction(async (tx) => {
    const orders = await tx.order.findMany({ where: { sessionId: sourceSession.id } });
    for (const o of orders) {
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
    const reqs = await tx.serviceRequest.findMany({ where: { tableId: source.id, status: 'PENDING' } });
    for (const r of reqs) {
      await tx.serviceRequest.update({ where: { id: r.id }, data: { tableId: target.id, note: `${r.note ? `${r.note} ` : ''}${mergeTag}` } });
    }
    await tx.restaurantTable.update({ where: { id: source.id }, data: { status: markDirty ? 'DIRTY' : 'AVAILABLE' } });
    await tx.restaurantTable.update({ where: { id: target.id }, data: { status: 'OCCUPIED' } });
  });
  realtime.notifyTableUpdate(source.id, source.tableNumber, markDirty ? 'DIRTY' : 'AVAILABLE', `Đã gộp vào ${target.tableNumber}`);
  realtime.notifyTableUpdate(target.id, target.tableNumber, 'OCCUPIED', `Đã gộp từ ${source.tableNumber}`);
}

async function markOrderServedIfDone(orderId: number) {
  const items = await prisma.orderItem.findMany({ where: { orderId } });
  if (items.every((i) => i.status === 'SERVED' || i.status === 'CANCELLED')) {
    await prisma.order.update({ where: { id: orderId }, data: { status: 'SERVED' } });
  }
}

export async function confirmDeliverSingleItem(tableId: number, orderItemId: number) {
  const item = await prisma.orderItem.findUnique({ where: { id: orderItemId } });
  if (!item) throw new NotFoundError(`Không tìm thấy món ăn với ID: ${orderItemId}`);
  if (item.status !== 'READY') throw new AppError('Chỉ có thể xác nhận bưng món khi Bếp/Quầy đã chuẩn bị xong (READY)!', 400);
  await prisma.orderItem.update({ where: { id: orderItemId }, data: { status: 'SERVED' } });
  await markOrderServedIfDone(item.orderId);
  const table = await findTable(tableId);
  realtime.notifyOrderStatus(item.orderId, tableId, table.tableNumber, 'SERVED', { itemId: orderItemId });
  realtime.notifyTableUpdate(table.id, table.tableNumber, table.status, 'Đã bưng món lên bàn');
  return toWaiterTable(table);
}

export async function confirmDeliverFood(tableId: number) {
  const session = await findActiveSession(tableId);
  if (session) {
    for (const order of await findSessionOrders(session.id)) {
      const ready = order.items.filter((i) => i.status === 'READY');
      if (ready.length === 0) continue;
      await prisma.orderItem.updateMany({ where: { id: { in: ready.map((i) => i.id) } }, data: { status: 'SERVED' } });
      await markOrderServedIfDone(order.id);
    }
  }
  const table = await findTable(tableId, 'Bàn không tồn tại');
  realtime.notifyOrderStatus(null, tableId, table.tableNumber, 'SERVED', 'Đã bưng toàn bộ món');
  realtime.notifyTableUpdate(table.id, table.tableNumber, table.status, 'Đã bưng toàn bộ món lên bàn');
  return toWaiterTable(table);
}

export async function resolveServiceRequest(requestId: number) {
  const req = await prisma.serviceRequest.findUnique({ where: { id: requestId }, include: { table: true } });
  if (!req) throw new NotFoundError(`Yêu cầu chuông gọi không tồn tại: ${requestId}`);
  await prisma.serviceRequest.update({ where: { id: requestId }, data: { status: 'RESOLVED' } });
  realtime.notifyServiceRequest(req.id, req.table?.id ?? null, req.table?.tableNumber ?? 'N/A', req.requestType, 'RESOLVED');
}

export async function requestPayment(tableId: number) {
  const table = await findTable(tableId);
  if (table.status !== 'OCCUPIED') throw new AppError('Chỉ có thể yêu cầu thanh toán cho bàn đang có khách dùng bữa (OCCUPIED)!', 400);
  const session = await findActiveSession(tableId);
  if (!session) throw new AppError('Bàn không có phiên ăn đang hoạt động!', 400);
  const orders = await findSessionOrders(session.id);
  const hasItems = orders.filter((o) => o.status !== 'CANCELLED').some((o) => o.items.some((i) => i.status !== 'CANCELLED'));
  if (!hasItems) {
    throw new AppError(
      'Bàn chưa gọi món ăn nào (0đ), không thể gửi yêu cầu tính tiền sang Thu ngân! Vui lòng đóng bàn nếu khách không dùng món.',
      400,
    );
  }
  const pending = await pendingRequests(tableId);
  if (!pending.some((r) => r.requestType.toUpperCase() === 'BILL')) {
    await prisma.serviceRequest.create({
      data: { tableId, sessionId: session.id, requestType: 'BILL', note: 'Khách yêu cầu tính tiền & in hóa đơn POS', status: 'PENDING' },
    });
  }
  realtime.notifyPaymentUpdate(null, table.id, table.tableNumber, 'PAYMENT_REQUEST', { tableId: table.id, tableNumber: table.tableNumber });
  realtime.notifyTableUpdate(table.id, table.tableNumber, 'AWAITING_PAYMENT', 'Yêu cầu thanh toán');
  return toWaiterTable(table);
}

export async function addOrderToTable(tableId: number, input: WaiterAddOrderInput) {
  const table = await findTable(tableId, `Bàn ăn không tồn tại với ID: ${tableId}`);
  const stockEvents: { id: number; name: string; isAvailable: boolean; remainingStock: number | null }[] = [];
  const result = await prisma.$transaction(async (tx) => {
    const session = await findActiveSession(tableId, tx);
    if (!session) {
      throw new AppError(`Bàn ${table.tableNumber} chưa được mở phiên phục vụ (chưa có khách)! Vui lòng Mở Bàn trước khi gọi món.`, 400);
    }
    await clearDraftPrinted(session, tx);
    let total = 0;
    let hasCooking = false;
    const waiterItemNames: string[] = [];
    const rows = [];
    for (const req of input.items) {
      const menuItem = await tx.menuItem.findUnique({ where: { id: req.menuItemId }, include: { category: true } });
      if (!menuItem) throw new NotFoundError(`Món ăn không tồn tại với ID: ${req.menuItemId}`);
      if (!menuItem.isAvailable) throw new AppError(`Món '${menuItem.name}' hiện đã tạm hết hàng!`, 400);
      const qty = req.quantity > 0 ? req.quantity : 1;
      if (menuItem.remainingStock != null && menuItem.remainingStock < qty) {
        throw new AppError(`Món '${menuItem.name}' chỉ còn lại ${menuItem.remainingStock} phần! Vui lòng chọn lại số lượng.`, 400);
      }
      const updated = await decreaseStock(menuItem, qty, tx);
      if (updated.remainingStock != null || !updated.isAvailable) {
        stockEvents.push({ id: updated.id, name: updated.name, isAvailable: updated.isAvailable, remainingStock: updated.remainingStock });
      }
      const subtotal = menuItem.price * qty;
      total += subtotal;
      const waiterStation = menuItem.station.toUpperCase() === 'WAITER' || isDrink(menuItem);
      if (waiterStation) waiterItemNames.push(`${qty}x ${menuItem.name}`);
      else hasCooking = true;
      rows.push({ menuItemId: menuItem.id, quantity: qty, unitPrice: menuItem.price, subtotal, note: req.note, status: waiterStation ? 'READY' : 'COOKING' });
    }
    const order = await tx.order.create({
      data: {
        sessionId: session.id,
        orderCode: newOrderCode(table.tableNumber),
        orderTime: new Date(),
        note: input.note,
        status: hasCooking ? 'CONFIRMED' : 'READY',
        totalAmount: total,
        items: { create: rows },
      },
    });
    if (table.status !== 'OCCUPIED') await tx.restaurantTable.update({ where: { id: tableId }, data: { status: 'OCCUPIED' } });
    return { order, hasCooking, waiterItemNames, itemsCount: rows.length };
  });
  for (const e of stockEvents) realtime.notifyMenuItemAvailability(e.id, e.name, e.isAvailable, e.remainingStock);
  if (result.hasCooking) {
    realtime.notifyKitchenOrder(result.order.id, table.tableNumber, 'ORDER_NEW', { orderId: result.order.id, itemsCount: result.itemsCount });
  }
  if (result.waiterItemNames.length > 0) {
    const itemsText = result.waiterItemNames.join(', ');
    const event = {
      type: 'WAITER_ITEM_READY',
      tableId: table.id,
      tableNumber: table.tableNumber,
      status: 'READY',
      note: `Món trạm Phục Vụ: ${itemsText}`,
      payload: { orderId: result.order.id, tableId: table.id, tableNumber: table.tableNumber, items: result.waiterItemNames, itemsText },
    };
    realtime.publish('/topic/tables', event);
    realtime.publish('/topic/orders', event);
  }
  realtime.notifyTableUpdate(table.id, table.tableNumber, 'OCCUPIED', 'Đã gọi thêm món');
  return toWaiterTable(table);
}

export async function getMenuCatalog() {
  const items = await prisma.menuItem.findMany({ where: { isActive: true }, include: { category: true }, orderBy: { displayOrder: 'asc' } });
  const result = items.map((item) => ({
    id: item.id,
    name: item.name,
    description: item.description,
    price: item.price,
    imageUrl: item.imageUrl,
    category: item.category?.name ?? 'Món ăn',
    categoryId: item.category?.id ?? null,
    isAvailable: item.isAvailable,
    remainingStock: item.remainingStock,
  }));
  const sellable = (i: { isAvailable: boolean; remainingStock: number | null }) => i.isAvailable && (i.remainingStock == null || i.remainingStock > 0);
  result.sort((a, b) => Number(sellable(b)) - Number(sellable(a)));
  return result;
}

export async function cancelReservation(tableId: number) {
  const table = await findTable(tableId);
  if (table.status !== 'RESERVED') throw new AppError('Bàn không ở trạng thái Đặt Trước (RESERVED)!', 400);
  await prisma.restaurantTable.update({ where: { id: tableId }, data: { status: 'AVAILABLE', reservationInfo: null, reservedTime: null } });
  realtime.notifyTableUpdate(table.id, table.tableNumber, 'AVAILABLE', 'Hủy đặt bàn');
  return toWaiterTable(table);
}

export async function closeEmptySession(tableId: number, input: CloseEmptySessionInput | undefined) {
  const table = await findTable(tableId);
  const session = await findActiveSession(tableId);
  if (session) {
    const orders = await findSessionOrders(session.id);
    let subtotal = 0;
    let count = 0;
    for (const o of orders) {
      if (o.status === 'CANCELLED') continue;
      for (const i of o.items) {
        if (i.status !== 'CANCELLED') {
          count++;
          subtotal += i.subtotal;
        }
      }
    }
    if (count > 0 || subtotal > 0) {
      throw new AppError(
        `Bàn đang có ${count} món ăn hợp lệ (${subtotal}đ). Không thể đóng phiên bàn trống! Vui lòng liên hệ Thu ngân hoặc Quản lý.`,
        400,
      );
    }
    const reason = input?.reason && input.reason.trim() ? input.reason.trim() : 'Khách không dùng món / Hủy bàn trống';
    await prisma.diningSession.update({
      where: { id: session.id },
      data: { status: 'COMPLETED', endTime: new Date(), note: `${session.note ?? ''} [EMPTY_SESSION_CLOSED: ${reason}]`.trim() },
    });
    await prisma.order.updateMany({ where: { sessionId: session.id, status: { not: 'CANCELLED' } }, data: { status: 'CANCELLED' } });
  }
  await prisma.serviceRequest.updateMany({ where: { tableId, status: 'PENDING' }, data: { status: 'RESOLVED' } });
  const target = input?.targetStatus && input.targetStatus.toUpperCase() === 'DIRTY' ? 'DIRTY' : 'AVAILABLE';
  await prisma.restaurantTable.update({ where: { id: tableId }, data: { status: target } });
  realtime.notifyTableUpdate(table.id, table.tableNumber, target, 'Đóng phiên bàn trống');
  realtime.notifyPaymentUpdate(null, table.id, table.tableNumber, 'EMPTY_SESSION_CLOSED', { tableId: table.id, tableNumber: table.tableNumber });
  return toWaiterTable(table);
}
