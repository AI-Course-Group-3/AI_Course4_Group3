import { Router } from 'express';
import { handler, ok, parseBody, parseId } from '../lib/http';
import { requireRoles } from '../middleware/auth';
import { batchKitchenRushSchema, batchKitchenStatusSchema, kitchenStatusSchema } from '../schemas/kitchen';
import * as kitchen from '../services/kitchen-service';
import * as menu from '../services/menu-service';

// /api/kitchen (KitchenController)
export const kitchenRouter = Router();
kitchenRouter.use(requireRoles('KITCHEN', 'MANAGER', 'WAITER', 'CASHIER'));

kitchenRouter.get('/orders', handler(async (_req, res) => ok(res, await kitchen.getActiveKitchenOrders(), 'Lấy danh sách đơn chế biến thành công')));
kitchenRouter.patch(
  '/items/batch-status',
  handler(async (req, res) => {
    const body = parseBody(batchKitchenStatusSchema, req.body);
    ok(res, await kitchen.batchUpdateItemStatus(body.itemIds, body.status), 'Cập nhật trạng thái các món đã chọn thành công');
  }),
);
kitchenRouter.patch(
  '/items/batch-rush',
  handler(async (req, res) =>
    ok(res, await kitchen.batchToggleItemRush(parseBody(batchKitchenRushSchema, req.body).itemIds), 'Cập nhật ưu tiên hỏa tốc các món thành công'),
  ),
);
kitchenRouter.patch(
  '/items/:itemId/status',
  handler(async (req, res) =>
    ok(res, await kitchen.updateItemStatus(parseId(req, 'itemId'), parseBody(kitchenStatusSchema, req.body).status), 'Cập nhật trạng thái món thành công'),
  ),
);
kitchenRouter.patch(
  '/orders/:orderId/status',
  handler(async (req, res) =>
    ok(res, await kitchen.updateOrderStatus(parseId(req, 'orderId'), parseBody(kitchenStatusSchema, req.body).status), 'Cập nhật trạng thái đơn thành công'),
  ),
);
kitchenRouter.patch(
  '/orders/:orderId/rush',
  handler(async (req, res) => ok(res, await kitchen.toggleRushOrder(parseId(req, 'orderId')), 'Cập nhật trạng thái ưu tiên đơn thành công')),
);
kitchenRouter.get('/summary', handler(async (_req, res) => ok(res, await kitchen.getKitchenSummary(), 'Lấy thông số hiệu suất bếp thành công')));
kitchenRouter.get('/menu-items', handler(async (_req, res) => ok(res, await menu.searchMenuItems({}), 'Lấy danh sách món cho Bếp thành công')));
kitchenRouter.patch(
  '/items/:itemId/availability',
  handler(async (req, res) => ok(res, await menu.toggleMenuItemAvailability(parseId(req, 'itemId')), 'Cập nhật trạng thái món thành công')),
);
kitchenRouter.get('/history/today', handler(async (_req, res) => ok(res, await kitchen.getTodayCookingHistory(), 'Lấy lịch sử nấu món trong ngày thành công')));
