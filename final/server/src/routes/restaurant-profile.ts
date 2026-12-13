import { Router } from 'express';
import { handler, ok, parseBody } from '../lib/http';
import { requireRoles } from '../middleware/auth';
import { updateProfileSchema } from '../schemas/restaurant-profile';
import * as profile from '../services/restaurant-profile-service';

// /api/public/restaurant/profile and /api/admin/restaurant/profile (RestaurantProfileController)
export const restaurantProfileRouter = Router();

restaurantProfileRouter.get(
  '/public/restaurant/profile',
  handler(async (_req, res) => ok(res, await profile.getProfile(), 'Lấy thông tin thương hiệu nhà hàng thành công!')),
);
restaurantProfileRouter.put(
  '/admin/restaurant/profile',
  requireRoles('MANAGER'),
  handler(async (req, res) =>
    ok(res, await profile.updateProfile(parseBody(updateProfileSchema, req.body)), 'Cập nhật thông tin thương hiệu nhà hàng thành công!'),
  ),
);
