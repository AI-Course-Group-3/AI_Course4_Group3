import type { Bill, PaymentMethod } from '../types';
import { request } from './menu-items';

export const openBill = (tableNumber: number) =>
  request<Bill>('/api/bills', { method: 'POST', body: JSON.stringify({ tableNumber }) });

export const payBill = (id: number, paymentMethod: PaymentMethod) =>
  request<Bill>(`/api/bills/${id}/payment`, { method: 'POST', body: JSON.stringify({ paymentMethod }) });
