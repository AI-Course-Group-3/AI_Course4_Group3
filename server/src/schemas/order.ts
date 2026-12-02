import { z } from 'zod';

export const TABLE_STATUSES = ['FREE', 'OCCUPIED'] as const;
export const ORDER_STATUSES = ['OPEN', 'CLOSED'] as const;
export const ORDER_ITEM_STATUSES = ['PENDING', 'COOKING', 'READY', 'SERVED'] as const;

export type OrderItemStatus = (typeof ORDER_ITEM_STATUSES)[number];

export const tableNumberParamSchema = z.coerce
  .number({ invalid_type_error: 'Invalid table number' })
  .int('Invalid table number')
  .positive('Invalid table number');
