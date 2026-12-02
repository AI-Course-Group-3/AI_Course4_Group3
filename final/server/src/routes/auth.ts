import { Router } from 'express';
import { handler, ok, parseBody } from '../lib/http';
import { AppError } from '../lib/errors';
import { limitAuth, limitOtp } from '../middleware/rate-limit';
import { loginSchema, requestOtpSchema, resetPinSchema, verifyManagerPinSchema } from '../schemas/auth';
import * as auth from '../services/auth-service';

// /api/auth (AuthController)
export const authRouter = Router();

authRouter.post(
  '/login',
  limitAuth,
  handler(async (req, res) => {
    const body = parseBody(loginSchema, req.body);
    ok(res, await auth.login(body.username, body.pinCode), 'Đăng nhập ca làm việc thành công!');
  }),
);

authRouter.post(
  '/verify-manager-pin',
  limitAuth,
  handler(async (req, res) => {
    const body = parseBody(verifyManagerPinSchema, req.body);
    ok(res, await auth.verifyManagerPin(body.managerUsername, body.pinCode), 'Xác thực mã PIN Quản lý thành công!');
  }),
);

authRouter.post(
  '/logout',
  handler(async (req, res) => {
    if (req.auth?.kind !== 'staff') throw new AppError('Yêu cầu xác thực tài khoản trước khi đăng xuất', 401);
    await auth.logout(req.auth.username);
    ok(res, null, 'Đăng xuất ca làm việc thành công!');
  }),
);

authRouter.post(
  '/heartbeat',
  handler(async (req, res) => {
    if (req.auth?.kind !== 'staff') throw new AppError('Không tìm thấy thông tin phiên làm việc', 401);
    ok(res, await auth.heartbeat(req.auth.username), 'Duy trì phiên làm việc thành công!');
  }),
);

authRouter.post(
  '/forgot-pin/request-otp',
  limitOtp,
  handler(async (req, res) => {
    const body = parseBody(requestOtpSchema, req.body);
    ok(res, await auth.requestPinResetOtp(body.username), 'Yêu cầu mã xác thực OTP thành công!');
  }),
);

authRouter.post(
  '/forgot-pin/reset',
  handler(async (req, res) => {
    await auth.resetPinWithOtpOrRecoveryKey(parseBody(resetPinSchema, req.body));
    ok(res, null, 'Đặt lại mã PIN thành công! Bạn có thể sử dụng mã PIN mới để đăng nhập.');
  }),
);
