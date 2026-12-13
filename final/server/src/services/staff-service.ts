import type { Staff, StaffSchedule } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError, NotFoundError, conflict } from '../lib/errors';
import { SHIFTS, type ShiftType, type UserRole } from '../lib/enums';
import { vnDateString } from '../lib/time';
import * as realtime from '../realtime/realtime-service';
import { hashPin, isLocked } from './auth-service';
import type { CreateStaffInput, UpdateStaffInput } from '../schemas/staff';

// Port of StaffServiceImpl: staff accounts, PIN, lock/unlock, on-shift flag and shift schedules.
export const ROLE_LABEL: Record<UserRole, string> = { MANAGER: 'Quản Lý', CASHIER: 'Thu Ngân', WAITER: 'Phục Vụ', KITCHEN: 'Bếp' };
const roleLabel = (r: string) => ROLE_LABEL[r as UserRole] ?? 'Không xác định';

function formatShiftInfo(schedules: StaffSchedule[]) {
  if (schedules.length === 0) return 'Nghỉ ca / Chưa phân ca';
  const m = schedules.some((s) => s.shiftType === 'MORNING');
  const e = schedules.some((s) => s.shiftType === 'EVENING');
  if (m && e) return 'Cả 2 Ca (Sáng & Tối)';
  if (m) return 'Ca Sáng (06:00 - 14:00)';
  return 'Ca Chiều / Tối (14:00 - 22:00)';
}

async function toStaffResponse(s: Staff, today = vnDateString()) {
  const todaySchedules = await prisma.staffSchedule.findMany({ where: { staffId: s.id, workDate: today } });
  return {
    id: s.id,
    username: s.username,
    fullName: s.fullName,
    phone: s.phone,
    email: s.email,
    role: s.role,
    roleLabel: roleLabel(s.role),
    isActive: s.isActive,
    isOnShift: s.isOnShift,
    failedPinAttempts: s.failedPinAttempts,
    isLocked: isLocked(s),
    lockedAt: s.lockedAt,
    currentShift: formatShiftInfo(todaySchedules),
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
  };
}

export function toScheduleResponse(s: StaffSchedule & { staff: Staff }) {
  const shift = SHIFTS[s.shiftType as ShiftType];
  return {
    id: s.id,
    staffId: s.staff.id,
    username: s.staff.username,
    fullName: s.staff.fullName,
    phone: s.staff.phone,
    role: s.staff.role,
    roleLabel: roleLabel(s.staff.role),
    isOnShift: s.staff.isOnShift,
    workDate: s.workDate,
    shiftType: s.shiftType,
    shiftLabel: shift.label,
    startTime: `${shift.start}:00`,
    endTime: `${shift.end}:00`,
  };
}

async function findStaffOr404(id: number) {
  const staff = await prisma.staff.findUnique({ where: { id } });
  if (!staff) throw new AppError('Nhân viên không tồn tại', 404);
  return staff;
}

export async function getAllStaff(filter: { search?: string; role?: UserRole; isActive?: boolean }) {
  const keyword = filter.search?.trim() ? filter.search.trim().toLowerCase() : undefined;
  const staff = await prisma.staff.findMany({
    where: { ...(filter.role ? { role: filter.role } : {}), ...(filter.isActive != null ? { isActive: filter.isActive } : {}) },
    orderBy: { id: 'asc' },
  });
  const filtered = keyword
    ? staff.filter(
        (s) => s.fullName.toLowerCase().includes(keyword) || s.username.toLowerCase().includes(keyword) || (s.phone ?? '').includes(keyword),
      )
    : staff;
  const today = vnDateString();
  return Promise.all(filtered.map((s) => toStaffResponse(s, today)));
}

export async function getStaffById(id: number) {
  return toStaffResponse(await findStaffOr404(id));
}

export async function createStaff(input: CreateStaffInput) {
  const username = input.username.trim();
  if (await prisma.staff.findUnique({ where: { username } })) {
    throw conflict(`Tên đăng nhập / Mã nhân viên '${input.username}' đã tồn tại!`);
  }
  const saved = await prisma.staff.create({
    data: {
      username,
      pinCode: await hashPin(input.pinCode.trim()),
      fullName: input.fullName.trim(),
      phone: input.phone != null ? input.phone.trim() : null,
      email: input.email && input.email.trim() ? input.email.trim() : null,
      role: input.role,
      isActive: true,
      isOnShift: false,
    },
  });
  return toStaffResponse(saved);
}

export async function updateStaff(id: number, input: UpdateStaffInput) {
  await findStaffOr404(id);
  const updated = await prisma.staff.update({
    where: { id },
    data: {
      fullName: input.fullName.trim(),
      phone: input.phone != null ? input.phone.trim() : null,
      email: input.email && input.email.trim() ? input.email.trim() : null,
      role: input.role,
      ...(input.isActive != null ? { isActive: input.isActive } : {}),
      ...(input.isActive === true ? { failedPinAttempts: 0, lockedAt: null } : {}),
    },
  });
  return toStaffResponse(updated);
}

export async function changePin(id: number, newPin: string) {
  await findStaffOr404(id);
  await prisma.staff.update({
    where: { id },
    data: { pinCode: await hashPin(newPin.trim()), isActive: true, failedPinAttempts: 0, lockedAt: null },
  });
}

export async function toggleActiveStatus(id: number) {
  const staff = await findStaffOr404(id);
  const next = !staff.isActive;
  const saved = await prisma.staff.update({
    where: { id },
    data: next ? { isActive: true, failedPinAttempts: 0, lockedAt: null } : { isActive: false, isOnShift: false },
  });
  return toStaffResponse(saved);
}

export async function unlockStaff(id: number) {
  await findStaffOr404(id);
  const saved = await prisma.staff.update({ where: { id }, data: { isActive: true, failedPinAttempts: 0, lockedAt: null } });
  return toStaffResponse(saved);
}

export async function toggleShiftStatus(id: number) {
  const staff = await findStaffOr404(id);
  const next = !staff.isOnShift;
  const saved = await prisma.staff.update({ where: { id }, data: { isOnShift: next } });
  realtime.publish('/topic/staff', {
    type: next ? 'STAFF_LOGIN' : 'STAFF_LOGOUT',
    status: next ? 'ONLINE' : 'OFFLINE',
    note: `Quản lý đã chuyển trạng thái ca của ${staff.fullName}: ${next ? 'Trực ca' : 'Ngoại tuyến'}`,
    payload: staff.username,
  });
  return toStaffResponse(saved);
}

export async function resetAllShifts(currentManager: string | null) {
  const onShift = await prisma.staff.findMany({ where: { isOnShift: true } });
  const targets = onShift.filter((s) => !(currentManager && currentManager.toLowerCase() === s.username.toLowerCase()));
  await prisma.staff.updateMany({ where: { id: { in: targets.map((s) => s.id) } }, data: { isOnShift: false } });
  realtime.publish('/topic/staff', {
    type: 'SHIFT_CLOSED',
    status: 'OFFLINE',
    note: `Quản lý đã đặt lại toàn bộ ca trực (${targets.length} nhân sự về Ngoại tuyến)`,
    payload: 'RESET_ALL',
  });
  return targets.length;
}

export async function getStaffSummary() {
  const [totalStaff, onlineStaff, waiterCount, kitchenCount, cashierCount, managerCount] = await Promise.all([
    prisma.staff.count(),
    prisma.staff.count({ where: { isOnShift: true } }),
    prisma.staff.count({ where: { role: 'WAITER' } }),
    prisma.staff.count({ where: { role: 'KITCHEN' } }),
    prisma.staff.count({ where: { role: 'CASHIER' } }),
    prisma.staff.count({ where: { role: 'MANAGER' } }),
  ]);
  return { totalStaff, onlineStaff, waiterCount, kitchenCount, cashierCount, managerCount };
}

const byShiftThenName = (a: StaffSchedule & { staff: Staff }, b: StaffSchedule & { staff: Staff }) =>
  a.shiftType.localeCompare(b.shiftType) || a.staff.fullName.localeCompare(b.staff.fullName, 'vi');

export async function getDaySchedule(date?: string) {
  const workDate = date ?? vnDateString();
  const schedules = (await prisma.staffSchedule.findMany({ where: { workDate }, include: { staff: true } })).sort(byShiftThenName);
  const morningShift = schedules.filter((s) => s.shiftType === 'MORNING').map(toScheduleResponse);
  const eveningShift = schedules.filter((s) => s.shiftType === 'EVENING').map(toScheduleResponse);
  return { workDate, morningShift, eveningShift, totalMorning: morningShift.length, totalEvening: eveningShift.length };
}

export async function getSchedulesBetween(startDate: string, endDate: string) {
  const schedules = await prisma.staffSchedule.findMany({
    where: { workDate: { gte: startDate, lte: endDate } },
    include: { staff: true },
  });
  return schedules
    .sort((a, b) => a.workDate.localeCompare(b.workDate) || a.shiftType.localeCompare(b.shiftType))
    .map(toScheduleResponse);
}

export async function assignShift(input: { staffId: number; workDate: string; shiftType: ShiftType }) {
  const staff = await findStaffOr404(input.staffId);
  if (!staff.isActive) throw new AppError('Không thể phân ca cho nhân viên đang bị khóa tài khoản!', 400);
  const exists = await prisma.staffSchedule.findUnique({
    where: { staffId_workDate_shiftType: { staffId: staff.id, workDate: input.workDate, shiftType: input.shiftType } },
  });
  if (exists) {
    throw conflict(`Nhân viên [${staff.fullName}] đã có lịch trực ca ${SHIFTS[input.shiftType].label} vào ngày này rồi!`);
  }
  const saved = await prisma.staffSchedule.create({
    data: { staffId: staff.id, workDate: input.workDate, shiftType: input.shiftType },
    include: { staff: true },
  });
  return toScheduleResponse(saved);
}

export async function removeShift(id: number) {
  const schedule = await prisma.staffSchedule.findUnique({ where: { id } });
  if (!schedule) throw new NotFoundError('Bản ghi phân ca không tồn tại');
  await prisma.staffSchedule.delete({ where: { id } });
}

export async function removeShiftByDetails(staffId: number, workDate: string, shiftType: ShiftType) {
  await prisma.staffSchedule.deleteMany({ where: { staffId, workDate, shiftType } });
}

export async function copySchedule(fromDate: string, toDate: string) {
  if (fromDate === toDate) throw new AppError('Ngày nguồn và ngày đích không được trùng nhau!', 400);
  const source = await prisma.staffSchedule.findMany({ where: { workDate: fromDate }, include: { staff: true } });
  if (source.length === 0) throw new AppError(`Ngày nguồn (${fromDate}) chưa có dữ liệu phân ca nào để sao chép!`, 400);
  let copied = 0;
  for (const s of source) {
    if (!s.staff.isActive) continue;
    const exists = await prisma.staffSchedule.findUnique({
      where: { staffId_workDate_shiftType: { staffId: s.staffId, workDate: toDate, shiftType: s.shiftType } },
    });
    if (exists) continue;
    await prisma.staffSchedule.create({ data: { staffId: s.staffId, workDate: toDate, shiftType: s.shiftType } });
    copied += 1;
  }
  return copied;
}
