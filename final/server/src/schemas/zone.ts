import { z } from 'zod';
import { optInt, optStr, reqStr } from './common';

export const createZoneSchema = z.object({
  zoneCode: reqStr('Mã khu vực không được để trống!')
    .pipe(z.string().max(50, 'Mã khu vực tối đa 50 ký tự!'))
    .pipe(z.string().regex(/^[A-Za-z0-9_-]+$/, 'Mã khu vực chỉ được chứa chữ cái, số, gạch dưới hoặc gạch nối (ví dụ: ZONE_3, ROOFTOP)!')),
  name: reqStr('Tên khu vực không được để trống!').pipe(z.string().max(100, 'Tên khu vực tối đa 100 ký tự!')),
  description: optStr.pipe(z.string().max(255, 'Mô tả tối đa 255 ký tự!').optional()),
  displayOrder: optInt,
});
export type CreateZoneInput = z.infer<typeof createZoneSchema>;

export const updateZoneSchema = createZoneSchema.omit({ zoneCode: true });
export type UpdateZoneInput = z.infer<typeof updateZoneSchema>;
