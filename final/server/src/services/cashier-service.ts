import { randomInt } from 'node:crypto';
import type { Bill, DiningSession, RestaurantTable, Staff } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError, NotFoundError } from '../lib/errors';
import { isOneOf, PAYMENT_METHOD } from '../lib/enums';
import { roundHalfUp } from '../lib/money';
import { addDays, fmtHHmm, fmtHHmmDDMMYYYY, fmtYYYYMMDD, minutesBetween, shiftToVn, vnDateString, vnDateTime, vnEndOfDay, vnStartOfDay } from '../lib/time';
import * as realtime from '../realtime/realtime-service';
import type { CheckoutInput, CloseShiftInput, ManagerApprovalInput } from '../schemas/cashier';
import type { CloseEmptySessionInput } from '../schemas/table';
import { pinMatches } from './auth-service';
import { findActiveSession, findSessionOrders, recalcOrderTotal, restoreStockForQuantity } from './dining-helpers';
import { resolveZoneName } from './table-service';

// Port of CashierServiceImpl (POS tables, bill preview, draft bill, checkout, invoices, shift summary / close, void item).
// Note: like the old service, tax and discount are not applied at checkout (taxAmount = discountAmount = 0).

async function findTable(id: number, message = `Bàn không tồn tại: ${id}`) {
  const t = await prisma.restaurantTable.findUnique({ where: { id } });
  if (!t) throw new NotFoundError(message);
  return t;
}

const pendingRequests = (tableId: number) =>
  prisma.serviceRequest.findMany({ where: { tableId, status: 'PENDING' }, orderBy: { createdAt: 'desc' } });

const STATUS_TEXT: Record<string, string> = { AVAILABLE: 'Bàn trống', DIRTY: 'Chờ dọn đĩa', RESERVED: 'Đã đặt trước', BLOCKED: 'Tạm khóa' };

export async function toCashierTable(tableIn: RestaurantTable) {
  const table = (await prisma.restaurantTable.findUnique({ where: { id: tableIn.id } })) ?? tableIn;
  const session = await findActiveSession(table.id);
  const calls = await pendingRequests(table.id);
  const isCallingBill = calls.some((r) => r.requestType.toUpperCase() === 'BILL');
  let status: string = table.status;
  let statusText = STATUS_TEXT[table.status] ?? 'Đang ăn';
  let guestCount = table.capacity;
  let timeIn = '--:--';
  let duration = 0;
  let orderTotal = 0;
  let orderCode: string | null = null;
  const items = [];
  if (session) {
    guestCount = session.guestCount ?? table.capacity;
    timeIn = fmtHHmm(session.startTime);
    duration = minutesBetween(session.startTime);
    const orders = await findSessionOrders(session.id);
    const draftPrinted = (session.note ?? '').includes('DRAFT_PRINTED') || orders.some((o) => (o.note ?? '').includes('Đã in tạm tính'));
    if (draftPrinted) {
      status = 'DRAFT_PRINTED';
      statusText = 'Đã in tạm tính';
    }
    for (const o of orders) {
      if (o.status === 'CANCELLED') continue;
      if (orderCode == null) orderCode = o.orderCode;
      for (const it of o.items) {
        if (it.status === 'CANCELLED') continue;
        orderTotal += it.subtotal;
        items.push({
          orderItemId: it.id,
          name: it.menuItem?.name ?? 'Món ăn',
          quantity: it.quantity,
          unitPrice: it.unitPrice,
          subtotal: it.subtotal,
          status: it.status ?? 'COOKING',
          note: it.note,
        });
      }
    }
  }
  if (isCallingBill) {
    status = 'PAYMENT_REQUEST';
    statusText = 'Y/c Thanh Toán';
  }
  return {
    id: table.id,
    code: table.tableNumber,
    name: table.name,
    zone: table.zone,
    zoneName: await resolveZoneName(table.zone),
    capacity: table.capacity,
    guestCount,
    status,
    statusText,
    timeIn,
    durationMinutes: Math.max(0, duration),
    sessionId: session?.id ?? null,
    orderCode: orderCode ?? `#ROM-${table.tableNumber}`,
    orderTotal,
    totalItemsCount: items.length,
    isCallingBill,
    serviceRequestId: isCallingBill ? calls[0].id : null,
    items,
  };
}

export async function getPosTables(zone?: string) {
  let tables = await prisma.restaurantTable.findMany({ where: { isActive: true }, orderBy: { tableNumber: 'asc' } });
  if (zone && zone.trim() && zone.trim().toUpperCase() !== 'ALL') tables = tables.filter((t) => t.zone.toLowerCase() === zone.toLowerCase());
  const result = [];
  for (const t of tables) result.push(await toCashierTable(t));
  result.sort((a, b) => {
    if (a.isCallingBill !== b.isCallingBill) return a.isCallingBill ? -1 : 1;
    return a.code.localeCompare(b.code);
  });
  return result;
}

async function requireActiveSession(table: RestaurantTable, message: string): Promise<DiningSession> {
  const session = await findActiveSession(table.id);
  if (!session) throw new AppError(message, 400);
  return session;
}

export async function getBillPreview(tableId: number) {
  const table = await findTable(tableId, `Bàn ăn không tồn tại: ${tableId}`);
  const session = await requireActiveSession(table, `Bàn ${table.tableNumber} hiện không có phiên ăn đang hoạt động!`);
  const items = [];
  let subtotal = 0;
  let unserved = 0;
  for (const order of await findSessionOrders(session.id)) {
    if (order.status === 'CANCELLED') continue;
    for (const item of order.items) {
      if (item.status === 'CANCELLED') continue;
      if (item.status === 'PENDING' || item.status === 'COOKING') unserved += item.quantity ?? 1;
      subtotal += item.subtotal;
      items.push({
        orderItemId: item.id,
        itemName: item.menuItem?.name ?? 'Món ăn',
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        subtotal: item.subtotal,
        note: item.note,
        status: item.status ?? 'COOKING',
      });
    }
  }
  const calls = await pendingRequests(table.id);
  return {
    tableId: table.id,
    tableCode: table.tableNumber,
    tableName: table.name,
    zoneName: await resolveZoneName(table.zone),
    guestCount: session.guestCount ?? table.capacity,
    timeIn: fmtHHmm(session.startTime),
    durationMinutes: Math.max(0, minutesBetween(session.startTime)),
    sessionId: session.id,
    billCode: `BILL-${fmtYYYYMMDD(new Date())}-${table.tableNumber}`,
    subtotal,
    taxRate: 0,
    taxAmount: 0,
    discountAmount: 0,
    finalAmount: subtotal,
    unservedCount: unserved,
    hasPaymentRequest: calls.some((r) => r.requestType.toUpperCase() === 'BILL'),
    isDraftPrinted: (session.note ?? '').includes('DRAFT_PRINTED'),
    items,
  };
}

export async function markDraftPrinted(tableId: number) {
  const table = await findTable(tableId);
  const session = await findActiveSession(tableId);
  if (session && !(session.note ?? '').includes('DRAFT_PRINTED')) {
    await prisma.diningSession.update({ where: { id: session.id }, data: { note: `${session.note ?? ''} [DRAFT_PRINTED]`.trim() } });
  }
  realtime.notifyTableUpdate(table.id, table.tableNumber, 'DRAFT_PRINTED', 'Đã in phiếu tạm tính');
  realtime.notifyPaymentUpdate(null, table.id, table.tableNumber, 'DRAFT_PRINTED', { tableId: table.id, tableNumber: table.tableNumber });
  return toCashierTable(table);
}

const newBillCode = () => {
  const now = shiftToVn(new Date());
  const hms = now.toISOString().slice(11, 19).replace(/:/g, '');
  return `BILL-${fmtYYYYMMDD(new Date())}-${hms}-${randomInt(100, 1000)}`;
};

type InvoiceItem = { name: string; quantity: number; unitPrice: number; subtotal: number };
type BillFull = Bill & { cashier: Staff | null; session: (DiningSession & { table: RestaurantTable }) | null };

const METHOD_LABEL: Record<string, string> = { CASH: 'Tiền mặt tại két', BANK_TRANSFER: 'VietQR Chuyển khoản', CARD: 'Thẻ POS' };

export async function toInvoice(bill: BillFull, items: InvoiceItem[], tableArg: RestaurantTable | null) {
  const table = bill.session?.table ?? tableArg;
  const tableName = table ? table.name : 'Bàn thanh toán';
  const zoneName = table ? await resolveZoneName(table.zone) : 'Khu vực chính';
  const cashierName = bill.cashier ? `${bill.cashier.fullName} (#${bill.cashier.username})` : 'Thu ngân quầy';
  const shiftName = bill.paymentTime && shiftToVn(bill.paymentTime).getUTCHours() < 14 ? 'Ca Sáng' : 'Ca Tối';
  let summary = items.map((i) => `${i.name} x${i.quantity}`).join(', ');
  if (summary.length > 50) summary = `${summary.slice(0, 47)}...`;
  return {
    id: bill.id,
    billCode: bill.billCode,
    tableName,
    zoneName,
    cashierName,
    shiftName,
    paymentTime: bill.paymentTime,
    paymentTimeFormatted: bill.paymentTime ? fmtHHmmDDMMYYYY(bill.paymentTime) : '',
    subtotal: bill.subtotal,
    taxAmount: bill.taxAmount,
    discountAmount: bill.discountAmount,
    finalAmount: bill.finalAmount,
    paymentMethod: bill.paymentMethod ?? 'CASH',
    paymentMethodLabel: METHOD_LABEL[bill.paymentMethod ?? 'CASH'] ?? 'Tiền mặt tại két',
    status: bill.status ?? 'PAID',
    statusLabel: 'Đã thanh toán',
    note: bill.note,
    itemsCount: items.length,
    itemsSummary: summary,
    items,
    isReprint: null as boolean | null,
    reprintNotice: null as string | null,
  };
}

const billInclude = { cashier: true, session: { include: { table: true } } };

export async function checkoutBill(tableId: number, input: CheckoutInput, cashierUsername: string | null) {
  const table = await findTable(tableId);
  const pm = input.paymentMethod.toUpperCase();
  if (!isOneOf(PAYMENT_METHOD, pm)) throw new AppError(`Phương thức thanh toán không hợp lệ: ${input.paymentMethod}`, 400);

  const { bill, items } = await prisma.$transaction(async (tx) => {
    const session = await findActiveSession(tableId, tx);
    if (!session) throw new AppError('Bàn không có phiên ăn đang hoạt động hoặc hóa đơn vừa được thanh toán!', 400);
    const existing = await tx.bill.findUnique({ where: { sessionId: session.id } });
    if (existing && existing.status === 'PAID') {
      throw new AppError(
        `Hóa đơn cho phiên ăn này đã được thanh toán hoàn tất (${existing.paymentMethod ?? 'phương thức khác'})! Vui lòng không thực hiện lại.`,
        409,
      );
    }
    const cashier = cashierUsername ? await tx.staff.findUnique({ where: { username: cashierUsername } }) : null;
    let subtotal = 0;
    let unserved = 0;
    const items: InvoiceItem[] = [];
    for (const order of await findSessionOrders(session.id, tx)) {
      if (order.status === 'CANCELLED') continue;
      for (const item of order.items) {
        if (item.status === 'CANCELLED') continue;
        if (item.status === 'PENDING' || item.status === 'COOKING') unserved += item.quantity ?? 1;
        subtotal += item.subtotal;
        items.push({ name: item.menuItem?.name ?? 'Món ăn', quantity: item.quantity, unitPrice: item.unitPrice, subtotal: item.subtotal });
      }
    }
    if (subtotal <= 0) throw new AppError('Bàn chưa có món ăn hợp lệ để thanh toán!', 400);
    if (unserved > 0 && input.forceCheckout !== true) {
      throw new AppError(
        `Bàn còn ${unserved} phần món đang chế biến / chờ bếp phục vụ! Vui lòng kiểm tra với Bếp hoặc xác nhận đồng ý thanh toán trước.`,
        400,
      );
    }
    let finalAmount = subtotal;
    if (pm === 'CASH') {
      finalAmount = roundHalfUp(finalAmount / 1000) * 1000; // cash is rounded to the nearest 1,000đ
      const given = input.cashGiven;
      if (given == null || given < finalAmount) {
        throw new AppError(`Tiền mặt khách đưa chưa đủ để thanh toán (còn thiếu ${finalAmount - (given ?? 0)}đ)!`, 400);
      }
    }
    const data = {
      sessionId: session.id,
      cashierId: cashier?.id ?? null,
      subtotal,
      taxAmount: 0,
      discountAmount: 0,
      finalAmount,
      paymentMethod: pm,
      status: 'PAID',
      paymentTime: new Date(),
      note: input.note ?? null,
    };
    let bill: BillFull;
    try {
      bill = existing
        ? await tx.bill.update({ where: { id: existing.id }, data: { ...data, billCode: existing.billCode || newBillCode() }, include: billInclude })
        : await tx.bill.create({ data: { ...data, billCode: newBillCode() }, include: billInclude });
    } catch {
      throw new AppError('Giao dịch bị trùng lặp hoặc hóa đơn đã được thanh toán bởi phiên khác!', 409);
    }
    await tx.diningSession.update({ where: { id: session.id }, data: { status: 'COMPLETED', endTime: new Date() } });
    await tx.restaurantTable.update({ where: { id: tableId }, data: { status: 'DIRTY' } });
    await tx.serviceRequest.updateMany({ where: { tableId, status: 'PENDING' }, data: { status: 'RESOLVED' } });
    return { bill, items };
  });

  realtime.notifyPaymentUpdate(bill.id, table.id, table.tableNumber, 'BILL_PAID', {
    billId: bill.id,
    billCode: bill.billCode,
    finalAmount: bill.finalAmount,
    paymentMethod: bill.paymentMethod,
  });
  realtime.notifyTableUpdate(table.id, table.tableNumber, 'DIRTY', 'Thanh toán thành công. Bàn cần dọn');
  return toInvoice(bill, items, table);
}

export async function getInvoiceHistory(date?: string, paymentMethod?: string, search?: string) {
  const day = date ?? vnDateString();
  let bills = await prisma.bill.findMany({
    where: { status: 'PAID', paymentTime: { gte: vnStartOfDay(day), lte: vnEndOfDay(day) } },
    include: billInclude,
  });
  if (paymentMethod && paymentMethod.trim() && paymentMethod.trim().toUpperCase() !== 'ALL') {
    const pm = paymentMethod.trim().toUpperCase();
    if (!isOneOf(PAYMENT_METHOD, pm)) throw new AppError(`Phương thức thanh toán không hợp lệ: ${paymentMethod}`, 400);
    bills = bills.filter((b) => b.paymentMethod === pm);
  }
  const result = [];
  for (const b of bills) {
    const r = await toInvoice(b, [], null);
    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      const match = r.billCode.toLowerCase().includes(q) || (r.tableName ?? '').toLowerCase().includes(q) || r.cashierName.toLowerCase().includes(q);
      if (!match) continue;
    }
    result.push(r);
  }
  result.sort((a, b) => (b.paymentTime?.getTime() ?? 0) - (a.paymentTime?.getTime() ?? 0));
  return result;
}

export async function getInvoiceDetail(id: number) {
  const bill = await prisma.bill.findUnique({ where: { id }, include: billInclude });
  if (!bill) throw new NotFoundError(`Hóa đơn không tồn tại: ${id}`);
  const items: InvoiceItem[] = [];
  for (const o of await findSessionOrders(bill.sessionId)) {
    for (const item of o.items) {
      if (item.status !== 'CANCELLED') items.push({ name: item.menuItem?.name ?? 'Món ăn', quantity: item.quantity, unitPrice: item.unitPrice, subtotal: item.subtotal });
    }
  }
  const r = await toInvoice(bill, items, bill.session?.table ?? null);
  r.isReprint = true;
  r.reprintNotice = '*** BẢN IN LẠI (REPRINT) - ĐÃ THANH TOÁN ***';
  return r;
}

export async function getShiftSummary(shiftTypeRaw: string | undefined, date: string | undefined, openingCash: number | undefined, cashierUsername: string | null) {
  const day = date ?? vnDateString();
  const shift = shiftTypeRaw && shiftTypeRaw.trim() ? shiftTypeRaw.toUpperCase() : 'MORNING';
  let start: Date;
  let end: Date;
  let shiftName: string;
  if (shift === 'MORNING') {
    start = vnDateTime(day, '06:00:00');
    end = vnDateTime(day, '13:59:59');
    shiftName = 'Ca Sáng (06:00 - 14:00)';
  } else if (shift === 'EVENING') {
    start = vnDateTime(day, '14:00:00');
    end = vnDateTime(addDays(day, 1), '05:59:59');
    shiftName = 'Ca Tối (14:00 - 22:00)';
  } else {
    start = vnStartOfDay(day);
    end = vnEndOfDay(day);
    shiftName = 'Cả Ngày (00:00 - 24:00)';
  }
  const bills = await prisma.bill.findMany({ where: { status: 'PAID', paymentTime: { gte: start, lte: end } } });
  let cash = 0;
  let bank = 0;
  let card = 0;
  for (const b of bills) {
    if (b.paymentMethod === 'CASH') cash += b.finalAmount;
    else if (b.paymentMethod === 'BANK_TRANSFER') bank += b.finalAmount;
    else if (b.paymentMethod === 'CARD') card += b.finalAmount;
  }
  const opening = openingCash != null && openingCash > 0 ? openingCash : 0;
  const cashier = cashierUsername ? await prisma.staff.findUnique({ where: { username: cashierUsername } }) : null;
  return {
    shiftType: shift,
    shiftName,
    workDate: day,
    cashierUsername,
    cashierFullName: cashier?.fullName ?? 'Thu Ngân POS',
    totalBillsCount: bills.length,
    totalRevenue: cash + bank + card,
    cashRevenue: cash,
    bankRevenue: bank,
    cardRevenue: card,
    openingCash: opening,
    theoreticalDrawerCash: opening + cash,
  };
}

/** Find the manager whose PIN matches (CashierServiceImpl.validateManagerPin). */
export async function validateManagerPin(pin: string | undefined): Promise<Staff> {
  if (!pin || pin.trim().length !== 6) throw new AppError('Mã PIN Quản lý phải gồm đúng 6 chữ số!', 400);
  const managers = await prisma.staff.findMany({ where: { role: 'MANAGER' } });
  for (const m of managers) {
    if (m.pinCode && (await pinMatches(pin.trim(), m.pinCode))) return m;
  }
  throw new AppError('Mã PIN Quản lý không chính xác!', 400);
}

export async function voidOrderItem(itemId: number, input: ManagerApprovalInput) {
  const manager = await validateManagerPin(input.managerPin);
  const item = await prisma.orderItem.findUnique({ where: { id: itemId }, include: { order: { include: { session: { include: { table: true } } } } } });
  if (!item) throw new NotFoundError(`Món ăn không tồn tại: ${itemId}`);
  if (item.status === 'SERVED') {
    throw new AppError(
      'Món ăn này đã được phục vụ lên bàn khách (SERVED)! Không thể hủy món theo quy trình thông thường để bảo đảm an toàn doanh thu.',
      400,
    );
  }
  if (item.status === 'CANCELLED') throw new AppError('Món ăn này đã được hủy trước đó!', 400);
  const audit = `[HỦY BỞI QUẢN LÝ: ${manager.fullName} (@${manager.username})]`;
  await prisma.orderItem.update({ where: { id: itemId }, data: { status: 'CANCELLED', note: input.reason != null ? `${audit} ${input.reason}` : audit } });
  await restoreStockForQuantity(item.menuItemId, item.quantity);
  await recalcOrderTotal(item.orderId, true);
  const table = item.order.session?.table;
  realtime.notifyOrderStatus(item.orderId, table?.id ?? null, table?.tableNumber ?? 'N/A', 'CANCELLED', { itemId: item.id, reason: input.reason ?? '' });
}

/** Java's String.format("%+,.0f", n): explicit sign and thousands separators. */
const signedVnd = (n: number) => `${n > 0 ? '+' : n < 0 ? '-' : '+'}${Math.abs(Math.round(n)).toLocaleString('en-US')}`;

export async function closeShift(input: CloseShiftInput, cashierUsername: string | null) {
  const manager = await validateManagerPin(input.managerPin);
  const difference = input.cashDifference ?? 0;
  if (difference !== 0 && (!input.reason || input.reason.trim().length < 3)) {
    throw new AppError(
      `Két tiền có chênh lệch (${signedVnd(difference)}₫)! Bắt buộc Quản lý phải ghi rõ lý do/giải trình chênh lệch két tiền trước khi phê duyệt.`,
      400,
    );
  }
  const cashier = cashierUsername ? await prisma.staff.findUnique({ where: { username: cashierUsername } }) : null;
  console.info(
    `[POS] Chốt ca: thu ngân ${cashierUsername ?? 'N/A'} (${cashier?.fullName ?? 'N/A'}), duyệt bởi ${manager.fullName} (${manager.username}), ` +
      `đếm=${input.countedCash ?? 0}, lý thuyết=${input.theoreticalCash ?? 0}, chênh lệch=${difference}`,
  );
  const message =
    difference === 0
      ? `Quản lý ${manager.fullName} (${manager.username}) đã phê duyệt chốt ca thành công (Két tiền khớp 100%).`
      : `Quản lý ${manager.fullName} (${manager.username}) đã phê duyệt chốt ca và chấp thuận chênh lệch két tiền (${signedVnd(difference)}₫).`;
  realtime.publish('/topic/pos', {
    type: 'SHIFT_CLOSED',
    status: 'CLOSED',
    note: message,
    payload: { shiftType: input.shiftType ?? null, cashier: cashierUsername ?? 'POS', difference },
  });
  return {
    shiftType: input.shiftType ?? null,
    cashierUsername,
    cashierFullName: cashier?.fullName ?? 'Thu Ngân POS',
    approvedByManager: `${manager.fullName} (${manager.username})`,
    countedCash: input.countedCash ?? null,
    theoreticalCash: input.theoreticalCash ?? null,
    cashDifference: difference,
    reason: input.reason ?? null,
    handoverNote: input.handoverNote ?? null,
    closedAt: new Date(),
    status: 'CLOSED',
    message,
  };
}

export async function closeEmptySession(tableId: number, input: CloseEmptySessionInput | undefined, cashierUsername: string | null) {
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
        `Bàn đang có ${count} món ăn hợp lệ (${subtotal}đ). Không thể đóng phiên bàn trống! Vui lòng thực hiện thanh toán hoặc hủy món có Quản lý duyệt.`,
        400,
      );
    }
    const author = cashierUsername ? ` bởi @${cashierUsername}` : '';
    const reason = input?.reason && input.reason.trim() ? input.reason.trim() : 'Khách không dùng món / Hủy bàn trống';
    await prisma.diningSession.update({
      where: { id: session.id },
      data: { status: 'COMPLETED', endTime: new Date(), note: `${session.note ?? ''} [EMPTY_SESSION_CLOSED${author}: ${reason}]`.trim() },
    });
    await prisma.order.updateMany({ where: { sessionId: session.id, status: { not: 'CANCELLED' } }, data: { status: 'CANCELLED' } });
  }
  await prisma.serviceRequest.updateMany({ where: { tableId, status: 'PENDING' }, data: { status: 'RESOLVED' } });
  const target = input?.targetStatus && input.targetStatus.toUpperCase() === 'DIRTY' ? 'DIRTY' : 'AVAILABLE';
  await prisma.restaurantTable.update({ where: { id: tableId }, data: { status: target } });
  realtime.notifyTableUpdate(table.id, table.tableNumber, target, 'Đóng phiên bàn trống');
  realtime.notifyPaymentUpdate(null, table.id, table.tableNumber, 'EMPTY_SESSION_CLOSED', { tableId: table.id, tableNumber: table.tableNumber });
  return toCashierTable(table);
}
