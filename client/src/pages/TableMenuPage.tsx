import { useCallback, useEffect, useState } from 'react';
import { listMenuItems } from '../api/menu-items';
import { getTable, placeOrder } from '../api/tables';
import type { MenuItem } from '../types';

const formatPrice = (price: number) => `${price.toLocaleString('vi-VN')} ₫`;
const MAX_QUANTITY = 50;
const NO_CATEGORY = 'Khác';

/** Groups available items by category name, keeping the order categories first appear in. */
function groupByCategory(items: MenuItem[]) {
  const groups = new Map<string, MenuItem[]>();
  for (const item of items) {
    const key = item.category?.name ?? NO_CATEGORY;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups.entries()];
}

export default function TableMenuPage({ tableNumber }: { tableNumber: number }) {
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [cart, setCart] = useState<Map<number, number>>(new Map());
  const [loading, setLoading] = useState(true);
  const [tableError, setTableError] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  const reloadMenu = useCallback(async () => {
    try {
      setMenu(await listMenuItems());
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    getTable(tableNumber)
      .then(() => reloadMenu())
      .catch((e: Error) => setTableError(e.message))
      .finally(() => setLoading(false));
  }, [tableNumber, reloadMenu]);

  // A dish can be marked sold out while the guest is browsing: refresh when the tab is shown again.
  useEffect(() => {
    const onFocus = () => void reloadMenu();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [reloadMenu]);

  const byId = new Map(menu.map((item) => [item.id, item]));
  const available = menu.filter((item) => item.isAvailable);
  const cartLines = [...cart.entries()].map(([id, quantity]) => ({ id, quantity, item: byId.get(id) }));
  const hasSoldOutLine = cartLines.some((line) => !line.item?.isAvailable);
  const total = cartLines.reduce((sum, line) => sum + (line.item?.price ?? 0) * line.quantity, 0);

  function changeQuantity(id: number, delta: number) {
    setMessage('');
    setCart((prev) => {
      const next = new Map(prev);
      const quantity = Math.min((next.get(id) ?? 0) + delta, MAX_QUANTITY);
      if (quantity <= 0) next.delete(id);
      else next.set(id, quantity);
      return next;
    });
  }

  async function handleSend() {
    if (cart.size === 0 || hasSoldOutLine) return;
    setSending(true);
    setError('');
    try {
      const order = await placeOrder(
        tableNumber,
        cartLines.map(({ id, quantity }) => ({ menuItemId: id, quantity })),
      );
      setCart(new Map());
      setMessage(`Order sent (${order.items.length} item${order.items.length > 1 ? 's' : ''}).`);
    } catch (e) {
      setError((e as Error).message);
      await reloadMenu();
    } finally {
      setSending(false);
    }
  }

  if (loading) return <p>Loading…</p>;
  if (tableError) {
    return (
      <p role="alert" className="error">
        {tableError}
      </p>
    );
  }

  return (
    <section>
      <header className="page-header">
        <h1>Table {tableNumber}</h1>
        <a href={`/table/${tableNumber}/orders`}>Your orders</a>
      </header>

      {available.length === 0 && <p>No dishes are available right now.</p>}
      {groupByCategory(available).map(([category, items]) => (
        <div key={category}>
          <h2>{category}</h2>
          <ul className="list">
            {items.map((item) => (
              <li key={item.id} className="card">
                <div>
                  <strong>{item.name}</strong> – {formatPrice(item.price)}
                  {item.description && <div className="muted">{item.description}</div>}
                </div>
                <button
                  type="button"
                  disabled={!item.isAvailable || (cart.get(item.id) ?? 0) >= MAX_QUANTITY}
                  onClick={() => changeQuantity(item.id, 1)}
                >
                  Add
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}

      <div className="card cart">
        <h2>Cart</h2>
        {cartLines.length === 0 ? (
          <p className="muted">Your cart is empty.</p>
        ) : (
          <ul className="list">
            {cartLines.map(({ id, quantity, item }) => (
              <li key={id} className="cart-line">
                <span>
                  {item?.name ?? `Item #${id}`} × {quantity}
                  {!item?.isAvailable && <span className="badge">Sold out</span>}
                </span>
                <span className="actions">
                  <button type="button" aria-label="Remove one" onClick={() => changeQuantity(id, -1)}>
                    −
                  </button>
                  <button
                    type="button"
                    aria-label="Add one"
                    disabled={!item?.isAvailable || quantity >= MAX_QUANTITY}
                    onClick={() => changeQuantity(id, 1)}
                  >
                    +
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
        {cartLines.length > 0 && <p>Total: {formatPrice(total)}</p>}
        {hasSoldOutLine && <p className="error">Remove sold-out dishes before sending.</p>}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {message && <p className="success">{message}</p>}
        <button
          type="button"
          disabled={cart.size === 0 || hasSoldOutLine || sending}
          onClick={handleSend}
        >
          {sending ? 'Sending…' : 'Send order'}
        </button>
      </div>
    </section>
  );
}
