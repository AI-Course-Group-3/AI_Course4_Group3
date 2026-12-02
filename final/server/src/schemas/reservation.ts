import { z } from 'zod';
import { RESERVATION_STATUS } from '../lib/enums';
import { optIsoDate, optStr, reqId, reqInt, reqStr } from './common';

// CreateReservationRequest / ReservationItemRequest / AssignTableReservationRequest / CancelReservationRequest / UpdateReservationItemsRequest.

export const reservationItemSchema = z.object({
  menuItemId: reqId('ID món ăn không được để trống'),
  quantity: reqInt('Số lượng món không được để trống').pipe(z.number().min(1, 'Số lượng món tối thiểu là 1 phần')),
  note: optStr,
});

export const createReservationSchema = z.object({
  customerName: reqStr('Vui lòng nhập họ và tên của bạn'),
  customerPhone: reqStr('Vui lòng nhập số điện thoại liên hệ').pipe(
    z.string().regex(/^(0[3|5|7|8|9])[0-9]{8}$/, 'Số điện thoại không hợp lệ (cần 10 chữ số)'),
  ),
  customerEmail: optStr,
  guestCount: reqInt('Vui lòng chỉ định số lượng khách').pipe(
    z
      .number()
      .min(1, 'Số lượng khách tối thiểu là 1 người')
      .max(20, 'Số lượng khách đặt trực tuyến tối đa là 20 người. Quý khách vui lòng liên hệ hotline để đặt tiệc đoàn.'),
  ),
  reservationDate: reqStr('Vui lòng chọn ngày dùng bữa').pipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Vui lòng chọn ngày dùng bữa')),
  reservationTime: reqStr('Vui lòng chọn hoặc nhập khung giờ dùng bữa').pipe(
    z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, 'Vui lòng chọn hoặc nhập khung giờ dùng bữa'),
  ),
  requestedZone: reqStr('Vui lòng chọn khu vực bàn mong muốn'),
  note: optStr,
  preOrderItems: z.array(reservationItemSchema).nullish(),
});
export type CreateReservationInput = z.infer<typeof createReservationSchema>;

export const assignTableSchema = z.object({ tableId: reqId('Vui lòng chọn bàn ăn để xếp cho khách'), adminNote: optStr });
export const cancelReservationSchema = z.object({ cancelReason: reqStr('Vui lòng nhập lý do hủy đặt bàn') });
export const updateReservationItemsSchema = z.object({ items: z.array(reservationItemSchema).nullish() });
export type ReservationItemInput = z.infer<typeof reservationItemSchema>;

export const reservationQuerySchema = z.object({
  status: z.enum(RESERVATION_STATUS).optional(),
  date: optIsoDate,
  keyword: optStr,
});
