import { useCallback, useEffect, useState } from 'react';
import { openBill, payBill } from '../api/bills';
import { listOccupiedTables } from '../api/tables';
import type { Bill, DiningTable, PaymentMethod } from '../types';

const formatPrice = (price: number) => `${price.toLocaleString('vi-VN')} ₫`;

const METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'CASH', label: 'Cash' },
  { value: 'CARD', label: 'Card' },
];

export default function CashierPage() {
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [bill, setBill] = useState<Bill | null>(null);
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const reloadTables = useCallback(async () => {
    try {
      setTables(await listOccupiedTables());
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void reloadTables();
  }, [reloadTables]);

  async function show(tableNumber: number) {
    setError('');
    setBusy(true);
    try {
      setBill(await openBill(tableNumber));
      setMethod('CASH');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!bill) return;
    setError('');
    setBusy(true);
    try {
      setBill(await payBill(bill.id, method));
      await reloadTables();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <header className="page-header">
        <h1>Cashier</h1>
        <button type="button" onClick={() => void reloadTables()}>
          Refresh tables
        </button>
      </header>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}

      <h2>Occupied tables</h2>
      {tables.length === 0 ? (
        <p className="muted">No occupied tables.</p>
      ) : (
        <div className="actions table-buttons">
          {tables.map((table) => (
            <button key={table.id} type="button" disabled={busy} onClick={() => void show(table.number)}>
              Table {table.number}
            </button>
          ))}
        </div>
      )}

      {bill && (
        <article className="card bill">
          <h2>
            Bill #{bill.id} – Table {bill.tableNumber}{' '}
            <span className="status">{bill.status}</span>
          </h2>
          <ul className="list">
            {bill.lines.map((line) => (
              <li key={line.orderItemId} className="cart-line">
                <span>
                  {line.name} × {line.quantity} <span className="muted">({formatPrice(line.unitPrice)})</span>
                </span>
                <span>{formatPrice(line.lineTotal)}</span>
              </li>
            ))}
          </ul>
          <p className="cart-line">
            <strong>Total</strong>
            <strong data-testid="bill-total">{formatPrice(bill.total)}</strong>
          </p>

          {bill.status === 'PAID' ? (
            <p className="success">
              Paid by {bill.paymentMethod}. Table {bill.tableNumber} is free.
            </p>
          ) : (
            <fieldset disabled={busy}>
              <legend>Payment method</legend>
              {METHODS.map((m) => (
                <label key={m.value} className="inline">
                  <input
                    type="radio"
                    name="payment-method"
                    value={m.value}
                    checked={method === m.value}
                    onChange={() => setMethod(m.value)}
                  />
                  {m.label}
                </label>
              ))}
              <button type="button" onClick={() => void confirm()}>
                Confirm payment
              </button>
            </fieldset>
          )}
        </article>
      )}
    </section>
  );
}
