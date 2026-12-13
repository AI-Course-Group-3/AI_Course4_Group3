import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MenuItemsPage from './MenuItemsPage';

// Only the network (fetch) is replaced; the page and its validation run for real.
const fetchMock = vi.fn();

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(jsonResponse([]));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('MenuItemsPage form', () => {
  it('US-01 AC2: empty name shows "Name is required" and sends no request', async () => {
    render(<MenuItemsPage />);
    await screen.findByText('No menu items yet.');

    fireEvent.change(screen.getByLabelText('Price (VND)'), { target: { value: '45000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Name is required');
    // Only the initial GET of the list, no POST.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/menu-items', expect.anything());
  });

  it('US-01 AC1: a valid form POSTs the name and an integer price, then shows the new item', async () => {
    const created = { id: 1, name: 'Bún riêu', description: null, price: 45000, isAvailable: true, category: null };
    fetchMock
      .mockResolvedValueOnce(jsonResponse([]))
      .mockResolvedValueOnce(jsonResponse(created, 201))
      .mockResolvedValueOnce(jsonResponse([created]));

    render(<MenuItemsPage />);
    await screen.findByText('No menu items yet.');
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '  Bún riêu ' } });
    fireEvent.change(screen.getByLabelText('Price (VND)'), { target: { value: '45000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    expect(await screen.findByText('Bún riêu')).toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe('/api/menu-items');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toMatchObject({ name: 'Bún riêu', price: 45000 });
  });
});
