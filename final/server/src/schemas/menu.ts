import { z } from 'zod';
import { money, optBool, optInt, optStr, reqId, reqStr } from './common';

export const createMenuItemSchema = z.object({
  name: reqStr('Tên món ăn không được để trống!'),
  sku: reqStr('Mã SKU định danh món ăn không được để trống!'),
  categoryId: reqId('Vui lòng chọn danh mục cho món ăn!'),
  price: money('Giá bán niêm yết không được để trống!', 'Giá bán phải lớn hơn hoặc bằng 0đ!'),
  costPrice: money('Giá vốn nguyên liệu không được để trống!', 'Giá vốn phải lớn hơn hoặc bằng 0đ!'),
  station: optStr,
  tag: optStr,
  description: optStr,
  imageUrl: optStr,
  displayOrder: optInt,
  dailyStock: optInt,
});
export type CreateMenuItemInput = z.infer<typeof createMenuItemSchema>;

export const updateMenuItemSchema = z.object({
  name: reqStr('Tên món ăn không được để trống!'),
  sku: optStr,
  categoryId: reqId('Danh mục không được để trống!'),
  price: money('Giá bán không được để trống!', 'Giá bán phải từ 0đ trở lên!'),
  costPrice: money('Giá vốn không được để trống!', 'Giá vốn phải từ 0đ trở lên!'),
  station: optStr,
  tag: optStr,
  description: optStr,
  imageUrl: optStr,
  displayOrder: optInt,
  isAvailable: optBool,
  dailyStock: optInt,
  remainingStock: optInt,
});
export type UpdateMenuItemInput = z.infer<typeof updateMenuItemSchema>;

export const createCategorySchema = z.object({
  name: reqStr('Tên danh mục không được để trống!'),
  description: optStr,
  displayOrder: optInt,
});
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

export const updateCategorySchema = createCategorySchema.extend({ isActive: optBool });
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;

export const menuSearchQuerySchema = z.object({
  categoryId: optInt,
  station: z.string().optional(),
  isAvailable: optBool,
  search: z.string().optional(),
});
