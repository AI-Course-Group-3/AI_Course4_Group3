import { z } from 'zod';

/** Lab 07 F3: upper bound so a price always fits the 32-bit Int column (and leaves room for bill totals). */
export const MAX_PRICE = 100_000_000;

export const menuItemSchema = z.object({
  name: z
    .string({ error: (issue) => (issue.input === undefined ? 'Name is required' : 'Name must be a string') })
    .trim()
    .min(1, 'Name is required')
    .max(100, 'Name must be at most 100 characters'),
  description: z.string().trim().max(500, 'Description must be at most 500 characters').nullish(),
  price: z
    .number({ error: (issue) => (issue.input === undefined ? 'Price is required' : 'Price must be a number') })
    .int('Price must be a whole number of VND')
    .positive('Price must be greater than 0')
    .max(MAX_PRICE, `Price must be at most ${MAX_PRICE} VND`),
  isAvailable: z.boolean().default(true),
  categoryId: z.number().int().positive().nullish(),
});

export type MenuItemInput = z.infer<typeof menuItemSchema>;

export const idParamSchema = z.coerce
  .number({ error: 'Invalid id' })
  .int('Invalid id')
  .positive('Invalid id');
