// Allowed values for the string "enum" columns (SQLite has no enums). Ported from entity/enums.
export const TABLE_STATUS = ['AVAILABLE', 'OCCUPIED', 'DIRTY', 'RESERVED', 'BLOCKED'] as const;
export type TableStatus = (typeof TABLE_STATUS)[number];

export const SESSION_STATUS = ['ACTIVE', 'COMPLETED', 'CANCALLED'] as const;
export type SessionStatus = (typeof SESSION_STATUS)[number];

export const ORDER_STATUS = ['SUBMITTED', 'CONFIRMED', 'COOKING', 'READY', 'SERVED', 'CANCELLED'] as const;
export type OrderStatus = (typeof ORDER_STATUS)[number];

export const ORDER_ITEM_STATUS = ['PENDING', 'COOKING', 'READY', 'SERVED', 'CANCELLED'] as const;
export type OrderItemStatus = (typeof ORDER_ITEM_STATUS)[number];

export const BILL_STATUS = ['UNPAID', 'PAID', 'CANCELLED'] as const;
export const PAYMENT_METHOD = ['CASH', 'BANK_TRANSFER', 'CARD'] as const;
export type PaymentMethod = (typeof PAYMENT_METHOD)[number];

export const RESERVATION_STATUS = ['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED'] as const;
export type ReservationStatus = (typeof RESERVATION_STATUS)[number];

export const USER_ROLE = ['MANAGER', 'WAITER', 'KITCHEN', 'CASHIER'] as const;
export type UserRole = (typeof USER_ROLE)[number];

export const SHIFT_TYPE = ['MORNING', 'EVENING'] as const;
export type ShiftType = (typeof SHIFT_TYPE)[number];

export const SHIFTS: Record<ShiftType, { label: string; start: string; end: string; startMin: number; endMin: number }> = {
  MORNING: { label: 'Ca Sáng', start: '06:00', end: '14:00', startMin: 6 * 60, endMin: 14 * 60 },
  EVENING: { label: 'Ca Tối', start: '14:00', end: '22:00', startMin: 14 * 60, endMin: 22 * 60 },
};

/** Login is allowed from 15 minutes before the shift starts until it ends (ShiftType.isWithinShift). */
export const isWithinShift = (shift: ShiftType, minutesOfDay: number) =>
  minutesOfDay >= SHIFTS[shift].startMin - 15 && minutesOfDay <= SHIFTS[shift].endMin;

export const isOneOf = <T extends readonly string[]>(values: T, v: unknown): v is T[number] =>
  typeof v === 'string' && (values as readonly string[]).includes(v);
