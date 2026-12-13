import { Router } from 'express';
import { z } from 'zod';
import { handler, ok, parseBody, parseId, parseQuery } from '../lib/http';
import { requireRoles } from '../middleware/auth';
import { optStr } from '../schemas/common';
import { closeEmptySessionSchema, mergeTableSchema, openTableSchema, transferTableSchema, waiterAddOrderSchema } from '../schemas/table';
import * as waiter from '../services/waiter-service';
import * as zones from '../services/zone-service';

// /api/waiter (WaiterController)
export const waiterRouter = Router();
waiterRouter.use(requireRoles('WAITER', 'MANAGER', 'KITCHEN', 'CASHIER'));

const optionalBody = <S extends z.ZodTypeAny>(schema: S, body: unknown): z.infer<S> | undefined =>
  body && typeof body === 'object' && Object.keys(body).length > 0 ? parseBody(schema, body) : undefined;

waiterRouter.get('/zones', handler(async (_req, res) => ok(res, await zones.getAllZones(), 'Lấy danh sách khu vực thành công!')));
waiterRouter.get(
  '/tables',
  handler(async (req, res) => ok(res, await waiter.getFloorPlan(parseQuery(z.object({ zone: optStr }), req.query).zone), 'Lấy sơ đồ bàn phục vụ thành công!')),
);
waiterRouter.post(
  '/tables/transfer',
  handler(async (req, res) => {
    await waiter.transferTable(parseBody(transferTableSchema, req.body));
    ok(res, null, 'Chuyển bàn thành công!');
  }),
);
waiterRouter.post(
  '/tables/merge',
  handler(async (req, res) => {
    await waiter.mergeTables(parseBody(mergeTableSchema, req.body));
    ok(res, null, 'Gộp bàn thành công!');
  }),
);
waiterRouter.post(
  '/tables/:id/open',
  handler(async (req, res) => ok(res, await waiter.openTableSession(parseId(req), optionalBody(openTableSchema, req.body)), 'Đã mở bàn đón khách thành công!')),
);
waiterRouter.post('/tables/:id/cancel-reservation', handler(async (req, res) => ok(res, await waiter.cancelReservation(parseId(req)), 'Đã hủy đặt bàn thành công!')));
waiterRouter.post('/tables/:id/clean', handler(async (req, res) => ok(res, await waiter.completeCleaning(parseId(req)), 'Đã dọn xong bàn, sẵn sàng đón khách!')));
waiterRouter.post('/tables/:id/deliver', handler(async (req, res) => ok(res, await waiter.confirmDeliverFood(parseId(req)), 'Đã xác nhận bưng món lên bàn!')));
waiterRouter.post(
  '/tables/:id/items/:itemId/deliver',
  handler(async (req, res) => ok(res, await waiter.confirmDeliverSingleItem(parseId(req), parseId(req, 'itemId')), 'Đã xác nhận bưng món lên bàn!')),
);
waiterRouter.patch(
  '/requests/:id/resolve',
  handler(async (req, res) => {
    await waiter.resolveServiceRequest(parseId(req));
    ok(res, null, 'Đã xử lý xong yêu cầu chuông gọi!');
  }),
);
waiterRouter.post(
  '/tables/:id/orders',
  handler(async (req, res) =>
    ok(res, await waiter.addOrderToTable(parseId(req), parseBody(waiterAddOrderSchema, req.body)), 'Đã gửi đợt gọi món vào Bếp thành công!'),
  ),
);
waiterRouter.post(
  '/tables/:id/request-payment',
  handler(async (req, res) => ok(res, await waiter.requestPayment(parseId(req)), 'Đã gửi yêu cầu thanh toán tới Quầy Thu Ngân!')),
);
waiterRouter.get('/menu', handler(async (_req, res) => ok(res, await waiter.getMenuCatalog(), 'Lấy danh mục thực đơn thành công!')));
waiterRouter.post(
  '/tables/:id/close-empty',
  handler(async (req, res) =>
    ok(res, await waiter.closeEmptySession(parseId(req), optionalBody(closeEmptySessionSchema, req.body)), 'Đã đóng phiên bàn trống và giải phóng bàn thành công!'),
  ),
);
