import jwt from 'jsonwebtoken';
import { env } from './env';

// Staff token: subject = username (24 h by default). Dining token: issued when a guest scans a table QR (4 h).
export function generateStaffToken(username: string): string {
  return jwt.sign({}, env.JWT_SECRET, { subject: username, expiresIn: Math.floor(env.JWT_EXPIRATION_MS / 1000) });
}

export function generateDiningToken(tableId: number, tableNumber: string): string {
  return jwt.sign(
    { tableId, tableNumber, role: 'ROLE_CUSTOMER', tokenType: 'DINING_TOKEN' },
    env.JWT_SECRET,
    { subject: `CUSTOMER-${tableNumber}`, expiresIn: 4 * 60 * 60 },
  );
}

export type TokenClaims = jwt.JwtPayload & { tableId?: number; tableNumber?: string; role?: string; tokenType?: string };

export function verifyToken(token: string): TokenClaims | null {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET);
    return typeof decoded === 'string' ? null : (decoded as TokenClaims);
  } catch {
    return null;
  }
}
