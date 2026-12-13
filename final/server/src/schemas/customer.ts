import { z } from 'zod';
import { optInt, optStr, reqId, reqInt } from './common';

// Ported from CustomerPlaceOrderRequest / CustomerOrderItemRequest / CustomerCallServiceRequest.

export const customerOrderItemSchema = z.object({
  menuItemId: reqId('ID món ăn không được để trống'),
  quantity: reqInt('Số lượng không được để trống').pipe(z.number().min(1, 'Số lượng món tối thiểu là 1')),
  note: optStr,
});

export const customerPlaceOrderSchema = z.object({
  tableId: optInt,
  tableNumber: optStr,
  guestCount: optInt,
  orderNote: optStr,
  items: z
    .array(customerOrderItemSchema, { required_error: 'Danh sách món không được để trống', invalid_type_error: 'Danh sách món không được để trống' })
    .min(1, 'Vui lòng chọn ít nhất 1 món ăn'),
});
export type CustomerPlaceOrderInput = z.infer<typeof customerPlaceOrderSchema>;

export const customerCallServiceSchema = z.object({
  tableId: optInt,
  tableNumber: optStr,
  requestType: optStr,
  note: optStr,
});
export type CustomerCallServiceInput = z.infer<typeof customerCallServiceSchema>;

export const tableLookupQuerySchema = z.object({
  tableId: optInt,
  tableNumber: optStr,
  paymentMethod: optStr,
});
