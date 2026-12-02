import { randomInt } from 'node:crypto';
import type { Category, MenuItem, Reservation, ReservationItem, RestaurantTable } from '@prisma/client';
import { prisma, type Tx } from '../lib/prisma';
import { AppError } from '../lib/errors';
import type { ReservationStatus } from '../lib/enums';
import { fmtDDMMYYYY, fmtHHmm, vnDateString, vnDateTime } from '../lib/time';
import type { CreateReservationInput, ReservationItemInput } from '../schemas/reservation';
import { sendReservationCancelledEmail, sendReservationConfirmedEmail, sendReservationCreatedEmail } from './email-service';
import { checkInReservationForTable } from './table-service';

// Port of ReservationServiceImpl (guest booking form, manager reservation desk).
// Business errors without an explicit status were 400 in the old app (AppException default).

type FullReservation = Reservation & {
  table: RestaurantTable | null;
  items: (ReservationItem & { menuItem: MenuItem & { category: Category | null } })[];
};
const include = { table: true, items: { include: { menuItem: { include: { category: true } } }, orderBy: { id: 'asc' as const } } };

const STATUS_LABEL: Record<string, string> = {
  PENDING: 'Chờ Quản lý gọi điện',
  CONFIRMED: 'Đã xếp bàn & Giữ chỗ',
  COMPLETED: 'Khách đã đến & Check-in',
  CANCELLED: 'Đã hủy đơn',
};
const REQUESTED_ZONE_FALLBACK: Record<string, string> = { ZONE_2: 'Ban Công & Sân Vườn', VIP: 'Phòng VIP', ZONE_1: 'Sảnh Chính' };
const TABLE_ZONE_FALLBACK: Record<string, string> = { ZONE_1: 'Tầng 1 - Sảnh Chính', ZONE_2: 'Tầng 2 - Ban Công', VIP: 'Phòng VIP' };

async function tableZoneName(zoneCode: string | null) {
  if (!zoneCode) return 'Khu vực tiêu chuẩn';
  const zone = await prisma.zone.findUnique({ where: { zoneCode } });
  return zone?.name ?? TABLE_ZONE_FALLBACK[zoneCode.trim().toUpperCase()] ?? zoneCode;
}

export async function toReservationResponse(r: FullReservation) {
  let zoneName: string | null = null;
  if (r.requestedZone) zoneName = (await prisma.zone.findUnique({ where: { zoneCode: r.requestedZone } }))?.name ?? null;
  if (zoneName == null) zoneName = (r.requestedZone && REQUESTED_ZONE_FALLBACK[r.requestedZone]) ?? r.requestedZone ?? 'Sảnh Chính';
  let total = 0;
  let count = 0;
  const preOrderItems = r.items.map((item) => {
    total += item.subtotal;
    count += item.quantity ?? 0;
    const m = item.menuItem;
    return {
      id: item.id,
      menuItemId: m?.id ?? null,
      menuItemName: m?.name ?? 'Món không xác định',
      sku: m?.sku ?? null,
      imageUrl: m?.imageUrl ?? null,
      categoryName: m?.category?.name ?? null,
      unitPrice: item.unitPrice,
      quantity: item.quantity,
      subtotal: item.subtotal,
      note: item.note,
    };
  });
  return {
    id: r.id,
    bookingCode: r.bookingCode,
    tableId: r.table?.id ?? null,
    tableNumber: r.table?.tableNumber ?? null,
    tableName: r.table?.name ?? null,
    tableCapacity: r.table?.capacity ?? null,
    requestedZone: r.requestedZone,
    requestedZoneName: zoneName,
    customerName: r.customerName,
    customerPhone: r.customerPhone,
    customerEmail: r.customerEmail,
    guestCount: r.guestCount,
    reservationTime: r.reservationTime,
    formattedDate: fmtDDMMYYYY(r.reservationTime),
    formattedTime: fmtHHmm(r.reservationTime),
    status: r.status,
    statusLabel: STATUS_LABEL[r.status] ?? r.status,
    note: r.note,
    cancelReason: r.cancelReason,
    preOrderItems,
    preOrderTotal: total,
    preOrderItemsCount: count,
    createdAt: r.createdAt,
  };
}

async function loadReservation(id: number, message = `Không tìm thấy đơn đặt bàn #${id}`): Promise<FullReservation> {
  const r = await prisma.reservation.findUnique({ where: { id }, include });
  if (!r) throw new AppError(message, 400);
  return r;
}

/** Validate pre-order dishes and build the rows (shared by create + update). */
async function buildPreOrderRows(items: ReservationItemInput[] | null | undefined, checkTotals: boolean, db: Tx = prisma) {
  const rows: { menuItemId: number; quantity: number; unitPrice: number; subtotal: number; note: string | null }[] = [];
  const totals = new Map<number, number>();
  for (const req of items ?? []) {
    if (!req.menuItemId || !req.quantity || req.quantity <= 0) continue;
    const m = await db.menuItem.findUnique({ where: { id: req.menuItemId } });
    if (!m) throw new AppError(`Món ăn ID #${req.menuItemId} không tồn tại trong hệ thống!`, 400);
    if (!m.isActive) throw new AppError(`Món '${m.name}' hiện không còn kinh doanh!`, 400);
    if (!m.isAvailable || (m.remainingStock != null && m.remainingStock <= 0)) {
      throw new AppError(`Món '${m.name}' hiện đã tạm ngưng phục vụ hoặc hết hàng, vui lòng chọn món khác!`, 400);
    }
    if (checkTotals) {
      const total = (totals.get(m.id) ?? 0) + req.quantity;
      totals.set(m.id, total);
      if (m.remainingStock != null && total > m.remainingStock) {
        throw new AppError(`Món '${m.name}' hiện chỉ còn lại ${m.remainingStock} phần, vui lòng giảm số lượng đặt trước!`, 400);
      }
    }
    rows.push({ menuItemId: m.id, quantity: req.quantity, unitPrice: m.price, subtotal: m.price * req.quantity, note: req.note != null ? req.note.trim() : null });
  }
  return rows;
}

export async function createCustomerReservation(input: CreateReservationInput) {
  const time = input.reservationTime.length === 5 ? `${input.reservationTime}:00` : input.reservationTime;
  const when = vnDateTime(input.reservationDate, time);
  if (Number.isNaN(when.getTime())) throw new AppError('Vui lòng chọn ngày dùng bữa', 400);
  if (when.getTime() < Date.now()) throw new AppError('Thời gian đặt bàn không hợp lệ! Vui lòng chọn thời gian từ hiện tại trở đi.', 400);
  const hhmm = time.slice(0, 5);
  if (hhmm < '07:00' || time > '21:30:00') {
    throw new AppError(
      'Nhà hàng chỉ phục vụ đặt bàn trong khung giờ từ 07:00 đến 21:30 hàng ngày. Quý khách vui lòng chọn khung giờ trong khoảng này!',
      400,
    );
  }
  const dateStr = input.reservationDate.replace(/-/g, '');
  let bookingCode: string;
  do {
    bookingCode = `RES-${dateStr}-${randomInt(1000, 10000)}`;
  } while (await prisma.reservation.findUnique({ where: { bookingCode } }));
  const rows = await buildPreOrderRows(input.preOrderItems, true);
  const saved = await prisma.reservation.create({
    data: {
      bookingCode,
      customerName: input.customerName.trim(),
      customerPhone: input.customerPhone.trim(),
      customerEmail: input.customerEmail != null ? input.customerEmail.trim() : null,
      guestCount: input.guestCount,
      reservationTime: when,
      requestedZone: input.requestedZone,
      status: 'PENDING',
      note: input.note != null ? input.note.trim() : null,
      items: { create: rows },
    },
    include,
  });
  if (saved.customerEmail && saved.customerEmail.trim()) sendReservationCreatedEmail(saved);
  return toReservationResponse(saved);
}

const ZONE_FALLBACK_INFO: Record<string, { name: string; description: string; badge: string }> = {
  ZONE_2: {
    name: 'Ban Công & Sân Vườn - Tầng 2',
    description: 'Tầm nhìn thoáng đãng nhìn ra phố cổ, gió trời tự nhiên lãng mạn cho cặp đôi và nhóm bạn.',
    badge: 'View đẹp',
  },
  VIP: {
    name: 'Phòng Riêng VIP Sang Trọng',
    description: 'Cách âm tốt, không gian riêng tư ấm cúng, thích hợp họp mặt đối tác, liên hoan và tiệc gia đình thân mật.',
    badge: 'Riêng tư',
  },
  ZONE_1: {
    name: 'Sảnh Chính - Tầng 1',
    description: 'Không gian ấm cúng, thiết kế hiện đại với dàn đèn nghệ thuật và âm nhạc du dương.',
    badge: 'Phổ biến',
  },
};

const tableCounts = async (zoneCode: string) => ({
  total: await prisma.restaurantTable.count({ where: { zone: zoneCode, isActive: true } }),
  available: await prisma.restaurantTable.count({ where: { zone: zoneCode, isActive: true, status: 'AVAILABLE' } }),
});

export async function getActiveZones() {
  const zones = await prisma.zone.findMany({ where: { isActive: true }, orderBy: { displayOrder: 'asc' } });
  if (zones.length === 0) {
    const distinct = (await prisma.restaurantTable.findMany({ where: { isActive: true }, distinct: ['zone'], select: { zone: true } })).map((t) => t.zone);
    const codes = distinct.length > 0 ? distinct : ['ZONE_1', 'ZONE_2', 'VIP'];
    const result = [];
    for (const zoneCode of codes) {
      const info = ZONE_FALLBACK_INFO[zoneCode] ?? ZONE_FALLBACK_INFO.ZONE_1;
      const c = await tableCounts(zoneCode);
      result.push({
        zoneCode,
        name: info.name,
        zoneName: info.name,
        description: info.description,
        badge: info.badge,
        totalTables: c.total,
        tableCount: c.total,
        availableTables: c.available,
        isActive: true,
      });
    }
    return result;
  }
  const result = [];
  for (const zone of zones) {
    const c = await tableCounts(zone.zoneCode);
    const lower = (zone.name ?? '').toLowerCase();
    const code = zone.zoneCode.toUpperCase();
    let badge: string | null = null;
    if (code === 'ZONE_1' || lower.includes('sảnh')) badge = 'Phổ biến';
    else if (code === 'ZONE_2' || lower.includes('ban công') || lower.includes('sân vườn')) badge = 'View đẹp';
    else if (code === 'VIP' || lower.includes('vip')) badge = 'Riêng tư';
    result.push({
      id: zone.id,
      zoneCode: zone.zoneCode,
      name: zone.name,
      zoneName: zone.name,
      description: zone.description && zone.description.trim() ? zone.description : 'Không gian phục vụ hiện đại, tiện nghi, ẩm thực tinh hoa của nhà hàng ROMS.',
      badge,
      displayOrder: zone.displayOrder,
      totalTables: c.total,
      tableCount: c.total,
      availableTables: c.available,
      isActive: zone.isActive,
      createdAt: zone.createdAt,
      updatedAt: zone.updatedAt,
    });
  }
  return result;
}

export async function getReservations(status?: ReservationStatus, date?: string, keyword?: string) {
  let list = await prisma.reservation.findMany({ where: status ? { status } : {}, include, orderBy: { reservationTime: 'asc' } });
  if (keyword && keyword.trim()) {
    const k = keyword.trim().toLowerCase();
    list = list.filter(
      (r) => r.customerName.toLowerCase().includes(k) || r.customerPhone.includes(keyword.trim()) || (r.bookingCode ?? '').toLowerCase().includes(k),
    );
  }
  if (date) list = list.filter((r) => vnDateString(r.reservationTime) === date);
  const result = [];
  for (const r of list) result.push(await toReservationResponse(r));
  return result;
}

export async function getReservationById(id: number) {
  return toReservationResponse(await loadReservation(id, `Không tìm thấy thông tin đơn đặt bàn mã #${id}`));
}

/** Another CONFIRMED reservation on the same table and day within 120 minutes. */
async function findConflict(tableId: number, reservation: Reservation) {
  const existing = await prisma.reservation.findMany({ where: { tableId, status: 'CONFIRMED' }, orderBy: { reservationTime: 'asc' } });
  const day = vnDateString(reservation.reservationTime);
  return (
    existing.find(
      (e) =>
        e.id !== reservation.id &&
        vnDateString(e.reservationTime) === day &&
        Math.abs(e.reservationTime.getTime() - reservation.reservationTime.getTime()) / 60000 < 120,
    ) ?? null
  );
}

export async function getAvailableTablesForReservation(reservationId: number) {
  const res = await loadReservation(reservationId);
  const tables = (await prisma.restaurantTable.findMany({ where: { isActive: true } })).filter((t) => t.status !== 'BLOCKED');
  const available: RestaurantTable[] = [];
  for (const t of tables) if (!(await findConflict(t.id, res))) available.push(t);
  const reqZone = res.requestedZone;
  const guests = res.guestCount ?? 1;
  available.sort((a, b) => {
    const az = !!reqZone && reqZone.toLowerCase() === a.zone.toLowerCase();
    const bz = !!reqZone && reqZone.toLowerCase() === b.zone.toLowerCase();
    if (az !== bz) return az ? -1 : 1;
    const af = a.capacity >= guests;
    const bf = b.capacity >= guests;
    if (af !== bf) return af ? -1 : 1;
    return a.tableNumber.toLowerCase().localeCompare(b.tableNumber.toLowerCase());
  });
  const result = [];
  for (const t of available) {
    result.push({
      id: t.id,
      code: t.tableNumber,
      tableNumber: t.tableNumber,
      name: t.name,
      zone: t.zone,
      zoneName: await tableZoneName(t.zone),
      capacity: t.capacity,
      status: t.status,
      isActive: t.isActive,
    });
  }
  return result;
}

const reservedLabel = (r: Reservation) => `${fmtHHmm(r.reservationTime)} ngày ${fmtDDMMYYYY(r.reservationTime)}`;

export async function assignTableToReservation(reservationId: number, tableId: number) {
  const reservation = await loadReservation(reservationId);
  if (reservation.status === 'CANCELLED') throw new AppError('Đơn đặt bàn này đã bị hủy, không thể xếp bàn!', 400);
  const table = await prisma.restaurantTable.findUnique({ where: { id: tableId } });
  if (!table) throw new AppError(`Không tìm thấy bàn ăn mang ID #${tableId}`, 400);
  if (table.status === 'BLOCKED') throw new AppError(`Bàn ${table.tableNumber} đang tạm khóa bảo trì thiết bị, không thể xếp bàn!`, 400);
  const conflict = await findConflict(table.id, reservation);
  if (conflict) {
    throw new AppError(
      `Xung đột lịch đặt bàn! Bàn ${table.tableNumber} đã có đơn đặt của khách ${conflict.customerName} (${conflict.customerPhone}) lúc ${fmtHHmm(conflict.reservationTime)} (cách giờ hẹn dưới 120 phút). Vui lòng chọn bàn khác hoặc khung giờ cách nhau tối thiểu 2 tiếng!`,
      400,
    );
  }
  const now = Date.now();
  const t = reservation.reservationTime.getTime();
  const inLockWindow = now >= t - 60 * 60000 && now <= t + 45 * 60000;
  if (inLockWindow && table.status === 'OCCUPIED') {
    throw new AppError(`Bàn ${table.tableNumber} hiện đang có khách ngồi ăn, không thể nhận khách đặt ngay lúc này!`, 400);
  }
  await prisma.restaurantTable.update({
    where: { id: table.id },
    data: {
      reservationInfo: `${reservation.customerName} (${reservation.customerPhone})`,
      reservedTime: reservedLabel(reservation),
      ...(inLockWindow ? { status: 'RESERVED' } : {}),
    },
  });
  const updated = await prisma.reservation.update({ where: { id: reservationId }, data: { tableId: table.id, status: 'CONFIRMED' }, include });
  if (updated.customerEmail && updated.customerEmail.trim()) {
    sendReservationConfirmedEmail(updated, table.tableNumber, await tableZoneName(table.zone));
  }
  return toReservationResponse(updated);
}

export async function cancelReservation(reservationId: number, cancelReason: string) {
  const reservation = await loadReservation(reservationId);
  if (reservation.table) {
    const table = reservation.table;
    const remaining = (await prisma.reservation.findMany({ where: { tableId: table.id, status: 'CONFIRMED' }, orderBy: { reservationTime: 'asc' } })).filter(
      (r) => r.id !== reservation.id,
    );
    if (remaining.length === 0) {
      await prisma.restaurantTable.update({
        where: { id: table.id },
        data: { reservationInfo: null, reservedTime: null, ...(table.status === 'RESERVED' ? { status: 'AVAILABLE' } : {}) },
      });
    } else {
      const next = remaining[0];
      await prisma.restaurantTable.update({
        where: { id: table.id },
        data: { reservationInfo: `${next.customerName} (${next.customerPhone})`, reservedTime: reservedLabel(next) },
      });
    }
  }
  const saved = await prisma.reservation.update({ where: { id: reservationId }, data: { status: 'CANCELLED', cancelReason }, include });
  if (saved.customerEmail && saved.customerEmail.trim()) sendReservationCancelledEmail(saved, cancelReason);
  return toReservationResponse(saved);
}

export async function updateReservationItems(reservationId: number, items: ReservationItemInput[] | null | undefined) {
  const reservation = await loadReservation(reservationId);
  if (reservation.status === 'CANCELLED') throw new AppError('Đơn đặt bàn này đã bị hủy, không thể chỉnh sửa món đặt trước!', 400);
  if (reservation.status === 'COMPLETED') throw new AppError('Đơn đặt bàn này đã hoàn tất check-in, không thể chỉnh sửa món đặt trước!', 400);
  const rows = await buildPreOrderRows(items, false);
  const saved = await prisma.$transaction(async (tx) => {
    await tx.reservationItem.deleteMany({ where: { reservationId } });
    if (rows.length > 0) await tx.reservationItem.createMany({ data: rows.map((r) => ({ ...r, reservationId })) });
    return tx.reservation.findUniqueOrThrow({ where: { id: reservationId }, include });
  });
  if (saved.customerEmail && saved.customerEmail.trim()) sendReservationCreatedEmail(saved);
  return toReservationResponse(saved);
}

export async function checkInReservation(reservationId: number) {
  const reservation = await loadReservation(reservationId);
  if (reservation.status === 'CANCELLED') throw new AppError('Đơn đặt bàn này đã bị hủy, không thể check-in!', 400);
  if (reservation.status === 'COMPLETED') throw new AppError('Đơn đặt bàn này đã hoàn tất check-in trước đó!', 400);
  if (!reservation.table) throw new AppError('Đơn đặt bàn chưa được xếp bàn! Vui lòng xếp bàn trước khi check-in.', 400);
  await checkInReservationForTable(reservation.table.id, reservation.id);
  return toReservationResponse(await loadReservation(reservationId));
}
