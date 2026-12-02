import { useCallback, useEffect, useRef, useState } from 'react';
import { changeOrderItemStatus, listOrderItems } from '../api/order-items';
import type { KitchenItem, OrderItemStatus } from '../types';

/** PRD US-03 AC1: the kitchen list refreshes at most every 5 s. */
const KITCHEN_POLL_MS = 5000;

const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });

const COLUMNS: { status: OrderItemStatus; title: string; action: string; next: OrderItemStatus }[] = [
  { status: 'PENDING', title: 'Pending', action: 'Start', next: 'COOKING' },
  { status: 'COOKING', title: 'Cooking', action: 'Ready', next: 'READY' },
];

export default function KitchenPage() {
  const [items, setItems] = useState<KitchenItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const busy = useRef(false);

  const reload = useCallback(async () => {
    try {
      setItems(await listOrderItems(['PENDING', 'COOKING']));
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
    }, KITCHEN_POLL_MS);
    return () => window.clearInterval(timer);
  }, [reload]);

  async function move(item: KitchenItem, next: OrderItemStatus) {
    busy.current = true;
    setBusyId(item.id);
    try {
      await changeOrderItemStatus(item.id, next);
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
        <h1>Kitchen</h1>
        <span className="muted">Refreshes every {KITCHEN_POLL_MS / 1000} s</span>
      </header>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {loading ? (
        <p>Loading…</p>
      ) : (
        <div className="columns">
          {COLUMNS.map((column) => {
            const columnItems = items.filter((item) => item.status === column.status);
            return (
              <div key={column.status}>
                <h2>
                  {column.title} ({columnItems.length})
                </h2>
                {columnItems.length === 0 && <p className="muted">Nothing here.</p>}
                <ul className="list">
                  {columnItems.map((item) => (
                    <li key={item.id} className="card kitchen-item">
                      <div>
                        <strong>Table {item.tableNumber}</strong> · {item.menuItem.name} × {item.quantity}
                        <div className="muted">Sent at {formatTime(item.orderCreatedAt)}</div>
                      </div>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => move(item, column.next)}
                      >
                        {column.action}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
