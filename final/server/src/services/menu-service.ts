import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Category, MenuItem } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { env } from '../lib/env';
import { AppError, NotFoundError, conflict } from '../lib/errors';
import * as realtime from '../realtime/realtime-service';
import type { CreateCategoryInput, CreateMenuItemInput, UpdateCategoryInput, UpdateMenuItemInput } from '../schemas/menu';

// Port of MenuServiceImpl (admin menu: dishes, categories, image upload).
export const SOLD_OUT_TAG = 'Tạm Hết (86d)';
const DEFAULT_IMAGE = 'https://images.unsplash.com/photo-1544025162-d76694265947?w=500';

export const calculateProfit = (m: Pick<MenuItem, 'price' | 'costPrice'>) => m.price - m.costPrice;
export const calculateMarginPercent = (m: Pick<MenuItem, 'price' | 'costPrice'>) =>
  m.price > 0 ? Math.round(((m.price - m.costPrice) / m.price) * 10000) / 100 : 0;

/** Order used everywhere for menu lists: sellable first, then displayOrder ASC, id DESC. */
export function sortMenuItems<T extends Pick<MenuItem, 'isAvailable' | 'remainingStock' | 'displayOrder' | 'id'>>(items: T[]): T[] {
  const sellable = (m: T) => (m.isAvailable && (m.remainingStock == null || m.remainingStock > 0) ? 0 : 1);
  return [...items].sort((a, b) => sellable(a) - sellable(b) || a.displayOrder - b.displayOrder || b.id - a.id);
}

export function toAdminMenuItem(item: MenuItem & { category?: Category | null }) {
  return {
    id: item.id,
    sku: item.sku,
    name: item.name,
    categoryId: item.category ? item.category.id : item.categoryId,
    categoryName: item.category ? item.category.name : 'Chưa phân loại',
    station: item.station,
    price: item.price,
    costPrice: item.costPrice,
    profit: calculateProfit(item),
    marginPercent: calculateMarginPercent(item),
    isAvailable: item.isAvailable,
    dailyStock: item.dailyStock,
    remainingStock: item.remainingStock,
    tag: item.tag,
    description: item.description,
    imageUrl: item.imageUrl,
    displayOrder: item.displayOrder,
    isActive: item.isActive,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

export async function getMenuSummary() {
  const activeDishes = await prisma.menuItem.count({ where: { isAvailable: true, isActive: true } });
  const pausedDishes = await prisma.menuItem.count({ where: { isAvailable: false, isActive: true } });
  const all = await prisma.menuItem.findMany({ where: { isActive: true } });
  let averageMarginPercent = 0;
  if (all.length > 0) {
    const total = all.reduce((acc, m) => acc + calculateMarginPercent(m), 0);
    averageMarginPercent = Math.round((total / all.length) * 10) / 10;
  }
  return { totalDishes: activeDishes + pausedDishes, activeDishes, pausedDishes, averageMarginPercent };
}

export async function searchMenuItems(filter: { categoryId?: number; station?: string; isAvailable?: boolean; search?: string }) {
  const station = filter.station && filter.station.toUpperCase() !== 'ALL' ? filter.station.trim() : undefined;
  const keyword = filter.search?.trim() ? filter.search.trim().toLowerCase() : undefined;
  const items = await prisma.menuItem.findMany({
    where: {
      isActive: true,
      ...(filter.categoryId != null ? { categoryId: filter.categoryId } : {}),
      ...(station ? { station } : {}),
      ...(filter.isAvailable != null ? { isAvailable: filter.isAvailable } : {}),
    },
    include: { category: true },
  });
  const filtered = keyword
    ? items.filter((m) => m.name.toLowerCase().includes(keyword) || m.sku.toLowerCase().includes(keyword))
    : items;
  return sortMenuItems(filtered).map(toAdminMenuItem);
}

async function findItemOr404(id: number) {
  const item = await prisma.menuItem.findUnique({ where: { id }, include: { category: true } });
  if (!item) throw new NotFoundError(`Món ăn không tồn tại với ID: ${id}`);
  return item;
}

export async function getMenuItemById(id: number) {
  return toAdminMenuItem(await findItemOr404(id));
}

export async function createMenuItem(input: CreateMenuItemInput) {
  const sku = input.sku.trim().toUpperCase();
  if (await prisma.menuItem.findUnique({ where: { sku } })) {
    throw conflict(`Mã SKU '${sku}' đã tồn tại! Vui lòng chọn mã khác.`);
  }
  const category = await prisma.category.findUnique({ where: { id: input.categoryId } });
  if (!category) throw new NotFoundError(`Danh mục món ăn không tồn tại với ID: ${input.categoryId}`);
  let displayOrder = input.displayOrder ?? 0;
  if (displayOrder === 0) displayOrder = (await prisma.menuItem.count()) + 1;
  const dailyStock = input.dailyStock != null && input.dailyStock > 0 ? input.dailyStock : null;
  const saved = await prisma.menuItem.create({
    data: {
      categoryId: category.id,
      sku,
      name: input.name.trim(),
      description: input.description != null ? input.description.trim() : null,
      price: input.price,
      costPrice: input.costPrice ?? 0,
      station: input.station?.toUpperCase() === 'WAITER' ? 'WAITER' : 'KITCHEN',
      tag: input.tag != null ? input.tag.trim() : 'Món Mới',
      imageUrl: input.imageUrl != null ? input.imageUrl.trim() : DEFAULT_IMAGE,
      isAvailable: true,
      dailyStock,
      remainingStock: dailyStock,
      displayOrder,
      isActive: true,
    },
    include: { category: true },
  });
  return toAdminMenuItem(saved);
}

export async function updateMenuItem(id: number, input: UpdateMenuItemInput) {
  const item = await findItemOr404(id);
  const data: Partial<MenuItem> = {};
  if (input.sku && input.sku.trim()) {
    const sku = input.sku.trim().toUpperCase();
    const other = await prisma.menuItem.findFirst({ where: { sku, NOT: { id } } });
    if (other) throw conflict(`Mã SKU '${sku}' đã thuộc về món ăn khác!`);
    data.sku = sku;
  }
  if (input.categoryId != null && input.categoryId !== item.categoryId) {
    const category = await prisma.category.findUnique({ where: { id: input.categoryId } });
    if (!category) throw new NotFoundError(`Danh mục không tồn tại với ID: ${input.categoryId}`);
    data.categoryId = category.id;
  }
  data.name = input.name.trim();
  data.price = input.price;
  data.costPrice = input.costPrice;
  if (input.station != null) data.station = input.station.toUpperCase() === 'WAITER' ? 'WAITER' : 'KITCHEN';
  let tag = input.tag != null ? input.tag.trim() : item.tag;
  if (input.description != null) data.description = input.description.trim();
  if (input.imageUrl != null) data.imageUrl = input.imageUrl.trim();
  if (input.displayOrder != null) data.displayOrder = input.displayOrder;

  const dailyStock = input.dailyStock != null && input.dailyStock > 0 ? input.dailyStock : null;
  const remainingStock = input.remainingStock != null && input.remainingStock >= 0 ? input.remainingStock : null;
  data.dailyStock = dailyStock;
  data.remainingStock = remainingStock;
  let isAvailable = item.isAvailable;
  if (remainingStock != null && remainingStock <= 0) {
    isAvailable = false;
    tag = SOLD_OUT_TAG;
  } else if (tag === SOLD_OUT_TAG || !isAvailable) {
    isAvailable = true;
    if (tag === SOLD_OUT_TAG) tag = 'Đang Bán';
  }
  if (input.isAvailable != null && (remainingStock == null || remainingStock > 0)) {
    isAvailable = input.isAvailable;
    if (!input.isAvailable && tag === 'Đang Bán') tag = SOLD_OUT_TAG;
  }
  data.isAvailable = isAvailable;
  data.tag = tag;
  const updated = await prisma.menuItem.update({ where: { id }, data, include: { category: true } });
  realtime.notifyMenuItemAvailability(updated.id, updated.name, updated.isAvailable, updated.remainingStock);
  return toAdminMenuItem(updated);
}

export async function toggleMenuItemAvailability(id: number) {
  const item = await findItemOr404(id);
  const next = !item.isAvailable;
  const tag = !next ? SOLD_OUT_TAG : item.tag === SOLD_OUT_TAG ? 'Đang Bán' : item.tag;
  const updated = await prisma.menuItem.update({ where: { id }, data: { isAvailable: next, tag }, include: { category: true } });
  realtime.notifyMenuItemAvailability(updated.id, updated.name, updated.isAvailable, updated.remainingStock);
  return toAdminMenuItem(updated);
}

/** Soft delete (isActive = false) so old orders keep their dish. */
export async function deleteMenuItem(id: number) {
  await findItemOr404(id);
  await prisma.menuItem.update({ where: { id }, data: { isActive: false } });
}

async function toCategoryResponse(cat: Category, dishCount?: number) {
  return {
    id: cat.id,
    name: cat.name,
    description: cat.description,
    displayOrder: cat.displayOrder,
    dishCount: dishCount ?? (await prisma.menuItem.count({ where: { categoryId: cat.id, isActive: true } })),
    isActive: cat.isActive,
    createdAt: cat.createdAt,
    updatedAt: cat.updatedAt,
  };
}

export async function getAllCategories() {
  const categories = await prisma.category.findMany({ where: { isActive: true }, orderBy: { displayOrder: 'asc' } });
  return Promise.all(categories.map((c) => toCategoryResponse(c)));
}

export async function createCategory(input: CreateCategoryInput) {
  const name = input.name.trim();
  if (await prisma.category.findUnique({ where: { name } })) throw conflict(`Tên danh mục '${name}' đã tồn tại!`);
  let displayOrder = input.displayOrder ?? 0;
  if (displayOrder === 0) displayOrder = (await prisma.category.count()) + 1;
  const saved = await prisma.category.create({
    data: { name, description: input.description != null ? input.description.trim() : null, displayOrder, isActive: true },
  });
  return toCategoryResponse(saved, 0);
}

export async function updateCategory(id: number, input: UpdateCategoryInput) {
  const category = await prisma.category.findUnique({ where: { id } });
  if (!category) throw new NotFoundError(`Danh mục không tồn tại với ID: ${id}`);
  const name = input.name.trim();
  if (await prisma.category.findFirst({ where: { name, NOT: { id } } })) throw conflict(`Tên danh mục '${name}' đã được sử dụng!`);
  const updated = await prisma.category.update({
    where: { id },
    data: {
      name,
      ...(input.description != null ? { description: input.description.trim() } : {}),
      ...(input.displayOrder != null ? { displayOrder: input.displayOrder } : {}),
      ...(input.isActive != null ? { isActive: input.isActive } : {}),
    },
  });
  return toCategoryResponse(updated);
}

export async function deleteCategory(id: number) {
  const category = await prisma.category.findUnique({ where: { id } });
  if (!category) throw new NotFoundError(`Danh mục không tồn tại với ID: ${id}`);
  const dishCount = await prisma.menuItem.count({ where: { categoryId: id, isActive: true } });
  if (dishCount > 0) {
    throw new AppError(
      `Không thể xóa danh mục '${category.name}' vì đang có ${dishCount} món ăn trực thuộc. Vui lòng chuyển các món sang danh mục khác trước khi xóa!`,
      400,
    );
  }
  await prisma.category.update({ where: { id }, data: { isActive: false } });
}

const ALLOWED_EXT = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];
const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

export const uploadRoot = () => path.resolve(process.cwd(), env.UPLOAD_DIR);

/** Save an uploaded dish/logo image and return its public URL (/api/uploads/menu/<file>). */
export async function uploadDishImage(file: { originalname: string; mimetype: string; size: number; buffer: Buffer } | undefined) {
  if (!file || file.size === 0) throw new AppError('Vui lòng chọn file hình ảnh hợp lệ!', 400);
  if (file.size > 5 * 1024 * 1024) throw new AppError('Dung lượng hình ảnh không được vượt quá 5MB!', 400);
  const ext = file.originalname.includes('.') ? file.originalname.slice(file.originalname.lastIndexOf('.')).toLowerCase() : '';
  if (!ALLOWED_EXT.includes(ext) || !ALLOWED_MIME.includes(file.mimetype.toLowerCase())) {
    throw new AppError('Định dạng file không hợp lệ! Vui lòng chỉ tải lên file hình ảnh (.jpg, .jpeg, .png, .webp, .gif).', 400);
  }
  const dir = uploadRoot();
  await mkdir(dir, { recursive: true });
  const filename = `dish-${Date.now()}-${randomUUID().slice(0, 8)}${ext}`;
  await writeFile(path.join(dir, filename), file.buffer);
  return `/api/uploads/menu/${filename}`;
}
