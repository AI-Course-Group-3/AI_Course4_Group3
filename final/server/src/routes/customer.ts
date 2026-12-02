import { Router, type Request } from 'express';
import { z } from 'zod';
import { handler, ok, parseBody, parseId, parseQuery } from '../lib/http';
import { requireRoles } from '../middleware/auth';
import { aiChatSchema } from '../schemas/ai';
import { optStr } from '../schemas/common';
import { customerCallServiceSchema, customerPlaceOrderSchema, tableLookupQuerySchema } from '../schemas/customer';
import { createReservationSchema } from '../schemas/reservation';
import * as ai from '../services/customer-ai-service';
import * as dining from '../services/customer-dining-service';
import * as notifications from '../services/notification-service';
import * as reservations from '../services/reservation-service';
import * as tables from '../services/table-service';

// Guest-facing endpoints under /api/customer (CustomerDiningController, CustomerTableController,
// CustomerReservationController, CustomerAiChatController).
export const customerRouter = Router();

/** The dining token's table, used before any tableId / tableNumber in the request (resolveTable). */
const tokenTableId = (req: Request) => (req.auth?.kind === 'customer' ? req.auth.tableId : null);
const diningRoles = requireRoles('CUSTOMER', 'WAITER', 'MANAGER');

customerRouter.get('/dining/menu', handler(async (_req, res) => ok(res, await dining.getCustomerMenu(), 'Lấy danh mục thực đơn thành công')));
customerRouter.post(
  '/dining/orders',
  diningRoles,
  handler(async (req, res) =>
    ok(
      res,
      await dining.placeOrder(parseBody(customerPlaceOrderSchema, req.body), tokenTableId(req)),
      'Đặt món thành công! Đơn hàng đã được chuyển tới Bếp & Bar.',
      201,
    ),
  ),
);
customerRouter.get(
  '/dining/tracking',
  diningRoles,
  handler(async (req, res) => {
    const q = parseQuery(tableLookupQuerySchema, req.query);
    ok(res, await dining.getOrderTracking(tokenTableId(req), q.tableId, q.tableNumber), 'Lấy thông tin tiến độ món ăn thành công');
  }),
);
customerRouter.post(
  '/dining/call-waiter',
  diningRoles,
  handler(async (req, res) => {
    const result = await dining.callWaiter(parseBody(customerCallServiceSchema, req.body), tokenTableId(req));
    ok(res, result, result.message ?? 'Đã gửi yêu cầu tới phục vụ');
  }),
);
customerRouter.post(
  '/dining/request-payment',
  diningRoles,
  handler(async (req, res) => {
    const q = parseQuery(tableLookupQuerySchema, req.query);
    const result = await dining.requestPayment(tokenTableId(req), q.tableId, q.tableNumber, q.paymentMethod ?? 'CASH');
    ok(res, result, result.message ?? 'Đã gửi yêu cầu tính tiền');
  }),
);

customerRouter.post(
  '/tables/verify-qr',
  handler(async (req, res) => {
    const { qrToken } = parseBody(z.object({ qrToken: optStr }), req.body);
    ok(res, await tables.verifyQrToken(qrToken), 'Bàn ăn hợp lệ! Đang kết nối phiên gọi món...');
  }),
);
customerRouter.post(
  '/tables/:id/call',
  handler(async (req, res) => {
    const body = parseBody(z.object({ requestType: optStr, note: optStr }), req.body ?? {});
    ok(res, await notifications.createCustomerAssistanceRequest(parseId(req), body), 'Đã gửi yêu cầu tới nhân viên phục vụ và Quản lý!');
  }),
);

customerRouter.get('/reservations/zones', handler(async (_req, res) => ok(res, await reservations.getActiveZones(), 'Lấy danh sách khu vực bàn thành công')));
customerRouter.post(
  '/reservations',
  handler(async (req, res) =>
    ok(
      res,
      await reservations.createCustomerReservation(parseBody(createReservationSchema, req.body)),
      'Yêu cầu đặt bàn của bạn đã được tiếp nhận! Quản lý sẽ gọi điện xác nhận trong ít phút.',
      201,
    ),
  ),
);

customerRouter.post('/ai/chat', handler(async (req, res) => ok(res, await ai.chatWithCustomer(parseBody(aiChatSchema, req.body)), 'AI phản hồi thành công')));
