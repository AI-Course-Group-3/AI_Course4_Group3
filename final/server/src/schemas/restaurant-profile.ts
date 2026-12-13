import { z } from 'zod';
import { optStr, reqStr } from './common';

export const updateProfileSchema = z.object({
  name: reqStr('Tên nhà hàng không được để trống'),
  brandName: reqStr('Tên thương hiệu không được để trống'),
  tagline: optStr,
  address: reqStr('Địa chỉ quán không được để trống'),
  phone: reqStr('Số điện thoại liên hệ không được để trống'),
  taxCode: optStr,
  wifiName: optStr,
  wifiPassword: optStr,
  footerMessage: optStr,
  logoUrl: optStr,
  bankAccountName: optStr,
  bankAccountNumber: optStr,
  bankName: optStr,
  bankBin: optStr,
});
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
