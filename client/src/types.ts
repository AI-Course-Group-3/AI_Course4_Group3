export interface MenuItem {
  id: number;
  name: string;
  description: string | null;
  price: number;
  isAvailable: boolean;
  categoryId: number | null;
  category: { id: number; name: string } | null;
}

export interface MenuItemInput {
  name: string;
  description: string | null;
  price: number;
  isAvailable: boolean;
}

export type OrderItemStatus = 'PENDING' | 'COOKING' | 'READY' | 'SERVED';

export interface DiningTable {
  id: number;
  number: number;
  status: 'FREE' | 'OCCUPIED';
}

export interface OrderItem {
  id: number;
  menuItemId: number;
  quantity: number;
  unitPrice: number;
  status: OrderItemStatus;
  menuItem: { id: number; name: string };
}

export interface Order {
  id: number;
  tableId: number;
  status: 'OPEN' | 'CLOSED';
  createdAt: string;
  items: OrderItem[];
}

export interface OrderLineInput {
  menuItemId: number;
  quantity: number;
}

export interface KitchenItem extends OrderItem {
  orderId: number;
  orderCreatedAt: string;
  tableNumber: number;
}

export type PaymentMethod = 'CASH' | 'CARD';

export interface BillLine {
  orderItemId: number;
  menuItemId: number;
  name: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface Bill {
  id: number;
  tableNumber: number;
  status: 'OPEN' | 'PAID';
  total: number;
  paymentMethod: PaymentMethod | null;
  paidAt: string | null;
  lines: BillLine[];
}
