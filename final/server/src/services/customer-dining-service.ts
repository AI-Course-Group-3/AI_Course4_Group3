import type { RestaurantTable } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError, NotFoundError } from '../lib/errors';
import { fmtHHmm } from '../lib/time';
import * as realtime from '../realtime/realtime-service';
import type { CustomerCallServiceInput, CustomerPlaceOrderInput } from '../schemas/customer';
import { clearDraftPrinted, decreaseStock, findActiveSession, findSessionOrders, isWaiterStationForGuest, newOrderCode } from './dining-helpers';
import { searchTables } from './table-service';

// Port of CustomerDiningServiceImpl (guest QR menu, ordering, tracking, call waiter, request bill).

const isSellable = (i: { isAvailable: boolean; remainingStock: number | null }) => i.isAvailable && (i.remainingStock == null || i.remainingStock > 0);

function prepTimeOf(station: string, categoryName: string | null | undefined) {
  if (station.toUpperCase() === 'WAITER') return '3-5 phút';
  const c = (categoryName ?? '').toLowerCase();
  if (c.includes('uống') || c.includes('nước') || c.includes('khai vị')) return '5-7 phút';
  return '10-15 phút';
}

export async function getCustomerMenu() {
  const categories = await prisma.category.findMany({ where: { isActive: true }, orderBy: { displayOrder: 'asc' } });
  const items = await prisma.menuItem.findMany({ where: { isActive: true }, include: { category: true }, orderBy: { displayOrder: 'asc' } });
  return categories.map((cat) => {
    const list = items
      .filter((i) => i.categoryId === cat.id)
      .map((item) => ({
        id: item.id,
        categoryId: cat.id,
        categoryName: cat.name,
        sku: item.sku,
        name: item.name,
        description: item.description,
        price: item.price,
        station: item.station,
        tag: item.tag,
        imageUrl: item.imageUrl,
        isAvailable: item.isAvailable,
        remainingStock: item.remainingStock,
        prepTime: prepTimeOf(item.station, cat.name),
      }));
    // Stable sort: sellable items first, otherwise keep displayOrder.
    list.sort((a, b) => Number(isSellable(b)) - Number(isSellable(a)));
    return { categoryId: cat.id, categoryName: cat.name, displayOrder: cat.displayOrder, items: list };
  });
}

/** Find the guest's table: the dining token's table wins, then id, then a forgiving table-number match. */
export async function resolveTable(tokenTableId: number | null | undefined, tableId?: number, tableNumber?: string): Promise<RestaurantTable> {
  if (tokenTableId != null) {
    const t = await prisma.restaurantTable.findUnique({ where: { id: tokenTableId } });
    if (!t) throw new NotFoundError(`Bàn ăn theo Token không tồn tại với ID: ${tokenTableId}`);
    return t;
  }
  if (tableId != null) {
    const t = await prisma.restaurantTable.findUnique({ where: { id: tableId } });
    if (t) return t;
  }
  if (tableNumber && tableNumber.trim()) {
    const byNumber = (n: string) => prisma.restaurantTable.findUnique({ where: { tableNumber: n } });
    const clean = tableNumber.trim();
    const candidates: string[] = [clean];
    const normalized = clean.toUpperCase().replace('BÀN', '').replace('BAN', '').trim();
    if (normalized) {
      candidates.push(normalized, `T-${normalized}`);
      if (/^\d+$/.test(normalized)) {
        const padded = String(parseInt(normalized, 10)).padStart(2, '0');
        candidates.push(`T-${padded}`, `B-${padded}`);
      }
    }
    candidates.push(clean.toUpperCase().startsWith('T-') ? clean.slice(2) : `T-${clean}`);
    for (const c of candidates) {
      const t = await byNumber(c);
      if (t) return t;
    }
    const found = await searchTables(clean);
    if (found.length > 0) return found[0];
  }
  throw new NotFoundError(`Không tìm thấy bàn ăn với thông tin: ID=${tableId ?? null}, Mã=${tableNumber ?? null}`);
}

export async function placeOrder(input: CustomerPlaceOrderInput, tokenTableId: number | null | undefined) {
  if (!input.items || input.items.length === 0) throw new AppError('Vui lòng chọn ít nhất 1 món ăn để đặt hàng!', 400);
  const table = await resolveTable(tokenTableId, input.tableId, input.tableNumber);

  const result = await prisma.$transaction(async (tx) => {
    const session = await findActiveSession(table.id, tx);
    if (!session || table.status !== 'OCCUPIED') {
      throw new AppError(
        "Bàn ăn hiện chưa được nhân viên phục vụ mở phiên (Check-in). Vui lòng liên hệ nhân viên hoặc bấm 'Gọi nhân viên' để mở bàn!",
        403,
      );
    }
    await clearDraftPrinted(session, tx);

    let total = 0;
    let hasCooking = false;
    const waiterItemNames: string[] = [];
    const soldOut: { id: number; name: string; remainingStock: number | null }[] = [];
    const itemsData: { menuItemId: number; quantity: number; unitPrice: number; subtotal: number; note?: string; status: string }[] = [];

    for (const req of input.items) {
      const menuItem = await tx.menuItem.findUnique({ where: { id: req.menuItemId }, include: { category: true } });
      if (!menuItem) throw new NotFoundError(`Món ăn không tồn tại với ID: ${req.menuItemId}`);
      if (!menuItem.isAvailable) throw new AppError(`Món '${menuItem.name}' hiện đã tạm hết hàng (86'd)!`, 400);
      const qty = req.quantity > 0 ? req.quantity : 1;
      if (menuItem.remainingStock != null && menuItem.remainingStock < qty) {
        throw new AppError(`Món '${menuItem.name}' chỉ còn lại ${menuItem.remainingStock} phần! Vui lòng chọn lại số lượng.`, 400);
      }
      const updated = await decreaseStock(menuItem, qty, tx);
      if (!updated.isAvailable) soldOut.push({ id: updated.id, name: updated.name, remainingStock: updated.remainingStock });

      const subtotal = menuItem.price * qty;
      total += subtotal;
      const waiterStation = isWaiterStationForGuest(menuItem);
      if (waiterStation) waiterItemNames.push(`${qty}x ${menuItem.name}`);
      else hasCooking = true;
      itemsData.push({ menuItemId: menuItem.id, quantity: qty, unitPrice: menuItem.price, subtotal, note: req.note, status: waiterStation ? 'READY' : 'PENDING' });
    }

    const order = await tx.order.create({
      data: {
        sessionId: session.id,
        staffId: null,
        orderCode: newOrderCode(table.tableNumber),
        orderTime: new Date(),
        status: hasCooking ? 'SUBMITTED' : 'READY',
        note: input.orderNote,
        totalAmount: total,
        items: { create: itemsData },
      },
    });
    return { order, hasCooking, waiterItemNames, soldOut };
  });

  for (const s of result.soldOut) realtime.notifyMenuItemAvailability(s.id, s.name, false, s.remainingStock);
  if (result.hasCooking) realtime.notifyKitchenOrder(result.order.id, table.tableNumber, 'ORDER_NEW', result.order.id);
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
  realtime.notifyTableUpdate(table.id, table.tableNumber, table.status ?? 'OCCUPIED', 'Đơn gọi món mới từ khách');
  return getOrderTracking(null, table.id, table.tableNumber);
}

const STATUS_TEXT: Record<string, string> = {
  PENDING: 'Chờ nhận đơn',
  COOKING: 'Đang nấu',
  READY: 'Đã nấu xong - Chờ bưng',
  SERVED: 'Đã phục vụ',
  CANCELLED: 'Đã hủy',
};

export async function getOrderTracking(tokenTableId: number | null | undefined, tableId?: number, tableNumber?: string) {
  const table = await resolveTable(tokenTableId, tableId, tableNumber);
  const session = await findActiveSession(table.id);
  if (!session) {
    return {
      tableId: table.id,
      tableNumber: table.tableNumber,
      tableName: table.name,
      tableStatus: table.status ?? 'AVAILABLE',
      hasActiveSession: false,
      totalAmount: 0,
      vatAmount: 0,
      grandTotal: 0,
      totalItems: 0,
      servedItems: 0,
      cookingItems: 0,
      readyItems: 0,
      pendingItems: 0,
      batches: [],
    };
  }
  const orders = (await findSessionOrders(session.id)).sort((a, b) => a.orderTime.getTime() - b.orderTime.getTime());
  const counts = { totalItems: 0, servedItems: 0, cookingItems: 0, readyItems: 0, pendingItems: 0 };
  let totalAmount = 0;
  const batches = [];
  for (const o of orders) {
    if (o.status === 'CANCELLED') continue;
    let batchTotal = 0;
    const items = o.items.map((item) => {
      const cancelled = item.status === 'CANCELLED';
      const qty = item.quantity ?? 1;
      if (!cancelled) {
        counts.totalItems += qty;
        batchTotal += item.subtotal;
        totalAmount += item.subtotal;
        if (item.status === 'PENDING') counts.pendingItems += qty;
        else if (item.status === 'COOKING') counts.cookingItems += qty;
        else if (item.status === 'READY') counts.readyItems += qty;
        else if (item.status === 'SERVED') counts.servedItems += qty;
      }
      return {
        orderItemId: item.id,
        menuItemId: item.menuItem.id,
        name: item.menuItem.name ?? 'Món ăn',
        imageUrl: item.menuItem.imageUrl,
        price: item.unitPrice,
        quantity: item.quantity,
        subtotal: cancelled ? 0 : item.subtotal,
        note: item.note,
        status: item.status,
        statusText: STATUS_TEXT[item.status] ?? item.status,
        prepTime: item.menuItem.station.toUpperCase() === 'WAITER' ? '3-5 phút' : '10-15 phút',
        station: item.menuItem.station ?? 'KITCHEN',
      };
    });
    batches.push({
      orderId: o.id,
      orderCode: o.orderCode,
      orderTime: o.orderTime,
      orderTimeFormatted: fmtHHmm(o.orderTime),
      status: o.status,
      note: o.note,
      totalAmount: batchTotal,
      items,
    });
  }
  return {
    tableId: table.id,
    tableNumber: table.tableNumber,
    tableName: table.name,
    sessionId: session.id,
    sessionToken: session.sessionToken,
    tableStatus: table.status ?? 'OCCUPIED',
    guestCount: session.guestCount,
    startTime: session.startTime,
    startTimeFormatted: fmtHHmm(session.startTime),
    hasActiveSession: true,
    totalAmount,
    vatAmount: 0,
    grandTotal: totalAmount,
    ...counts,
    batches,
  };
}

const DEFAULT_SERVICE_NOTE: Record<string, string> = {
  CALL_WAITER: 'Thực khách bấm chuông gọi nhân viên hỗ trợ',
  CALL_WATER: 'Thực khách yêu cầu thêm nước / đá lạnh',
  REQUEST_CLEAN: 'Thực khách yêu cầu lau bàn / dọn đĩa trống',
  REQUEST_BILL: 'Thực khách yêu cầu mang hóa đơn tính tiền',
};

export async function callWaiter(input: CustomerCallServiceInput, tokenTableId: number | null | undefined) {
  const table = await resolveTable(tokenTableId, input.tableId, input.tableNumber);
  const session = await findActiveSession(table.id);
  const type = input.requestType && input.requestType.trim() ? input.requestType.trim().toUpperCase() : 'CALL_WAITER';
  const pending = await prisma.serviceRequest.findMany({ where: { tableId: table.id, status: 'PENDING' } });
  if (pending.some((r) => r.requestType.toUpperCase() === type)) {
    return { success: true, alreadySent: true, message: 'Yêu cầu của bạn đã được gửi trước đó và nhân viên đang trên đường đến bàn!' };
  }
  const note = input.note && input.note.trim() ? input.note.trim() : (DEFAULT_SERVICE_NOTE[type] ?? 'Yêu cầu phục vụ từ bàn ăn');
  const req = await prisma.serviceRequest.create({
    data: { tableId: table.id, sessionId: session?.id ?? null, requestType: type, note, status: 'PENDING' },
  });
  realtime.notifyServiceRequest(req.id, table.id, table.tableNumber, type, note);
  return { success: true, alreadySent: false, requestId: req.id, requestType: type, message: 'Đã gửi yêu cầu tới nhân viên phục vụ thành công!' };
}

export async function requestPayment(tokenTableId: number | null | undefined, tableId?: number, tableNumber?: string, paymentMethod = 'CASH') {
  const table = await resolveTable(tokenTableId, tableId, tableNumber);
  const session = await findActiveSession(table.id);
  if (!session) throw new AppError('Bàn hiện chưa có phiên ăn đang hoạt động!', 400);
  const orders = await findSessionOrders(session.id);
  const hasItems = orders.filter((o) => o.status !== 'CANCELLED').some((o) => o.items.some((i) => i.status !== 'CANCELLED'));
  if (!hasItems) throw new AppError('Bàn chưa có món ăn nào trong thực đơn, không thể yêu cầu tính tiền!', 400);
  const pending = await prisma.serviceRequest.findMany({ where: { tableId: table.id, status: 'PENDING' } });
  if (!pending.some((r) => r.requestType.toUpperCase() === 'BILL')) {
    const note = `Khách yêu cầu tính tiền${paymentMethod ? ` (${paymentMethod})` : ''}`;
    const billReq = await prisma.serviceRequest.create({
      data: { tableId: table.id, sessionId: session.id, requestType: 'BILL', note, status: 'PENDING' },
    });
    realtime.notifyServiceRequest(billReq.id, table.id, table.tableNumber, 'BILL', note);
    realtime.notifyPaymentUpdate(null, table.id, table.tableNumber, 'PAYMENT_REQUEST', null);
  }
  return {
    success: true,
    message: 'Đã gửi thông báo tính tiền đến quầy Thu ngân POS. Thu ngân sẽ mang hóa đơn đến bàn cho quý khách!',
  };
}
