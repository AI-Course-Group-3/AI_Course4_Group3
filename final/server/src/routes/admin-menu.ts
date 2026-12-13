import { Router } from 'express';
import multer from 'multer';
import { handler, ok, parseBody, parseId, parseQuery } from '../lib/http';
import { requireRoles } from '../middleware/auth';
import { createCategorySchema, createMenuItemSchema, menuSearchQuerySchema, updateCategorySchema, updateMenuItemSchema } from '../schemas/menu';
import * as menu from '../services/menu-service';

// /api/admin/menu (AdminMenuController)
export const adminMenuRouter = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
const manager = requireRoles('MANAGER');

adminMenuRouter.use(requireRoles('MANAGER', 'WAITER', 'CASHIER'));

adminMenuRouter.get('/summary', manager, handler(async (_req, res) => ok(res, await menu.getMenuSummary(), 'Lấy số liệu KPI thực đơn thành công!')));

adminMenuRouter.get(
  '/items',
  handler(async (req, res) => ok(res, await menu.searchMenuItems(parseQuery(menuSearchQuerySchema, req.query)), 'Lấy danh sách món ăn thành công!')),
);
adminMenuRouter.get('/items/:id', handler(async (req, res) => ok(res, await menu.getMenuItemById(parseId(req)), 'Lấy thông tin món ăn thành công!')));
adminMenuRouter.post(
  '/items',
  manager,
  handler(async (req, res) => ok(res, await menu.createMenuItem(parseBody(createMenuItemSchema, req.body)), 'Thêm món ăn mới thành công!', 201)),
);
adminMenuRouter.put(
  '/items/:id',
  manager,
  handler(async (req, res) => ok(res, await menu.updateMenuItem(parseId(req), parseBody(updateMenuItemSchema, req.body)), 'Cập nhật cấu hình món ăn thành công!')),
);
adminMenuRouter.patch(
  '/items/:id/toggle-availability',
  manager,
  handler(async (req, res) => ok(res, await menu.toggleMenuItemAvailability(parseId(req)), 'Đã cập nhật trạng thái phục vụ của món!')),
);
adminMenuRouter.delete(
  '/items/:id',
  manager,
  handler(async (req, res) => {
    await menu.deleteMenuItem(parseId(req));
    ok(res, null, 'Đã xóa món ăn khỏi thực đơn!');
  }),
);

adminMenuRouter.get('/categories', handler(async (_req, res) => ok(res, await menu.getAllCategories(), 'Lấy danh sách nhóm danh mục thành công!')));
adminMenuRouter.post(
  '/categories',
  manager,
  handler(async (req, res) => ok(res, await menu.createCategory(parseBody(createCategorySchema, req.body)), 'Tạo nhóm danh mục mới thành công!', 201)),
);
adminMenuRouter.put(
  '/categories/:id',
  manager,
  handler(async (req, res) => ok(res, await menu.updateCategory(parseId(req), parseBody(updateCategorySchema, req.body)), 'Cập nhật nhóm danh mục thành công!')),
);
adminMenuRouter.delete(
  '/categories/:id',
  manager,
  handler(async (req, res) => {
    await menu.deleteCategory(parseId(req));
    ok(res, null, 'Đã xóa nhóm danh mục thành công!');
  }),
);

// The old syncMenuToKdsAndPos only wrote a log line; screens refresh through the realtime topics.
adminMenuRouter.post(
  '/sync',
  manager,
  handler(async (_req, res) => ok(res, null, 'Đã đồng bộ thực đơn xuống tất cả trạm Bếp KDS và Máy Thu Ngân POS!')),
);

adminMenuRouter.post(
  '/upload-image',
  manager,
  upload.single('file'),
  handler(async (req, res) => ok(res, { imageUrl: await menu.uploadDishImage(req.file) }, 'Tải ảnh món ăn lên thành công!')),
);
