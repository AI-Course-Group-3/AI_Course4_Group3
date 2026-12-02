import { randomInt } from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { Staff } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { env } from '../lib/env';
import { AppError } from '../lib/errors';
import { generateStaffToken } from '../lib/jwt';
import { isWithinShift, type ShiftType } from '../lib/enums';
import { fmtDDMMYYYY, fmtHHmm, vnDateString, vnMinutesOfDay } from '../lib/time';
import * as realtime from '../realtime/realtime-service';
import { sendOtpEmail } from './email-service';

// Port of AuthServiceImpl: PIN login with lock after 5 wrong PINs, shift check, heartbeat, OTP PIN reset.
export const MAX_PIN_ATTEMPTS = 5;
const LOCKED_BY_PIN = 'Tài khoản của bạn đã bị KHÓA do nhập sai mã PIN 5 lần liên tiếp! Vui lòng liên hệ Quản lý để mở khóa.';

export const isLocked = (s: Pick<Staff, 'isActive' | 'failedPinAttempts'>) => !s.isActive || s.failedPinAttempts >= MAX_PIN_ATTEMPTS;

/** Record a wrong PIN; locks the account (isActive=false) on the 5th attempt. Returns the updated staff. */
export async function recordFailedAttempt(staff: Staff): Promise<Staff> {
  const attempts = staff.failedPinAttempts + 1;
  const lock = attempts >= MAX_PIN_ATTEMPTS;
  return prisma.staff.update({
    where: { id: staff.id },
    data: { failedPinAttempts: attempts, ...(lock ? { isActive: false, isOnShift: false, lockedAt: new Date() } : {}) },
  });
}

async function resetFailedAttempts(staff: Staff) {
  if (staff.failedPinAttempts > 0) {
    await prisma.staff.update({ where: { id: staff.id }, data: { failedPinAttempts: 0, lockedAt: null } });
  }
}

export const hashPin = (pin: string) => bcrypt.hash(pin, 10);
export const pinMatches = (pin: string, hash: string) => bcrypt.compare(pin, hash);

// Last heartbeat per username, used by the shift monitor below.
const lastHeartbeat = new Map<string, number>();
const serverStartedAt = Date.now();
const otpStorage = new Map<string, { otp: string; expiresAt: number }>();

export async function login(usernameRaw: string, pinRaw: string) {
  const username = usernameRaw.trim();
  const pin = pinRaw.trim();
  const staff = await prisma.staff.findUnique({ where: { username } });
  if (!staff) throw new AppError('Sai tên đăng nhập hoặc mã PIN!', 401);
  if (isLocked(staff)) {
    throw new AppError(
      staff.failedPinAttempts >= MAX_PIN_ATTEMPTS ? LOCKED_BY_PIN : 'Tài khoản của bạn hiện đang bị khóa hoặc đã ngưng hoạt động! Vui lòng liên hệ Quản lý.',
      403,
    );
  }
  if (!(await pinMatches(pin, staff.pinCode))) {
    const updated = await recordFailedAttempt(staff);
    if (isLocked(updated)) throw new AppError(LOCKED_BY_PIN, 403);
    const remaining = MAX_PIN_ATTEMPTS - updated.failedPinAttempts;
    throw new AppError(`Mã PIN không chính xác! Bạn còn ${remaining} lần thử trước khi tài khoản bị khóa.`, 401);
  }
  await resetFailedAttempts(staff);

  let assignedShift = 'NONE';
  if (staff.role !== 'MANAGER') {
    const today = vnDateString();
    const schedules = await prisma.staffSchedule.findMany({ where: { staffId: staff.id, workDate: today } });
    const todayLabel = fmtDDMMYYYY(new Date());
    if (schedules.length === 0) {
      throw new AppError(`Bạn không có lịch làm việc trong ngày hôm nay (${todayLabel})! Vui lòng liên hệ Quản lý.`, 403);
    }
    const nowMin = vnMinutesOfDay();
    const active = schedules.find((s) => isWithinShift(s.shiftType as ShiftType, nowMin));
    if (!active) {
      throw new AppError(
        `Hiện tại (${fmtHHmm(new Date())}) không nằm trong khung giờ làm việc của bất kỳ ca trực nào bạn được phân công hôm nay (${todayLabel})! Vui lòng liên hệ Quản lý.`,
        403,
      );
    }
    assignedShift = active.shiftType;
  }

  const onShift = await prisma.staff.update({ where: { id: staff.id }, data: { isOnShift: true } });
  lastHeartbeat.set(staff.username, Date.now());
  realtime.publish('/topic/staff', {
    type: 'STAFF_LOGIN',
    status: 'ONLINE',
    note: `Nhân viên ${staff.fullName} đã đăng nhập vào ca trực`,
    payload: staff.username,
  });
  return {
    accessToken: generateStaffToken(staff.username),
    tokenType: 'Bearer',
    id: staff.id,
    username: staff.username,
    fullName: staff.fullName,
    role: staff.role,
    assignedShift,
    isOnShift: onShift.isOnShift,
  };
}

/** Check a manager's PIN for approvals (void item, close shift, force checkout). Throws on failure. */
export async function verifyManagerPin(managerUsername: string, pin: string): Promise<boolean> {
  const manager = await prisma.staff.findUnique({ where: { username: managerUsername } });
  if (!manager) throw new AppError('Không tìm thấy tài khoản quản lý', 404);
  if (manager.role !== 'MANAGER') throw new AppError('Tài khoản này không có quyền Quản lý để phê duyệt!', 403);
  if (isLocked(manager)) throw new AppError('Tài khoản Quản lý này hiện đang bị khóa!', 403);
  if (!(await pinMatches(pin, manager.pinCode))) {
    const updated = await recordFailedAttempt(manager);
    if (isLocked(updated)) throw new AppError('Tài khoản Quản lý đã bị KHÓA do nhập sai mã PIN quá 5 lần!', 403);
    throw new AppError(`Mã PIN Quản lý không chính xác! Còn ${MAX_PIN_ATTEMPTS - updated.failedPinAttempts} lần thử.`, 400);
  }
  await resetFailedAttempts(manager);
  return true;
}

export async function logout(username: string) {
  const staff = await prisma.staff.findUnique({ where: { username } });
  if (!staff) return;
  await prisma.staff.update({ where: { id: staff.id }, data: { isOnShift: false } });
  lastHeartbeat.delete(staff.username);
  realtime.publish('/topic/staff', {
    type: 'STAFF_LOGOUT',
    status: 'OFFLINE',
    note: `Nhân viên ${staff.fullName} đã kết thúc ca trực`,
    payload: staff.username,
  });
}

export async function heartbeat(username: string) {
  const staff = await prisma.staff.findUnique({ where: { username: username.trim() } });
  if (!staff) throw new AppError('Nhân viên không tồn tại', 404);
  if (!staff.isActive) throw new AppError('Tài khoản nhân viên đang bị khóa!', 403);
  lastHeartbeat.set(staff.username, Date.now());
  if (!staff.isOnShift) {
    await prisma.staff.update({ where: { id: staff.id }, data: { isOnShift: true } });
    realtime.publish('/topic/staff', {
      type: 'STAFF_LOGIN',
      status: 'ONLINE',
      note: `Nhân viên ${staff.fullName} đã đồng bộ ca trực`,
      payload: staff.username,
    });
  }
  return { username: staff.username, fullName: staff.fullName, role: staff.role, isOnShift: true };
}

/** Every 30 s: staff without a heartbeat for 90 s go offline (the old @Scheduled cleanupInactiveStaffShifts). */
export async function cleanupInactiveStaffShifts(now = Date.now()) {
  if (now - serverStartedAt < 90_000) return;
  const onShift = await prisma.staff.findMany({ where: { isOnShift: true } });
  for (const staff of onShift) {
    const seen = lastHeartbeat.get(staff.username);
    if (seen == null || now - seen > 90_000) {
      await prisma.staff.update({ where: { id: staff.id }, data: { isOnShift: false } });
      lastHeartbeat.delete(staff.username);
      realtime.publish('/topic/staff', {
        type: 'STAFF_LOGOUT',
        status: 'OFFLINE',
        note: `Hệ thống tự động chuyển nhân viên ${staff.fullName} sang Ngoại tuyến do không nhận được tín hiệu`,
        payload: staff.username,
      });
    }
  }
}

export function startShiftMonitor(): NodeJS.Timeout {
  const timer = setInterval(() => {
    cleanupInactiveStaffShifts().catch((err) => console.warn('[ShiftMonitor] Lỗi:', err));
  }, 30_000);
  timer.unref();
  return timer;
}

export async function requestPinResetOtp(usernameRaw: string) {
  const username = usernameRaw.trim();
  if (!username) throw new AppError('Vui lòng cung cấp mã nhân viên Quản lý!', 400);
  const staff = await prisma.staff.findUnique({ where: { username } });
  if (!staff) throw new AppError('Tài khoản không tồn tại trên hệ thống!', 404);
  if (staff.role !== 'MANAGER') {
    throw new AppError(
      'Chức năng tự khôi phục mã PIN chỉ áp dụng cho tài khoản Quản lý (MANAGER)! Vui lòng liên hệ Quản lý cơ sở để cấp lại mã PIN.',
      403,
    );
  }
  const email = staff.email?.trim() ?? '';
  if (!email || !email.includes('@')) {
    throw new AppError(
      `Tài khoản Quản lý ${staff.fullName} (${username}) chưa được cập nhật địa chỉ email nhận OTP! Vui lòng liên hệ bộ phận kỹ thuật để bổ sung email.`,
      400,
    );
  }
  const otp = String(randomInt(100000, 1000000));
  otpStorage.set(username.toUpperCase(), { otp, expiresAt: Date.now() + 5 * 60 * 1000 });
  await sendOtpEmail(email, staff.fullName, otp);
  const maskedEmail = email.replace(/^(.{2})(.*)(@.*)$/, '$1***$3');
  return {
    success: true,
    username: staff.username,
    fullName: staff.fullName,
    role: staff.role,
    maskedEmail,
    message: `Đã gửi mã xác thực OTP (hiệu lực 5 phút) đến hộp thư: ${maskedEmail}. Vui lòng kiểm tra hộp thư đến hoặc mục Thư rác (Spam).`,
  };
}

export async function resetPinWithOtpOrRecoveryKey(input: { username: string; otpOrRecoveryKey: string; newPinCode: string; confirmPinCode: string }) {
  const username = input.username.trim();
  const key = input.otpOrRecoveryKey.trim();
  const newPin = input.newPinCode.trim();
  if (!/^\d{6}$/.test(newPin)) throw new AppError('Mã PIN mới phải gồm chính xác 6 chữ số!', 400);
  if (newPin !== input.confirmPinCode.trim()) throw new AppError('Mã PIN xác nhận không trùng khớp với mã PIN mới!', 400);
  const staff = await prisma.staff.findUnique({ where: { username } });
  if (!staff) throw new AppError('Tài khoản nhân viên không tồn tại!', 404);
  if (staff.role !== 'MANAGER') throw new AppError('Chỉ tài khoản Quản lý mới được phép thực hiện chức năng này!', 403);

  const isMasterKey = Boolean(env.MASTER_RECOVERY_KEY) && env.MASTER_RECOVERY_KEY!.toLowerCase() === key.toLowerCase();
  const entry = otpStorage.get(username.toUpperCase());
  const expired = entry != null && Date.now() > entry.expiresAt;
  const otpValid = entry != null && !expired && entry.otp === key;
  if (!isMasterKey && !otpValid) {
    if (expired) {
      otpStorage.delete(username.toUpperCase());
      throw new AppError('Mã OTP đã hết thời hạn hiệu lực (5 phút)! Vui lòng bấm gửi lại mã OTP mới.', 400);
    }
    throw new AppError('Mã OTP xác thực không chính xác hoặc đã hết hạn!', 400);
  }
  await prisma.staff.update({
    where: { id: staff.id },
    data: { pinCode: await hashPin(newPin), isActive: true, failedPinAttempts: 0, lockedAt: null },
  });
  otpStorage.delete(username.toUpperCase());
}
