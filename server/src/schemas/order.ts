import { z } from 'zod';

export const TABLE_STATUSES = ['FREE', 'OCCUPIED'] as const;
export const ORDER_STATUSES = ['OPEN', 'CLOSED'] as const;
export const ORDER_ITEM_STATUSES = ['PENDING', 'COOKING', 'READY', 'SERVED'] as const;

export type TableStatus = (typeof TABLE_STATUSES)[number];
export type OrderItemStatus = (typeof ORDER_ITEM_STATUSES)[number];

export const tableNumberParamSchema = z.coerce
  .number({ invalid_type_error: 'Invalid table number' })
  .int('Invalid table number')
  .positive('Invalid table number');

export const placeOrderSchema = z.object({
  items: z
    .array(
      z.object({
        menuItemId: z
          .number({ required_error: 'menuItemId is required', invalid_type_error: 'menuItemId must be a number' })
          .int('menuItemId must be a whole number')
          .positive('menuItemId must be a positive number'),
        quantity: z
          .number({ required_error: 'Quantity is required', invalid_type_error: 'Quantity must be a number' })
          .int('Quantity must be a whole number')
          .min(1, 'Quantity must be at least 1')
          .max(50, 'Quantity must be at most 50'),
      }),
      { required_error: 'Items are required', invalid_type_error: 'Items must be a list' },
    )
    .min(1, 'Order must contain at least one item'),
});

export type PlaceOrderInput = z.infer<typeof placeOrderSchema>;

export const orderItemStatusSchema = z.enum(ORDER_ITEM_STATUSES, {
  errorMap: () => ({ message: `Status must be one of ${ORDER_ITEM_STATUSES.join(', ')}` }),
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
        errorMap: () => ({ message: `Status must be one of ${TABLE_STATUSES.join(', ')}` }),
      })
      .optional(),
  );
