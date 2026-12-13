import { publishToDestination } from './stomp-broker';

// Port of RealtimeServiceImpl: the same topics and event shapes (RomsRealtimeEvent).
export type RealtimeEvent = {
  type: string;
  tableId?: number | null;
  tableNumber?: string | null;
  status?: string | null;
  payload?: unknown;
  note?: string | null;
  timestamp?: number;
};

export function publish(destination: string, event: RealtimeEvent): void {
  try {
    const full = { ...event, timestamp: event.timestamp ?? Date.now() };
    publishToDestination(destination, full);
  } catch (err) {
    console.warn('[WS STOMP] Lỗi khi phát sự kiện tới \'%s\':', destination, err);
  }
}

export function notifyTableUpdate(tableId: number | null, tableNumber: string | null, status: string | null, note: string | null) {
  const event: RealtimeEvent = { type: 'TABLE_UPDATE', tableId, tableNumber, status, note };
  publish('/topic/tables', event);
  if (tableId != null) publish(`/topic/dining/${tableId}`, event);
}

export function notifyKitchenOrder(orderId: number | null, tableNumber: string | null, action: string, data: unknown) {
  const type = action.toUpperCase() === 'ORDER_NEW' ? 'NEW_ORDER_CREATED' : 'ORDER_UPDATE';
  const event: RealtimeEvent = {
    type,
    tableNumber,
    status: action,
    payload: data,
    note: `Đơn order bàn ${tableNumber} (${action})`,
  };
  publish('/topic/kitchen', event);
  publish('/topic/orders', event);
}

export function notifyOrderStatus(orderId: number | null, tableId: number | null, tableNumber: string | null, status: string, itemsData: unknown) {
  const event: RealtimeEvent = {
    type: 'ORDER_UPDATE',
    tableId,
    tableNumber,
    status,
    payload: itemsData,
    note: `Món ăn bàn ${tableNumber} chuyển trạng thái: ${status}`,
  };
  publish('/topic/orders', event);
  publish('/topic/kitchen', event);
  if (tableId != null) publish(`/topic/dining/${tableId}`, event);
}

export function notifyServiceRequest(requestId: number | null, tableId: number | null, tableNumber: string | null, requestType: string, note: string | null) {
  const resolved = (note ?? '').toUpperCase() === 'RESOLVED';
  const eventType = resolved ? 'SERVICE_REQUEST_RESOLVED' : requestType.toUpperCase() === 'BILL' ? 'PAYMENT_REQUEST' : 'CALL_WAITER';
  const event: RealtimeEvent = {
    type: eventType,
    tableId,
    tableNumber,
    status: resolved ? 'RESOLVED' : 'PENDING',
    note: note ?? `Yêu cầu: ${requestType}`,
    payload: requestType,
  };
  publish('/topic/service-requests', event);
  publish('/topic/tables', event);
  if (requestType.toUpperCase() === 'BILL' || eventType === 'PAYMENT_REQUEST') publish('/topic/pos', event);
}

export function notifyPaymentUpdate(billId: number | null, tableId: number | null, tableNumber: string | null, paymentStatus: string, billData: unknown) {
  const event: RealtimeEvent = {
    type: paymentStatus.toUpperCase() === 'BILL_PAID' ? 'BILL_PAID' : 'PAYMENT_REQUEST',
    tableId,
    tableNumber,
    status: paymentStatus,
    payload: billData,
  };
  publish('/topic/pos', event);
  publish('/topic/tables', event);
  if (tableId != null) publish(`/topic/dining/${tableId}`, event);
}

export function notifyMenuItemAvailability(menuItemId: number, menuItemName: string, isAvailable: boolean, remainingStock: number | null) {
  const event: RealtimeEvent = {
    type: 'MENU_AVAILABILITY_CHANGED',
    status: isAvailable ? 'AVAILABLE' : 'OUT_OF_STOCK',
    payload: { id: menuItemId, name: menuItemName, isAvailable, remainingStock: remainingStock ?? 0 },
    note: `Món ${menuItemName}${isAvailable ? ' đã mở bán lại' : " đã hết hàng (86'd)"}`,
  };
  publish('/topic/kitchen', event);
  publish('/topic/orders', event);
  publish('/topic/tables', event);
}
