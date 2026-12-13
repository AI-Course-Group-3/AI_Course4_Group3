import { z } from 'zod';

export const BILL_STATUSES = ['OPEN', 'PAID'] as const;
export const PAYMENT_METHODS = ['CASH', 'CARD'] as const;

/** Lab 07 F3: Bill.total is a Prisma `Int`, which Prisma treats as 32-bit signed (PostgreSQL `integer`). */
export const MAX_BILL_TOTAL = 2_147_483_647;

export const openBillSchema = z.object({
  tableNumber: z
    .number({ error: (issue) => (issue.input === undefined ? 'tableNumber is required' : 'Invalid table number') })
    .int('Invalid table number')
    .positive('Invalid table number'),
});

export const payBillSchema = z.object({
  paymentMethod: z.enum(PAYMENT_METHODS, {
    error: () => `Payment method must be one of ${PAYMENT_METHODS.join(', ')}`,
  }),
});

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
