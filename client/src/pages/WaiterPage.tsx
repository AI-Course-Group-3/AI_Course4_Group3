import { useCallback, useEffect, useRef, useState } from 'react';
import { changeOrderItemStatus, listOrderItems } from '../api/order-items';
import type { KitchenItem } from '../types';

/** PRD US-04 AC2: guests see "Served" within 5 s, so the waiter list refreshes at the same pace. */
const WAITER_POLL_MS = 5000;

const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });

export default function WaiterPage() {
  const [items, setItems] = useState<KitchenItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const busy = useRef(false);

  const reload = useCallback(async () => {
    try {
      setItems(await listOrderItems(['READY']));
      setError('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
    const timer = window.setInterval(() => {
      if (!busy.current) void reload();
    }, WAITER_POLL_MS);
    return () => window.clearInterval(timer);
  }, [reload]);

  async function serve(item: KitchenItem) {
    busy.current = true;
    setBusyId(item.id);
    try {
      await changeOrderItemStatus(item.id, 'SERVED');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      busy.current = false;
      setBusyId(null);
      await reload();
    }
  }

  return (
    <section>
      <header className="page-header">
        <h1>Waiter – Ready to serve</h1>
        <span className="muted">Refreshes every {WAITER_POLL_MS / 1000} s</span>
      </header>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {loading ? (
        <p>Loading…</p>
      ) : items.length === 0 ? (
        <p className="muted">Nothing to serve.</p>
      ) : (
        <ul className="list">
          {items.map((item) => (
            <li key={item.id} className="card kitchen-item">
              <div>
                <strong>Table {item.tableNumber}</strong> · {item.menuItem.name} × {item.quantity}
                <div className="muted">Sent at {formatTime(item.orderCreatedAt)}</div>
              </div>
              <button type="button" disabled={busyId === item.id} onClick={() => serve(item)}>
                Served
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
