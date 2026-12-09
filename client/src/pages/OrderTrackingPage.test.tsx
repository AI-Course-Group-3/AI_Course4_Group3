// Lab 08 bug hunt B2 (issue #14): the guest tracking page loaded once and never refreshed.
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import OrderTrackingPage from './OrderTrackingPage';

const fetchMock = vi.fn();

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function batch(status: string) {
  return [
    {
      id: 7,
      tableId: 3,
      status: 'OPEN',
      createdAt: '2026-12-09T03:00:00.000Z',
      items: [{ id: 70, menuItemId: 2, quantity: 1, unitPrice: 50000, status, menuItem: { id: 2, name: 'Phở gà' } }],
    },
  ];
}

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  document.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  setHidden(false);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('OrderTrackingPage', () => {
  it('US-04 AC2 (bug B2): shows "Served" within 5 s without a manual reload', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(batch('PENDING'))).mockResolvedValue(jsonResponse(batch('SERVED')));

    render(<OrderTrackingPage tableNumber={3} />);
    expect(await screen.findByText('Pending')).toBeInTheDocument();
    // AI review F7: prove the second request comes from the 5 s timer, not from something else.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Served')).not.toBeInTheDocument();

    await act(() => vi.advanceTimersByTimeAsync(5000));

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Served')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/tables/3/orders', expect.anything());
  });

  it('AI review F4: a failed refresh keeps the orders on screen and shows a small notice', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(batch('COOKING')))
      .mockResolvedValueOnce(jsonResponse({ error: 'Internal server error' }, 500))
      .mockResolvedValue(jsonResponse(batch('READY')));
    render(<OrderTrackingPage tableNumber={3} />);
    await screen.findByText('Cooking');

    await act(() => vi.advanceTimersByTimeAsync(5000));

    expect(screen.getByText('Cooking')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/could not refresh/i);

    await act(() => vi.advanceTimersByTimeAsync(5000));

    expect(screen.getByText('Ready')).toBeInTheDocument();
    expect(screen.queryByText(/could not refresh/i)).not.toBeInTheDocument();
  });

  it('round-2 review N1: a request that never answers is aborted, the notice shows and polling goes on', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(batch('PENDING')))
      // Like a stuck mobile connection: never settles, only rejects when aborted (as real fetch does).
      .mockImplementationOnce(
        (_url: string, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) =>
            init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))),
          ),
      )
      .mockImplementation(async () => jsonResponse(batch('SERVED')));
    render(<OrderTrackingPage tableNumber={3} />);
    await screen.findByText('Pending');

    await act(() => vi.advanceTimersByTimeAsync(5000)); // hung request starts
    await act(() => vi.advanceTimersByTimeAsync(5000)); // aborted after one interval
    expect(screen.getByRole('status')).toHaveTextContent(/could not refresh/i);
    expect(screen.getByText('Pending')).toBeInTheDocument();

    await act(() => vi.advanceTimersByTimeAsync(5000)); // next tick polls again
    expect(screen.getByText('Served')).toBeInTheDocument();
  });

  it('AI review F5: does not start a new request while the previous one is still running', async () => {
    let finishSlow: (value: Response) => void = () => {};
    fetchMock
      .mockResolvedValueOnce(jsonResponse(batch('PENDING')))
      .mockImplementationOnce(() => new Promise<Response>((resolve) => (finishSlow = resolve)))
      // A fresh Response per call: a Response body can only be read once.
      .mockImplementation(async () => jsonResponse(batch('SERVED')));
    render(<OrderTrackingPage tableNumber={3} />);
    await screen.findByText('Pending');

    await act(() => vi.advanceTimersByTimeAsync(5000)); // slow request starts
    await act(() => vi.advanceTimersByTimeAsync(10000)); // two ticks while it is running
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await act(async () => finishSlow(jsonResponse(batch('READY'))));
    expect(await screen.findByText('Ready')).toBeInTheDocument();
  });

  it('bug B2: does not poll while the tab is hidden, and refreshes when it is shown again', async () => {
    fetchMock.mockResolvedValue(jsonResponse(batch('PENDING')));
    render(<OrderTrackingPage tableNumber={3} />);
    await screen.findByText('Pending');
    const callsAfterLoad = fetchMock.mock.calls.length;

    setHidden(true);
    await act(() => vi.advanceTimersByTimeAsync(15000));
    expect(fetchMock.mock.calls.length).toBe(callsAfterLoad);

    fetchMock.mockResolvedValue(jsonResponse(batch('READY')));
    await act(async () => setHidden(false));
    expect(await screen.findByText('Ready')).toBeInTheDocument();
  });
});
