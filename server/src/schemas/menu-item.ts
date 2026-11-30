import { z } from 'zod';

export const menuItemSchema = z.object({
  name: z
    .string({ required_error: 'Name is required', invalid_type_error: 'Name must be a string' })
    .trim()
    .min(1, 'Name is required')
    .max(100, 'Name must be at most 100 characters'),
  description: z.string().trim().max(500, 'Description must be at most 500 characters').nullish(),
  price: z
    .number({ required_error: 'Price is required', invalid_type_error: 'Price must be a number' })
    .int('Price must be a whole number of VND')
    .positive('Price must be greater than 0'),
  isAvailable: z.boolean().default(true),
  categoryId: z.number().int().positive().nullish(),
});

export type MenuItemInput = z.infer<typeof menuItemSchema>;

export const idParamSchema = z.coerce
  .number({ invalid_type_error: 'Invalid id' })
  .int('Invalid id')
  .positive('Invalid id');
