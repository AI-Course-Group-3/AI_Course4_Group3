// Issue #16: after "Order sent" the guest had no visible way to the tracking page on a phone.
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import CartPanel from './CartPanel';

const baseProps = {
  lines: [],
  total: 0,
  maxQuantity: 50,
  sending: false,
  error: '',
  ordersHref: '/table/3/orders',
  onChangeQuantity: vi.fn(),
  onSend: vi.fn(),
};

describe('CartPanel', () => {
  it('US-02 (#16): shows a "Track your order" link to the tracking page after the order is sent', () => {
    render(<CartPanel {...baseProps} message="Order sent (2 items)." />);

    expect(screen.getByRole('status')).toHaveTextContent('Order sent (2 items).');
    expect(screen.getByRole('link', { name: 'Track your order' })).toHaveAttribute('href', '/table/3/orders');
  });

  it('does not show the link before anything is sent', () => {
    render(<CartPanel {...baseProps} message="" />);

    expect(screen.queryByRole('link', { name: 'Track your order' })).not.toBeInTheDocument();
  });
});
