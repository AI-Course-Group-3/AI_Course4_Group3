import { Router } from 'express';
import { z } from 'zod';
import { TABLE_STATUS } from '../lib/enums';
import { handler, ok, parseBody, parseId, parseQuery } from '../lib/http';
import { requireRoles } from '../middleware/auth';
import { optInt, optStr } from '../schemas/common';
import { createTableSchema, mergeTableSchema, transferTableSchema, updateTableSchema, updateTableStatusSchema, waiterAddOrderSchema } from '../schemas/table';
import * as tables from '../services/table-service';

// /api/admin/tables (AdminTableController)
export const adminTablesRouter = Router();
const manager = requireRoles('MANAGER');

adminTablesRouter.use(requireRoles('MANAGER', 'WAITER', 'CASHIER'));

const listQuery = z.object({ zone: optStr, status: z.enum(TABLE_STATUS).optional(), search: optStr });

adminTablesRouter.get('/summary', handler(async (_req, res) => ok(res, await tables.getTableSummary(), 'Lấy dữ liệu thống kê bàn thành công!')));
adminTablesRouter.get('/', handler(async (req, res) => ok(res, await tables.getTables(parseQuery(listQuery, req.query)), 'Lấy danh sách bàn thành công!')));

adminTablesRouter.post(
  '/transfer',
  handler(async (req, res) => ok(res, await tables.transferTable(parseBody(transferTableSchema, req.body)), 'Chuyển bàn thành công!')),
);
adminTablesRouter.post('/merge', handler(async (req, res) => ok(res, await tables.mergeTables(parseBody(mergeTableSchema, req.body)), 'Gộp bàn thành công!')));
adminTablesRouter.patch(
  '/requests/:id/resolve',
  handler(async (req, res) => {
    await tables.resolveServiceRequest(parseId(req));
    ok(res, null, 'Đã xử lý xong yêu cầu tại bàn!');
  }),
);
adminTablesRouter.patch(
  '/items/:orderItemId/quantity',
  handler(async (req, res) => {
    const { quantity } = parseBody(z.object({ quantity: optInt }), req.body);
    ok(res, await tables.updateOrderItemQuantity(parseId(req, 'orderItemId'), quantity ?? 1), 'Đã cập nhật số lượng món thành công!');
  }),
);
adminTablesRouter.post(
  '/items/:orderItemId/cancel',
  handler(async (req, res) => {
    const reason = req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0 ? parseBody(z.object({ reason: optStr }), req.body).reason : 'Quản lý hủy';
    ok(res, await tables.cancelOrderItem(parseId(req, 'orderItemId'), reason), 'Đã hủy món ăn tại bàn thành công!');
  }),
);

adminTablesRouter.get('/:id', handler(async (req, res) => ok(res, await tables.getTableById(parseId(req)), 'Lấy chi tiết bàn thành công!')));
adminTablesRouter.post(
  '/',
  manager,
  handler(async (req, res) => ok(res, await tables.createTable(parseBody(createTableSchema, req.body)), 'Thêm bàn mới thành công!', 201)),
);
adminTablesRouter.put(
  '/:id',
  manager,
  handler(async (req, res) => ok(res, await tables.updateTable(parseId(req), parseBody(updateTableSchema, req.body)), 'Cập nhật thông tin bàn thành công!')),
);
adminTablesRouter.patch(
  '/:id/status',
  handler(async (req, res) =>
    ok(res, await tables.updateTableStatus(parseId(req), parseBody(updateTableStatusSchema, req.body)), 'Cập nhật trạng thái bàn thành công!'),
  ),
);
adminTablesRouter.post(
  '/:id/refresh-qr',
  manager,
  handler(async (req, res) => ok(res, await tables.refreshQrToken(parseId(req)), 'Đã làm mới mã QR token cho bàn thành công!')),
);
adminTablesRouter.delete(
  '/:id',
  manager,
  handler(async (req, res) => {
    await tables.deleteTable(parseId(req));
    ok(res, null, 'Đã xóa bàn ăn thành công!');
  }),
);
adminTablesRouter.get('/:id/orders', handler(async (req, res) => ok(res, await tables.getTableActiveOrders(parseId(req)), 'Lấy danh sách món tại bàn thành công!')));
adminTablesRouter.patch(
  '/:tableId/resolve-all-requests',
  handler(async (req, res) => {
    await tables.resolveAllRequestsForTable(parseId(req, 'tableId'));
    ok(res, null, 'Đã xử lý xong toàn bộ yêu cầu của bàn!');
  }),
);
adminTablesRouter.post(
  '/:tableId/add-items',
  handler(async (req, res) =>
    ok(res, await tables.addItemsToTable(parseId(req, 'tableId'), parseBody(waiterAddOrderSchema, req.body)), 'Đã thêm món vào bàn thành công!'),
  ),
);
adminTablesRouter.post(
  '/:tableId/check-in-reservation',
  handler(async (req, res) => {
    const { reservationId } = parseQuery(z.object({ reservationId: optInt }), req.query);
    ok(
      res,
      await tables.checkInReservationForTable(parseId(req, 'tableId'), reservationId),
      'Check-in đón khách đặt bàn thành công! Đã mở phiên ăn và nạp món đặt trước vào hệ thống.',
    );
  }),
);
