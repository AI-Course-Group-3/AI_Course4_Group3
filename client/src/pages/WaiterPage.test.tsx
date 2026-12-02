// US-04 waiter screen test, written BEFORE the page exists (Lab 04 Part B, test-first).
// Drafted by the agent (Claude Code) at the team's request and reviewed by the team.
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import WaiterPage from './WaiterPage';

const fetchMock = vi.fn();

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

const readyItem = {
  id: 41,
  menuItemId: 3,
  quantity: 2,
  unitPrice: 60000,
  status: 'READY',
  menuItem: { id: 3, name: 'Bún bò Huế' },
  orderId: 12,
  orderCreatedAt: '2026-12-02T03:00:00.000Z',
  tableNumber: 8,
};

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('WaiterPage', () => {
  it('US-04 AC1: asks only for READY items and shows each with its table number', async () => {
    fetchMock.mockResolvedValue(jsonResponse([readyItem]));

    render(<WaiterPage />);

    const card = (await screen.findByText(/Bún bò Huế/)).closest('li')!;
    expect(within(card).getByText(/Table 8/)).toBeInTheDocument();
    expect(within(card).getByText(/× 2/)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/order-items?status=READY', expect.anything());
  });

  it('US-04 AC2: pressing Served sends SERVED for that item and removes it from the list', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse([readyItem]))
      .mockResolvedValueOnce(jsonResponse({ ...readyItem, status: 'SERVED' }))
      .mockResolvedValue(jsonResponse([]));

    render(<WaiterPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Served' }));

    expect(await screen.findByText('Nothing to serve.')).toBeInTheDocument();
    const patch = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH');
    expect(patch?.[0]).toBe('/api/order-items/41/status');
    expect(JSON.parse(patch?.[1].body)).toEqual({ status: 'SERVED' });
  });
});
