import type { Request, RequestHandler } from 'express';
import type { Staff } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { verifyToken } from '../lib/jwt';
import type { UserRole } from '../lib/enums';
import { AppError } from '../lib/errors';

export type AuthContext =
  | { kind: 'staff'; staff: Staff; role: UserRole; username: string }
  | { kind: 'customer'; tableId: number | null; tableNumber: string | null; role: 'CUSTOMER'; username: string };

declare module 'express-serve-static-core' {
  interface Request {
    auth?: AuthContext;
  }
}

const isLocked = (s: Staff) => !s.isActive || s.failedPinAttempts >= 5;

function readToken(req: Request): string | null {
  const header = req.header('Authorization');
  if (header && header.startsWith('Bearer ')) return header.slice(7);
  const q = req.query.token;
  return typeof q === 'string' && q ? q : null;
}

/** Populate req.auth from a staff JWT or a guest dining JWT (JwtAuthenticationFilter). Never rejects. */
export const authenticate: RequestHandler = async (req, _res, next) => {
  try {
    const token = readToken(req);
    const claims = token ? verifyToken(token) : null;
    if (claims) {
      if (claims.tokenType === 'DINING_TOKEN' || claims.role === 'ROLE_CUSTOMER') {
        const tableId = typeof claims.tableId === 'number' ? claims.tableId : null;
        const tableNumber = typeof claims.tableNumber === 'string' ? claims.tableNumber : null;
        req.auth = { kind: 'customer', tableId, tableNumber, role: 'CUSTOMER', username: `CUSTOMER_${tableNumber ?? tableId}` };
      } else if (claims.sub) {
        const staff = await prisma.staff.findUnique({ where: { username: claims.sub } });
        if (staff && !isLocked(staff)) {
          req.auth = { kind: 'staff', staff, role: staff.role as UserRole, username: staff.username };
        }
      }
    }
    next();
  } catch (err) {
    next(err);
  }
};

type Role = UserRole | 'CUSTOMER';

/** Like @PreAuthorize("hasAnyRole(...)"): 401 without a valid token, 403 with the wrong role. */
export const requireRoles = (...roles: Role[]): RequestHandler & { roles: Role[] } =>
  Object.assign<RequestHandler, { roles: Role[] }>(
    (req, _res, next) => {
      if (!req.auth) return next(new AppError('Yêu cầu xác thực tài khoản. Vui lòng đăng nhập lại!', 401));
      if (roles.length > 0 && !roles.includes(req.auth.role)) {
        return next(new AppError('Bạn không có quyền thực hiện hành động này!', 403));
      }
      next();
    },
    { roles }, // read by lib/api-docs.ts to list who may call each endpoint
  );

export const requireAuth = requireRoles();

/** Username of the signed-in staff member (Authentication.getName()), or null. */
export const currentUsername = (req: Request): string | null => (req.auth ? req.auth.username : null);
