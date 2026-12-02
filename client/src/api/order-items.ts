import type { KitchenItem, OrderItem, OrderItemStatus } from '../types';
import { request } from './menu-items';

export const listOrderItems = (statuses: OrderItemStatus[]) =>
  request<KitchenItem[]>(`/api/order-items?status=${statuses.join(',')}`);

export const changeOrderItemStatus = (id: number, status: OrderItemStatus) =>
  request<OrderItem>(`/api/order-items/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
