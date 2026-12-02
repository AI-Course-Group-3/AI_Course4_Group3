import { useEffect, useState } from 'react';
import { listTableOrders } from '../api/tables';
import type { Order, OrderItemStatus } from '../types';

const STATUS_LABEL: Record<OrderItemStatus, string> = {
  PENDING: 'Pending',
  COOKING: 'Cooking',
  READY: 'Ready',
  SERVED: 'Served',
};

const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });

export default function OrderTrackingPage({ tableNumber }: { tableNumber: number }) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    listTableOrders(tableNumber)
      .then(setOrders)
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [tableNumber]);

  return (
    <section>
      <header className="page-header">
        <h1>Table {tableNumber} – Your orders</h1>
        <a href={`/table/${tableNumber}`}>Back to menu</a>
      </header>

      {loading ? (
        <p>Loading…</p>
      ) : error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : orders.length === 0 ? (
        <p>No orders sent yet.</p>
      ) : (
        orders.map((order, index) => (
          <div key={order.id} className="card">
            <h2>
              Batch #{index + 1} <span className="muted">· sent at {formatTime(order.createdAt)}</span>
            </h2>
            <ul className="list">
              {order.items.map((item) => (
                <li key={item.id} className="cart-line">
                  <span>
                    {item.menuItem.name} × {item.quantity}
                  </span>
                  <span className="status">{STATUS_LABEL[item.status]}</span>
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}
