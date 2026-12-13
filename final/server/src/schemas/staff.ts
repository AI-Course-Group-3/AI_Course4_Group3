import { z } from 'zod';
import { SHIFT_TYPE, USER_ROLE } from '../lib/enums';
import { enumOf, isoDate, optBool, optStr, pin6, reqId, reqStr } from './common';

const email = optStr.pipe(z.union([z.literal(''), z.string().email('Địa chỉ email không hợp lệ')]).optional());

export const createStaffSchema = z.object({
  username: reqStr('Tên đăng nhập không được để trống').pipe(z.string().min(3, 'Tên đăng nhập từ 3 đến 50 ký tự').max(50, 'Tên đăng nhập từ 3 đến 50 ký tự')),
  pinCode: pin6('Mã PIN không được để trống', 'Mã PIN phải gồm đúng 6 chữ số'),
  fullName: reqStr('Họ và tên không được để trống'),
  phone: optStr,
  email,
  role: enumOf(USER_ROLE, 'Vai trò không được để trống'),
});
export type CreateStaffInput = z.infer<typeof createStaffSchema>;

export const updateStaffSchema = z.object({
  fullName: reqStr('Họ và tên không được để trống'),
  phone: optStr,
  email,
  role: enumOf(USER_ROLE, 'Vai trò không được để trống'),
  isActive: optBool,
});
export type UpdateStaffInput = z.infer<typeof updateStaffSchema>;

export const changePinSchema = z.object({ newPinCode: pin6('Mã PIN mới không được để trống', 'Mã PIN mới phải gồm đúng 6 chữ số') });

export const assignShiftSchema = z.object({
  staffId: reqId('ID nhân viên không được để trống'),
  workDate: isoDate('Ngày làm việc không được để trống'),
  shiftType: enumOf(SHIFT_TYPE, 'Loại ca làm việc không được để trống'),
});

export const copyScheduleSchema = z.object({
  fromDate: isoDate('Ngày nguồn không được để trống'),
  toDate: isoDate('Ngày đích không được để trống'),
});

export const staffQuerySchema = z.object({
  search: z.string().optional(),
  role: z.enum(USER_ROLE).optional(),
  isActive: optBool,
});
