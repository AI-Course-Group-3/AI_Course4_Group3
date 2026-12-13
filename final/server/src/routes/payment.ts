import { Router } from 'express';
import { handler, ok, parseBody, parseId } from '../lib/http';
import { currentUsername, requireRoles } from '../middleware/auth';
import { createPayOsSchema } from '../schemas/payment';
import * as payos from '../services/payos-service';

// /api/payment/payos (PaymentController). The webhook is public and answers PayOS with a bare { code, desc }.
export const paymentRouter = Router();
const allowed = requireRoles('CASHIER', 'MANAGER', 'WAITER', 'CUSTOMER');

paymentRouter.post(
  '/create-link',
  allowed,
  handler(async (req, res) => {
    const body = parseBody(createPayOsSchema, req.body);
    ok(res, await payos.createPaymentLink(body.tableId, body, currentUsername(req)), 'Khởi tạo mã VietQR thanh toán thành công!');
  }),
);
paymentRouter.post(
  '/webhook',
  handler(async (req, res) => {
    res.json(await payos.handleWebhook(req.body));
  }),
);
paymentRouter.get(
  '/status/:orderCode',
  allowed,
  handler(async (req, res) => ok(res, await payos.checkPaymentStatus(parseId(req, 'orderCode')), 'Truy vấn trạng thái thanh toán thành công!')),
);
// Demo mode only (no PayOS keys): the cashier confirms the VietQR transfer by hand.
paymentRouter.post(
  '/demo-confirm/:orderCode',
  requireRoles('CASHIER', 'MANAGER'),
  handler(async (req, res) => ok(res, await payos.confirmDemoPayment(parseId(req, 'orderCode')), 'Đã xác nhận thanh toán chuyển khoản (chế độ demo)!')),
);
