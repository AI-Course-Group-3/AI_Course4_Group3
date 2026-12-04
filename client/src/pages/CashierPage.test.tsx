// US-05 cashier screen tests, written BEFORE the page exists (test-first).
// Drafted by the agent (Claude Code) for Lab 05 Feature 4; the team reviews them in the PR.
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CashierPage from './CashierPage';

const fetchMock = vi.fn();

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

const openBill = {
  id: 7,
  tableNumber: 4,
  status: 'OPEN',
  total: 120000,
  paymentMethod: null,
  paidAt: null,
  lines: [
    { orderItemId: 1, menuItemId: 1, name: 'Cơm tấm', quantity: 2, unitPrice: 45000, lineTotal: 90000 },
    { orderItemId: 2, menuItemId: 2, name: 'Nước mía', quantity: 1, unitPrice: 30000, lineTotal: 30000 },
  ],
};

/** Answers by URL + method so the order of calls does not matter. */
function routeFetch(routes: Record<string, () => Response>) {
  fetchMock.mockImplementation((url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${url}`;
    const handler = routes[key];
    if (!handler) throw new Error(`Unexpected request ${key}`);
    return Promise.resolve(handler());
  });
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('CashierPage', () => {
  it('US-05 AC1: opening an occupied table shows its bill lines and the total', async () => {
    routeFetch({
      'GET /api/tables?status=OCCUPIED': () => jsonResponse([{ id: 4, number: 4, status: 'OCCUPIED' }]),
      'POST /api/bills': () => jsonResponse(openBill),
    });

    render(<CashierPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Table 4' }));

    expect(await screen.findByText(/Cơm tấm/)).toBeInTheDocument();
    expect(screen.getByTestId('bill-total')).toHaveTextContent('120.000');
    const post = fetchMock.mock.calls.find(([url, init]) => url === '/api/bills' && init?.method === 'POST');
    expect(JSON.parse(post?.[1].body)).toEqual({ tableNumber: 4 });
  });

  it('US-05 AC2: choosing Card and confirming sends the payment and shows the bill as PAID', async () => {
    routeFetch({
      'GET /api/tables?status=OCCUPIED': () => jsonResponse([{ id: 4, number: 4, status: 'OCCUPIED' }]),
      'POST /api/bills': () => jsonResponse(openBill),
      'POST /api/bills/7/payment': () =>
        jsonResponse({ ...openBill, status: 'PAID', paymentMethod: 'CARD', paidAt: '2026-12-04T05:00:00.000Z' }),
    });

    render(<CashierPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Table 4' }));
    fireEvent.click(await screen.findByLabelText('Card'));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm payment' }));

    expect(await screen.findByText(/Paid by CARD/)).toBeInTheDocument();
    const payment = fetchMock.mock.calls.find(([url]) => url === '/api/bills/7/payment');
    expect(JSON.parse(payment?.[1].body)).toEqual({ paymentMethod: 'CARD' });
  });

  it('US-05 AC3: an error from the server (already paid) is shown to the cashier', async () => {
    routeFetch({
      'GET /api/tables?status=OCCUPIED': () => jsonResponse([{ id: 4, number: 4, status: 'OCCUPIED' }]),
      'POST /api/bills': () => jsonResponse(openBill),
      'POST /api/bills/7/payment': () => jsonResponse({ error: 'Bill 7 is already paid' }, 400),
    });

    render(<CashierPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Table 4' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm payment' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Bill 7 is already paid');
  });
});
