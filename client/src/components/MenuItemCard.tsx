import { formatPrice } from '../lib/format';
import type { MenuItem } from '../types';

interface Props {
  item: MenuItem;
  quantityInCart: number;
  canAdd: boolean;
  onAdd: () => void;
}

/** One dish on the guest menu. Keeps the `card` class: E2E specs locate menu cards with `li.card`. */
export default function MenuItemCard({ item, quantityInCart, canAdd, onAdd }: Props) {
  return (
    <li className="card m-0 flex items-center justify-between gap-md rounded-md border border-neutral-200 bg-white p-lg">
      <div className="min-w-0">
        <h3 className="m-0 text-body font-semibold text-neutral-900">{item.name}</h3>
        {item.description && <p className="m-0 mt-xs text-small text-neutral-500">{item.description}</p>}
        <p className="m-0 mt-xs text-body font-semibold text-primary">{formatPrice(item.price)}</p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-xs">
        {quantityInCart > 0 && (
          <span className="rounded-full bg-accent-soft px-sm text-small font-semibold text-accent">
            {quantityInCart} in cart
          </span>
        )}
        <button
          type="button"
          aria-label={`Add ${item.name}`}
          disabled={!canAdd}
          onClick={onAdd}
          className="min-h-touch min-w-touch cursor-pointer rounded-md border-0 bg-primary px-lg text-body font-semibold text-white hover:bg-primary-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          Add
        </button>
      </div>
    </li>
  );
}
