import { Router } from 'express';
import { z } from 'zod';
import { handler, ok, parseBody, parseId, parseQuery } from '../lib/http';
import { currentUsername, requireRoles } from '../middleware/auth';
import { checkoutSchema, closeShiftSchema, invoiceQuerySchema, managerApprovalSchema, shiftSummaryQuerySchema } from '../schemas/cashier';
import { optStr } from '../schemas/common';
import { closeEmptySessionSchema } from '../schemas/table';
import * as cashier from '../services/cashier-service';

// /api/cashier (CashierController)
export const cashierRouter = Router();
cashierRouter.use(requireRoles('CASHIER', 'MANAGER', 'WAITER'));

cashierRouter.get(
  '/tables',
  handler(async (req, res) => ok(res, await cashier.getPosTables(parseQuery(z.object({ zone: optStr }), req.query).zone), 'Lấy danh sách bàn POS thành công')),
);
cashierRouter.get('/tables/:id/bill', handler(async (req, res) => ok(res, await cashier.getBillPreview(parseId(req)), 'Lấy thông tin tạm tính thành công')));
cashierRouter.post('/tables/:id/draft-bill', handler(async (req, res) => ok(res, await cashier.markDraftPrinted(parseId(req)), 'Đã in phiếu tạm tính')));
cashierRouter.post(
  '/tables/:id/checkout',
  handler(async (req, res) =>
    ok(res, await cashier.checkoutBill(parseId(req), parseBody(checkoutSchema, req.body), currentUsername(req)), 'Thanh toán hóa đơn thành công!'),
  ),
);
cashierRouter.get(
  '/invoices',
  handler(async (req, res) => {
    const q = parseQuery(invoiceQuerySchema, req.query);
    ok(res, await cashier.getInvoiceHistory(q.date, q.paymentMethod, q.search), 'Lấy lịch sử hóa đơn thành công');
  }),
);
cashierRouter.get('/invoices/:id', handler(async (req, res) => ok(res, await cashier.getInvoiceDetail(parseId(req)), 'Lấy chi tiết hóa đơn thành công')));
cashierRouter.get(
  '/shift/summary',
  handler(async (req, res) => {
    const q = parseQuery(shiftSummaryQuerySchema, req.query);
    ok(res, await cashier.getShiftSummary(q.shiftType ?? 'MORNING', q.date, q.openingCash ?? 0, currentUsername(req)), 'Lấy doanh thu ca thành công');
  }),
);
cashierRouter.post(
  '/items/:id/void',
  handler(async (req, res) => {
    await cashier.voidOrderItem(parseId(req), parseBody(managerApprovalSchema, req.body));
    ok(res, null, 'Quản lý đã phê duyệt hủy món thành công');
  }),
);
cashierRouter.post(
  '/shift/close',
  handler(async (req, res) => {
    const result = await cashier.closeShift(parseBody(closeShiftSchema, req.body), currentUsername(req));
    ok(res, result, result.message);
  }),
);
cashierRouter.post(
  '/tables/:id/close-empty',
  handler(async (req, res) => {
    const body = req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0 ? parseBody(closeEmptySessionSchema, req.body) : undefined;
    ok(res, await cashier.closeEmptySession(parseId(req), body, currentUsername(req)), 'Đã đóng phiên bàn trống và giải phóng bàn thành công!');
  }),
);
