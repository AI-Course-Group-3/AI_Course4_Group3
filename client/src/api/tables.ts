import type { DiningTable, Order, OrderLineInput } from '../types';
import { request } from './menu-items';

export const listOccupiedTables = () => request<DiningTable[]>('/api/tables?status=OCCUPIED');

export const getTable = (tableNumber: number) =>
  request<DiningTable>(`/api/tables/${tableNumber}`);

export const listTableOrders = (tableNumber: number, signal?: AbortSignal) =>
  request<Order[]>(`/api/tables/${tableNumber}/orders`, { signal });

export const placeOrder = (tableNumber: number, items: OrderLineInput[]) =>
  request<Order>(`/api/tables/${tableNumber}/orders`, {
    method: 'POST',
    body: JSON.stringify({ items }),
  });
