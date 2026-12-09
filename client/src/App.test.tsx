// Lab 08 bug hunt B3 (issue #15): unknown paths such as /table/abc fell through to the manager's menu editor.
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } }));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  window.history.pushState({}, '', '/');
  vi.unstubAllGlobals();
});

describe('App routing', () => {
  it.each(['/table/abc', '/table/5/bill', '/kitchn', '/table'])(
    'bug B3: %s shows "Page not found" and never the manager menu editor',
    (path) => {
      window.history.pushState({}, '', path);

      render(<App />);

      expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: /ROMS – Menu/ })).not.toBeInTheDocument();
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it('bug B3: "/" still opens the manager menu page', () => {
    window.history.pushState({}, '', '/');

    render(<App />);

    expect(screen.getByRole('heading', { name: 'ROMS – Menu' })).toBeInTheDocument();
  });
});
