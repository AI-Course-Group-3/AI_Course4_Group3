import { useCallback, useEffect, useRef, useState } from 'react';
import { listTableOrders } from '../api/tables';
import type { Order, OrderItemStatus } from '../types';

const STATUS_LABEL: Record<OrderItemStatus, string> = {
  PENDING: 'Pending',
  COOKING: 'Cooking',
  READY: 'Ready',
  SERVED: 'Served',
};

/** PRD US-04 AC2: the guest sees "Served" within 5 s, same pace as the waiter screen. */
const TRACKING_POLL_MS = 5000;

const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });

export default function OrderTrackingPage({ tableNumber }: { tableNumber: number }) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshFailed, setRefreshFailed] = useState(false);
  const loaded = useRef(false);
  const inFlight = useRef(false);

  const reload = useCallback(async () => {
    // AI review F5: one request at a time, so a slow old answer cannot overwrite a newer one.
    if (inFlight.current) return;
    inFlight.current = true;
    // Round-2 review N1: a hung request would block every later poll, so give up after one interval.
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), TRACKING_POLL_MS);
    try {
      setOrders(await listTableOrders(tableNumber, controller.signal));
      loaded.current = true;
      setError('');
      setRefreshFailed(false);
    } catch (e) {
      // AI review F4: once orders are on screen, a failed poll keeps them and shows a small notice.
      if (loaded.current) setRefreshFailed(true);
      else setError((e as Error).message);
    } finally {
      window.clearTimeout(timeout);
      inFlight.current = false;
      setLoading(false);
    }
  }, [tableNumber]);

  // Lab 08 bug B2 (#14): the page used to load once. Poll while the tab is visible and
  // refresh as soon as the guest comes back to it, so a phone in a pocket sends no requests.
  useEffect(() => {
    void reload();
    const timer = window.setInterval(() => {
      if (!document.hidden) void reload();
    }, TRACKING_POLL_MS);
    const onVisible = () => {
      if (!document.hidden) void reload();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [reload]);

  return (
    <section>
      <header className="page-header">
        <h1>Table {tableNumber} – Your orders</h1>
        <a href={`/table/${tableNumber}`}>Back to menu</a>
      </header>
      <p role="status" className="muted">
        {refreshFailed ? 'Could not refresh. Showing the last known status; retrying…' : ''}
      </p>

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
