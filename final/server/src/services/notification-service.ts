import type { Reservation, RestaurantTable, ServiceRequest } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError, NotFoundError } from '../lib/errors';
import { fmtDDMMYYYY, fmtHHmm, fmtHHmmDDMMYYYY } from '../lib/time';

// Port of NotificationServiceImpl (manager bell: pending table assistance + new reservations).

const ZONE_FALLBACK: Record<string, string> = { ZONE_1: 'Sảnh Chính', ZONE_2: 'Ban Công & Sân Vườn', VIP: 'Phòng VIP' };

async function zoneName(code: string | null) {
  if (!code || !code.trim()) return 'Khu vực chung';
  const zone = await prisma.zone.findUnique({ where: { zoneCode: code } });
  return zone?.name ?? ZONE_FALLBACK[code.toUpperCase()] ?? code;
}

export function formatTimeAgo(time: Date | null, now = Date.now()) {
  if (!time) return 'Vừa xong';
  const seconds = Math.max(0, Math.floor((now - time.getTime()) / 1000));
  if (seconds < 60) return 'Vừa xong';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} phút trước`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} giờ trước`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} ngày trước`;
  return fmtDDMMYYYY(time);
}

async function fromServiceRequest(req: ServiceRequest & { table: RestaurantTable }) {
  const t = req.table;
  const created = req.createdAt ?? new Date();
  return {
    id: `REQ-${req.id}`,
    sourceId: req.id,
    notificationType: 'TABLE_ASSISTANCE',
    title: `Bàn ${t.tableNumber} cần hỗ trợ`,
    message: req.note ?? 'Khách yêu cầu hỗ trợ tại bàn',
    tableId: t.id,
    tableNumber: t.tableNumber,
    tableName: t.name,
    zone: t.zone,
    zoneName: await zoneName(t.zone),
    createdAt: created,
    createdAtFormatted: fmtHHmmDDMMYYYY(created),
    timeAgo: formatTimeAgo(created),
    status: req.status,
  };
}

async function fromReservation(res: Reservation) {
  const created = res.createdAt ?? new Date();
  const zn = await zoneName(res.requestedZone);
  const message = `${res.guestCount ?? 2} khách • Hẹn ${fmtHHmm(res.reservationTime)} • ${zn}${res.note ? ` • Ghi chú: ${res.note}` : ''}`;
  return {
    id: `RES-${res.id}`,
    sourceId: res.id,
    notificationType: 'NEW_RESERVATION',
    title: `Đơn đặt bàn mới: ${res.customerName}`,
    message,
    reservationId: res.id,
    bookingCode: res.bookingCode,
    customerName: res.customerName,
    customerPhone: res.customerPhone,
    guestCount: res.guestCount,
    requestedZone: res.requestedZone,
    requestedZoneName: zn,
    reservationTime: fmtHHmmDDMMYYYY(res.reservationTime),
    createdAt: created,
    createdAtFormatted: fmtHHmmDDMMYYYY(created),
    timeAgo: formatTimeAgo(created),
    status: res.status ?? 'PENDING',
  };
}

export async function getAdminNotifications() {
  const requests = await prisma.serviceRequest.findMany({ where: { status: 'PENDING' }, include: { table: true }, orderBy: { createdAt: 'desc' } });
  const reservations = await prisma.reservation.findMany({ where: { status: 'PENDING' }, orderBy: { reservationTime: 'asc' } });
  const assistanceItems = [];
  for (const r of requests) assistanceItems.push(await fromServiceRequest(r));
  const reservationItems = [];
  for (const r of reservations) reservationItems.push(await fromReservation(r));
  const items = [...assistanceItems, ...reservationItems].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return {
    totalCount: items.length,
    assistanceCount: assistanceItems.length,
    reservationCount: reservationItems.length,
    items,
    assistanceItems,
    reservationItems,
  };
}

export async function resolveAssistanceRequest(id: number) {
  const req = await prisma.serviceRequest.findUnique({ where: { id } });
  if (!req) throw new NotFoundError(`Yêu cầu hỗ trợ không tồn tại #${id}`);
  await prisma.serviceRequest.update({ where: { id }, data: { status: 'RESOLVED' } });
}

export async function createCustomerAssistanceRequest(tableId: number, input: { requestType?: string; note?: string } | undefined) {
  const table = await prisma.restaurantTable.findUnique({ where: { id: tableId } });
  if (!table) throw new NotFoundError(`Không tìm thấy bàn ăn #${tableId}`);
  const note = input?.note && input.note.trim() ? input.note.trim() : 'Khách gọi nhân viên hỗ trợ';
  const saved = await prisma.serviceRequest.create({
    data: { tableId, requestType: input?.requestType ?? 'CALL_WAITER', note, status: 'PENDING' },
    include: { table: true },
  });
  return fromServiceRequest(saved);
}

export async function createTestAssistanceRequest(tableId: number | null, note: string | null) {
  let table: RestaurantTable | null;
  if (tableId != null) {
    table = await prisma.restaurantTable.findUnique({ where: { id: tableId } });
    if (!table) throw new NotFoundError(`Không tìm thấy bàn ăn #${tableId}`);
  } else {
    table = await prisma.restaurantTable.findFirst({ orderBy: { id: 'asc' } });
    if (!table) throw new AppError('Chưa có bàn ăn nào trong hệ thống!', 400);
  }
  const msg = note && note.trim() ? note.trim() : 'Khách tại bàn yêu cầu nhân viên hỗ trợ thêm nước và đá';
  const saved = await prisma.serviceRequest.create({
    data: { tableId: table.id, requestType: 'CALL_WAITER', note: msg, status: 'PENDING' },
    include: { table: true },
  });
  return fromServiceRequest(saved);
}
