import { z } from 'zod';
import { TABLE_STATUSES } from './order';

export const BILL_STATUSES = ['OPEN', 'PAID'] as const;
export const PAYMENT_METHODS = ['CASH', 'CARD'] as const;

export const openBillSchema = z.object({
  tableNumber: z
    .number({ required_error: 'tableNumber is required', invalid_type_error: 'Invalid table number' })
    .int('Invalid table number')
    .positive('Invalid table number'),
});

export const payBillSchema = z.object({
  paymentMethod: z.enum(PAYMENT_METHODS, {
    errorMap: () => ({ message: `Payment method must be one of ${PAYMENT_METHODS.join(', ')}` }),
  }),
});

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/** `?status=OCCUPIED` → 'OCCUPIED'; missing or empty → undefined (no filter). */
export const tableStatusFilterSchema = z
  .string()
  .optional()
  .transform((raw) => (raw?.trim() ? raw.trim() : undefined))
  .pipe(
    z
      .enum(TABLE_STATUSES, {
        errorMap: () => ({ message: `Status must be one of ${TABLE_STATUSES.join(', ')}` }),
      })
      .optional(),
  );
