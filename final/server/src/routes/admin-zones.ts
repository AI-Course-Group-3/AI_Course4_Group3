import { Router } from 'express';
import { handler, ok, parseBody, parseId } from '../lib/http';
import { requireRoles } from '../middleware/auth';
import { createZoneSchema, updateZoneSchema } from '../schemas/zone';
import * as zones from '../services/zone-service';

// /api/admin/zones (AdminZoneController)
export const adminZonesRouter = Router();
const staff = requireRoles('MANAGER', 'WAITER', 'CASHIER', 'KITCHEN');
const manager = requireRoles('MANAGER');

adminZonesRouter.get('/', staff, handler(async (_req, res) => ok(res, await zones.getAllZones(), 'Lấy danh sách khu vực thành công!')));
adminZonesRouter.get('/:id', staff, handler(async (req, res) => ok(res, await zones.getZoneById(parseId(req)), 'Lấy chi tiết khu vực thành công!')));
adminZonesRouter.post(
  '/',
  manager,
  handler(async (req, res) => ok(res, await zones.createZone(parseBody(createZoneSchema, req.body)), 'Thêm khu vực mới thành công!', 201)),
);
adminZonesRouter.put(
  '/:id',
  manager,
  handler(async (req, res) => ok(res, await zones.updateZone(parseId(req), parseBody(updateZoneSchema, req.body)), 'Cập nhật khu vực thành công!')),
);
adminZonesRouter.delete(
  '/:id',
  manager,
  handler(async (req, res) => {
    await zones.deleteZone(parseId(req));
    ok(res, null, 'Đã xóa khu vực thành công!');
  }),
);
