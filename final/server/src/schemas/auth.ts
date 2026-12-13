import { z } from 'zod';
import { optStr, pin6, reqStr } from './common';

export const loginSchema = z.object({
  username: reqStr('Tên đăng nhập không được để trống'),
  pinCode: pin6('Mã PIN không được để trống', 'Mã PIN phải gồm đúng 6 chữ số'),
});

export const verifyManagerPinSchema = z.object({
  managerUsername: reqStr('Mã quản lý không được để trống'),
  pinCode: pin6('Mã PIN xác nhận không được để trống', 'Mã PIN quản lý phải gồm đúng 6 chữ số'),
  reason: optStr,
});

export const requestOtpSchema = z.object({ username: reqStr('Vui lòng nhập tên đăng nhập hoặc mã nhân viên!') });

export const resetPinSchema = z.object({
  username: reqStr('Vui lòng cung cấp mã nhân viên!'),
  otpOrRecoveryKey: reqStr('Vui lòng cung cấp mã OTP hoặc Master Recovery Key!'),
  newPinCode: pin6('Mã PIN mới không được để trống!', 'Mã PIN mới phải gồm chính xác 6 chữ số!'),
  confirmPinCode: reqStr('Vui lòng xác nhận lại mã PIN mới!'),
});
