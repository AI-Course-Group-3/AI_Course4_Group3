import { Router } from 'express';
import { handler, ok, parseId } from '../lib/http';
import { requireRoles } from '../middleware/auth';
import * as notifications from '../services/notification-service';

// /api/admin/notifications (AdminNotificationController)
export const adminNotificationsRouter = Router();
adminNotificationsRouter.use(requireRoles('MANAGER', 'WAITER', 'CASHIER'));

adminNotificationsRouter.get('/', handler(async (_req, res) => ok(res, await notifications.getAdminNotifications(), 'Lấy dữ liệu thông báo thành công')));
adminNotificationsRouter.patch(
  '/assistance/:id/resolve',
  handler(async (req, res) => {
    await notifications.resolveAssistanceRequest(parseId(req));
    ok(res, null, 'Đã xử lý xong yêu cầu hỗ trợ tại bàn');
  }),
);
adminNotificationsRouter.post(
  '/test-assistance',
  handler(async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawId = body.tableId != null ? Number(String(body.tableId)) : NaN;
    const tableId = Number.isInteger(rawId) && rawId > 0 ? rawId : null;
    const note = body.note != null ? String(body.note) : 'Khách tại bàn vừa bấm chuông gọi nhân viên hỗ trợ';
    ok(res, await notifications.createTestAssistanceRequest(tableId, note), 'Đã kích hoạt thông báo bàn gọi hỗ trợ thử nghiệm');
  }),
);
