import { useState } from 'react';
import { formatPrice } from '../lib/format';
import type { MenuItem } from '../types';

export interface CartLine {
  id: number;
  quantity: number;
  item: MenuItem | undefined;
}

interface Props {
  lines: CartLine[];
  total: number;
  maxQuantity: number;
  sending: boolean;
  error: string;
  message: string;
  /** Link to the guest's tracking page, shown next to the "Order sent" message (#16). */
  ordersHref: string;
  onChangeQuantity: (id: number, delta: number) => void;
  onSend: () => void;
}

const stepButton =
  'min-h-touch min-w-touch cursor-pointer rounded-md border border-neutral-200 bg-white text-body font-semibold text-neutral-900 hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

/**
 * The guest's cart. Phone: a bar stuck to the bottom of the screen, lines folded away.
 * Desktop (lg): a sticky side panel with the lines always shown. One element, so one "Send order" button.
 */
export default function CartPanel(props: Props) {
  const { lines, total, maxQuantity, sending, error, message, ordersHref, onChangeQuantity, onSend } = props;
  const [open, setOpen] = useState(false);
  const count = lines.reduce((sum, line) => sum + line.quantity, 0);
  const hasSoldOutLine = lines.some((line) => !line.item?.isAvailable);

  return (
    <aside
      aria-labelledby="cart-heading"
      className="sticky bottom-0 z-10 -mx-lg border-t border-neutral-200 bg-white p-lg lg:top-lg lg:bottom-auto lg:mx-0 lg:self-start lg:rounded-md lg:border"
    >
      <div className="flex items-center justify-between gap-md">
        <h2 id="cart-heading" className="m-0 text-h2">
          Cart{' '}
          <span className="text-small font-normal text-neutral-500">
            {count === 0 ? '· empty' : `· ${count} dish${count > 1 ? 'es' : ''} · ${formatPrice(total)}`}
          </span>
        </h2>
        {lines.length > 0 && (
          <button
            type="button"
            aria-expanded={open}
            aria-controls="cart-lines"
            onClick={() => setOpen((value) => !value)}
            className="min-h-touch cursor-pointer rounded-md border-0 bg-transparent px-sm text-small font-semibold text-accent underline focus-visible:outline-2 focus-visible:outline-primary lg:hidden"
          >
            {open ? 'Hide cart' : 'Show cart'}
          </button>
        )}
      </div>

      <div id="cart-lines" className={open ? 'block' : 'hidden lg:block'}>
        {lines.length === 0 ? (
          <p className="m-0 mt-sm text-small text-neutral-500">Your cart is empty.</p>
        ) : (
          <ul className="m-0 mt-sm max-h-[40vh] list-none overflow-y-auto p-0">
            {lines.map(({ id, quantity, item }) => {
              const name = item?.name ?? `Item #${id}`;
              return (
                <li key={id} className="flex items-center justify-between gap-sm py-xs">
                  <span className="min-w-0 text-body">
                    {name} × {quantity}
                    {!item?.isAvailable && (
                      <span className="ml-sm rounded-md bg-danger-soft px-xs text-small text-danger">Sold out</span>
                    )}
                  </span>
                  <span className="flex shrink-0 gap-xs">
                    <button
                      type="button"
                      aria-label={`Remove one ${name}`}
                      onClick={() => onChangeQuantity(id, -1)}
                      className={stepButton}
                    >
                      −
                    </button>
                    <button
                      type="button"
                      aria-label={`One more ${name}`}
                      disabled={!item?.isAvailable || quantity >= maxQuantity}
                      onClick={() => onChangeQuantity(id, 1)}
                      className={stepButton}
                    >
                      +
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {lines.length > 0 && (
          <p className="m-0 mt-sm flex justify-between text-body font-semibold">
            <span>Total</span>
            <span>{formatPrice(total)}</span>
          </p>
        )}
      </div>

      {hasSoldOutLine && (
        <p role="alert" className="m-0 mt-sm text-small text-danger">
          Remove sold-out dishes before sending.
        </p>
      )}
      {error && (
        <p role="alert" className="m-0 mt-sm text-small text-danger">
          {error}
        </p>
      )}
      <p role="status" className="m-0 text-small text-success empty:hidden">
        {message}
      </p>
      {message && (
        <a
          href={ordersHref}
          className="mt-xs inline-flex min-h-touch items-center font-semibold text-accent focus-visible:outline-2 focus-visible:outline-primary"
        >
          Track your order
        </a>
      )}

      <button
        type="button"
        disabled={lines.length === 0 || hasSoldOutLine || sending}
        onClick={onSend}
        className="mt-md min-h-touch w-full cursor-pointer rounded-md border-0 bg-primary px-lg text-body font-semibold text-white hover:bg-primary-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:bg-neutral-200 disabled:text-neutral-700"
      >
        {sending ? 'Sending…' : 'Send order'}
      </button>
    </aside>
  );
}
