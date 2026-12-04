import { useCallback, useEffect, useState } from 'react';
import { listMenuItems } from '../api/menu-items';
import { getTable, placeOrder } from '../api/tables';
import CartPanel from '../components/CartPanel';
import CategoryNav from '../components/CategoryNav';
import MenuItemCard from '../components/MenuItemCard';
import type { MenuItem } from '../types';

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

  if (loading) return <p role="status">Loading…</p>;
  if (tableError) {
    return (
      <p role="alert" className="error">
        {tableError}
      </p>
    );
  }

  const groups = groupByCategory(available);
  const categories = groups.map(([name, items], index) => ({ id: `category-${index + 1}`, name, count: items.length }));

  return (
    <div className="flex flex-col gap-lg lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
      <section aria-labelledby="table-heading" className="min-w-0">
        <header className="flex flex-wrap items-baseline justify-between gap-sm">
          <div>
            <p className="m-0 text-small text-neutral-500">ROMS · order from your table</p>
            <h1 id="table-heading" className="m-0 text-h1">
              Table {tableNumber}
            </h1>
          </div>
          <a
            href={`/table/${tableNumber}/orders`}
            className="inline-flex min-h-touch items-center font-semibold text-accent focus-visible:outline-2 focus-visible:outline-primary"
          >
            Your orders
          </a>
        </header>

        <CategoryNav categories={categories} />

        {available.length === 0 && <p className="text-neutral-700">No dishes are available right now.</p>}
        {groups.map(([category, items], index) => (
          <section key={category} aria-labelledby={categories[index].id}>
            <h2 id={categories[index].id} className="m-0 mt-xl mb-sm scroll-mt-3xl text-h2 text-neutral-900">
              {category}
            </h2>
            <ul className="m-0 flex list-none flex-col gap-sm p-0">
              {items.map((item) => (
                <MenuItemCard
                  key={item.id}
                  item={item}
                  quantityInCart={cart.get(item.id) ?? 0}
                  canAdd={item.isAvailable && (cart.get(item.id) ?? 0) < MAX_QUANTITY}
                  onAdd={() => changeQuantity(item.id, 1)}
                />
              ))}
            </ul>
          </section>
        ))}
      </section>

      <CartPanel
        lines={cartLines}
        total={total}
        maxQuantity={MAX_QUANTITY}
        sending={sending}
        error={error}
        message={message}
        onChangeQuantity={changeQuantity}
        onSend={handleSend}
      />
    </div>
  );
}
