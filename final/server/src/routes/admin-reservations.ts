import { Router } from 'express';
import { handler, ok, parseBody, parseId, parseQuery } from '../lib/http';
import { requireRoles } from '../middleware/auth';
import { assignTableSchema, cancelReservationSchema, reservationQuerySchema, updateReservationItemsSchema } from '../schemas/reservation';
import * as reservations from '../services/reservation-service';

// /api/admin/reservations (AdminReservationController) – manager only.
export const adminReservationsRouter = Router();
adminReservationsRouter.use(requireRoles('MANAGER'));

adminReservationsRouter.get(
  '/',
  handler(async (req, res) => {
    const q = parseQuery(reservationQuerySchema, req.query);
    ok(res, await reservations.getReservations(q.status, q.date, q.keyword), 'Lấy danh sách phiếu đặt bàn thành công');
  }),
);
adminReservationsRouter.get('/:id', handler(async (req, res) => ok(res, await reservations.getReservationById(parseId(req)), 'Lấy chi tiết đơn đặt bàn thành công')));
adminReservationsRouter.get(
  '/:id/available-tables',
  handler(async (req, res) => ok(res, await reservations.getAvailableTablesForReservation(parseId(req)), 'Lấy danh sách bàn khả dụng thành công')),
);
adminReservationsRouter.put(
  '/:id/assign-table',
  handler(async (req, res) =>
    ok(
      res,
      await reservations.assignTableToReservation(parseId(req), parseBody(assignTableSchema, req.body).tableId),
      'Xếp bàn và xác nhận giữ chỗ thành công cho khách hàng!',
    ),
  ),
);
adminReservationsRouter.put(
  '/:id/cancel',
  handler(async (req, res) =>
    ok(res, await reservations.cancelReservation(parseId(req), parseBody(cancelReservationSchema, req.body).cancelReason), 'Đã cập nhật hủy đơn đặt bàn thành công'),
  ),
);
adminReservationsRouter.put(
  '/:id/items',
  handler(async (req, res) =>
    ok(res, await reservations.updateReservationItems(parseId(req), parseBody(updateReservationItemsSchema, req.body).items), 'Cập nhật danh sách món đặt trước thành công!'),
  ),
);
adminReservationsRouter.post(
  '/:id/check-in',
  handler(async (req, res) =>
    ok(res, await reservations.checkInReservation(parseId(req)), 'Check-in đón khách đặt bàn thành công! Đã mở phiên ăn và nạp món đặt trước vào hệ thống.'),
  ),
);
