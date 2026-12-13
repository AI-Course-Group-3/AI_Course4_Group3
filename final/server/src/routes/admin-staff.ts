import { Router } from 'express';
import { z } from 'zod';
import { SHIFT_TYPE } from '../lib/enums';
import { handler, ok, parseBody, parseId, parseQuery } from '../lib/http';
import { currentUsername, requireRoles } from '../middleware/auth';
import { isoDate, optIsoDate, reqId } from '../schemas/common';
import { assignShiftSchema, changePinSchema, copyScheduleSchema, createStaffSchema, staffQuerySchema, updateStaffSchema } from '../schemas/staff';
import * as staff from '../services/staff-service';

// /api/admin/staff (AdminStaffController) – manager only.
export const adminStaffRouter = Router();
adminStaffRouter.use(requireRoles('MANAGER'));

adminStaffRouter.get('/summary', handler(async (_req, res) => ok(res, await staff.getStaffSummary(), 'Lấy số liệu KPI nhân sự thành công!')));
adminStaffRouter.get('/', handler(async (req, res) => ok(res, await staff.getAllStaff(parseQuery(staffQuerySchema, req.query)), 'Lấy danh sách nhân viên thành công!')));

// Schedules (registered before "/:id" so the paths do not collide).
adminStaffRouter.get(
  '/schedules',
  handler(async (req, res) => {
    const { date } = parseQuery(z.object({ date: optIsoDate }), req.query);
    ok(res, await staff.getDaySchedule(date), 'Lấy lịch phân ca ngày thành công!');
  }),
);
adminStaffRouter.get(
  '/schedules/range',
  handler(async (req, res) => {
    const q = parseQuery(z.object({ startDate: isoDate('startDate'), endDate: isoDate('endDate') }), req.query);
    ok(res, await staff.getSchedulesBetween(q.startDate, q.endDate), 'Lấy lịch phân ca theo khoảng ngày thành công!');
  }),
);
adminStaffRouter.post(
  '/schedules',
  handler(async (req, res) => ok(res, await staff.assignShift(parseBody(assignShiftSchema, req.body)), 'Phân ca làm việc cho nhân viên thành công!', 201)),
);
adminStaffRouter.post(
  '/schedules/copy',
  handler(async (req, res) => {
    const body = parseBody(copyScheduleSchema, req.body);
    const count = await staff.copySchedule(body.fromDate, body.toDate);
    ok(res, count, `Đã sao chép thành công ${count} phân ca làm việc!`);
  }),
);
adminStaffRouter.delete(
  '/schedules/:id',
  handler(async (req, res) => {
    await staff.removeShift(parseId(req));
    ok(res, null, 'Đã hủy ca trực của nhân viên!');
  }),
);
adminStaffRouter.delete(
  '/schedules',
  handler(async (req, res) => {
    const q = parseQuery(z.object({ staffId: reqId('staffId'), workDate: isoDate('workDate'), shiftType: z.enum(SHIFT_TYPE) }), req.query);
    await staff.removeShiftByDetails(q.staffId, q.workDate, q.shiftType);
    ok(res, null, 'Đã hủy ca trực của nhân viên!');
  }),
);
adminStaffRouter.post(
  '/reset-all-shifts',
  handler(async (req, res) => {
    const count = await staff.resetAllShifts(currentUsername(req));
    ok(res, count, `Đã đặt lại ${count} nhân viên về trạng thái Ngoại tuyến thành công!`);
  }),
);

adminStaffRouter.get('/:id', handler(async (req, res) => ok(res, await staff.getStaffById(parseId(req)), 'Lấy thông tin nhân viên thành công!')));
adminStaffRouter.post(
  '/',
  handler(async (req, res) => ok(res, await staff.createStaff(parseBody(createStaffSchema, req.body)), 'Thêm nhân viên mới thành công!', 201)),
);
adminStaffRouter.put(
  '/:id',
  handler(async (req, res) => ok(res, await staff.updateStaff(parseId(req), parseBody(updateStaffSchema, req.body)), 'Cập nhật hồ sơ nhân viên thành công!')),
);
adminStaffRouter.put(
  '/:id/pin',
  handler(async (req, res) => {
    await staff.changePin(parseId(req), parseBody(changePinSchema, req.body).newPinCode);
    ok(res, null, 'Đổi mã PIN nhân viên thành công!');
  }),
);
adminStaffRouter.patch(
  '/:id/toggle-status',
  handler(async (req, res) => {
    const updated = await staff.toggleActiveStatus(parseId(req));
    ok(res, updated, updated.isActive ? 'Đã kích hoạt lại tài khoản nhân viên!' : 'Đã tạm khóa tài khoản nhân viên!');
  }),
);
adminStaffRouter.patch(
  '/:id/unlock',
  handler(async (req, res) => ok(res, await staff.unlockStaff(parseId(req)), 'Đã mở khóa tài khoản và đặt lại số lần thử mã PIN!')),
);
adminStaffRouter.patch(
  '/:id/toggle-shift',
  handler(async (req, res) => {
    const updated = await staff.toggleShiftStatus(parseId(req));
    ok(res, updated, updated.isOnShift ? 'Đã chuyển nhân viên sang trạng thái Đang trực ca!' : 'Đã chuyển nhân viên sang trạng thái Ngoại tuyến!');
  }),
);
