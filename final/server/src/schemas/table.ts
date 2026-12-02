import { z } from 'zod';
import { TABLE_STATUS } from '../lib/enums';
import { enumOf, optBool, optInt, optStr, reqId, reqInt, reqStr } from './common';

// Ported from CreateTableRequest / UpdateTableRequest / UpdateTableStatusRequest /
// TransferTableRequest / MergeTableRequest / WaiterAddOrderRequest (same Vietnamese messages).

export const createTableSchema = z.object({
  tableNumber: reqStr('Mã bàn không được để trống'),
  name: optStr,
  zone: reqStr('Khu vực không được để trống'),
  capacity: reqInt('Sức chứa không được để trống').pipe(z.number().min(1, 'Sức chứa tối thiểu từ 1 người trở lên')),
});
export type CreateTableInput = z.infer<typeof createTableSchema>;

export const updateTableSchema = z.object({
  tableNumber: reqStr('Mã bàn không được để trống'),
  name: optStr,
  zone: reqStr('Khu vực không được để trống'),
  capacity: reqInt('Sức chứa không được để trống').pipe(
    z.number().min(1, 'Sức chứa tối thiểu từ 1 người trở lên').max(50, 'Sức chứa tối đa không quá 50 người'),
  ),
});
export type UpdateTableInput = z.infer<typeof updateTableSchema>;

export const updateTableStatusSchema = z.object({
  status: enumOf(TABLE_STATUS, 'Trạng thái bàn không được để trống'),
  blockedReason: optStr,
  reservationInfo: optStr,
  reservedTime: optStr,
  guestsCount: optInt,
  forceOverride: optBool,
});
export type UpdateTableStatusInput = z.infer<typeof updateTableStatusSchema>;

export const transferTableSchema = z.object({
  sourceTableId: reqId('Bàn nguồn không được để trống'),
  targetTableId: reqId('Bàn đích chuyển đến không được để trống'),
  reason: optStr,
  markSourceDirty: optBool.transform((v) => v ?? true),
});
export type TransferTableInput = z.infer<typeof transferTableSchema>;

export const mergeTableSchema = z.object({
  sourceTableId: reqId('Bàn nguồn (bàn cần gộp) không được để trống'),
  targetTableId: reqId('Bàn đích (bàn chính giữ lại) không được để trống'),
  reason: optStr,
  markSourceDirty: optBool.transform((v) => v ?? true),
});
export type MergeTableInput = z.infer<typeof mergeTableSchema>;

export const orderItemSchema = z.object({
  menuItemId: reqId('ID món ăn là bắt buộc!'),
  quantity: reqInt('Số lượng không được để trống!').pipe(z.number().min(1, 'Số lượng gọi món phải từ 1 trở lên!')),
  note: optStr,
});

export const waiterAddOrderSchema = z.object({
  items: z.array(orderItemSchema, { required_error: 'Danh sách món gọi thêm không được để trống!' }).min(1, 'Danh sách món gọi thêm không được để trống!'),
  note: optStr,
});
export type WaiterAddOrderInput = z.infer<typeof waiterAddOrderSchema>;

// OpenTableRequest / CloseEmptySessionRequest (waiter floor plan).
export const openTableSchema = z.object({
  guestCount: optInt.pipe(z.number().min(1, 'Số lượng khách tối thiểu là 1 người').optional()),
  note: optStr,
});
export type OpenTableInput = z.infer<typeof openTableSchema>;

export const closeEmptySessionSchema = z.object({ reason: optStr, targetStatus: optStr });
export type CloseEmptySessionInput = z.infer<typeof closeEmptySessionSchema>;
