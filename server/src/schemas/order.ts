import { z } from 'zod';

export const TABLE_STATUSES = ['FREE', 'OCCUPIED'] as const;
export const ORDER_STATUSES = ['OPEN', 'CLOSED'] as const;
export const ORDER_ITEM_STATUSES = ['PENDING', 'COOKING', 'READY', 'SERVED'] as const;

export type TableStatus = (typeof TABLE_STATUSES)[number];
export type OrderItemStatus = (typeof ORDER_ITEM_STATUSES)[number];

export const tableNumberParamSchema = z.coerce
  .number({ error: 'Invalid table number' })
  .int('Invalid table number')
  .positive('Invalid table number');

/** Lines per batch; more than the menu ever needs (the cart merges the same dish into one line). */
export const MAX_ORDER_LINES = 50;

export const placeOrderSchema = z.object({
  items: z
    .array(
      z.object({
        menuItemId: z
          .number({
            error: (issue) => (issue.input === undefined ? 'menuItemId is required' : 'menuItemId must be a number'),
          })
          .int('menuItemId must be a whole number')
          .positive('menuItemId must be a positive number'),
        quantity: z
          .number({ error: (issue) => (issue.input === undefined ? 'Quantity is required' : 'Quantity must be a number') })
          .int('Quantity must be a whole number')
          .min(1, 'Quantity must be at least 1')
          .max(50, 'Quantity must be at most 50'),
      }),
      { error: (issue) => (issue.input === undefined ? 'Items are required' : 'Items must be a list') },
    )
    .min(1, 'Order must contain at least one item')
    // Lab 07 F2: zod >= 4.6.6 checks max before parsing elements, so a huge array is rejected
    // with one issue instead of one issue per bad line (GHSA-mrhx-c7xc-m3w5).
    .max(MAX_ORDER_LINES, `Order can contain at most ${MAX_ORDER_LINES} lines`),
});

export type PlaceOrderInput = z.infer<typeof placeOrderSchema>;

export const orderItemStatusSchema = z.enum(ORDER_ITEM_STATUSES, {
  error: () => `Status must be one of ${ORDER_ITEM_STATUSES.join(', ')}`,
});

/** `?status=PENDING,COOKING` → ['PENDING', 'COOKING']; missing or empty → undefined (no filter). */
export const orderItemStatusFilterSchema = z
  .string()
  .optional()
  .transform((raw) => raw?.split(',').map((s) => s.trim()).filter(Boolean))
  .pipe(z.array(orderItemStatusSchema).optional())
  .transform((list) => (list && list.length > 0 ? list : undefined));

export const changeOrderItemStatusSchema = z.object({
  status: orderItemStatusSchema,
});

/** Allowed status moves: kitchen (US-03) PENDING → COOKING → READY, waiter (US-04) READY → SERVED. */
export const ORDER_ITEM_TRANSITIONS: Partial<Record<OrderItemStatus, OrderItemStatus>> = {
  PENDING: 'COOKING',
  COOKING: 'READY',
  READY: 'SERVED',
};

/** `?status=OCCUPIED` → 'OCCUPIED'; missing or empty → undefined (no filter). */
export const tableStatusFilterSchema = z
  .string()
  .optional()
  .transform((raw) => (raw?.trim() ? raw.trim() : undefined))
  .pipe(
    z
      .enum(TABLE_STATUSES, {
        error: () => `Status must be one of ${TABLE_STATUSES.join(', ')}`,
      })
      .optional(),
  );
