import CashierPage from './pages/CashierPage';
import KitchenPage from './pages/KitchenPage';
import MenuItemsPage from './pages/MenuItemsPage';
import NotFoundPage from './pages/NotFoundPage';
import OrderTrackingPage from './pages/OrderTrackingPage';
import TableMenuPage from './pages/TableMenuPage';
import WaiterPage from './pages/WaiterPage';

// Tiny path-based routing: only six screens so far, so no router library (see docs/notes/us-02.md).
function matchTable(pathname: string) {
  const match = /^\/table\/(\d+)(\/orders)?\/?$/.exec(pathname);
  if (!match) return null;
  return { tableNumber: Number(match[1]), tracking: Boolean(match[2]) };
}

export default function App() {
  const { pathname } = window.location;
  const table = matchTable(pathname);

  if (/^\/kitchen\/?$/.test(pathname)) {
    return (
      <main className="page wide">
        <KitchenPage />
      </main>
    );
  }

  if (/^\/cashier\/?$/.test(pathname)) {
    return (
      <main className="page">
        <CashierPage />
      </main>
    );
  }

  if (/^\/waiter\/?$/.test(pathname)) {
    return (
      <main className="page">
        <WaiterPage />
      </main>
    );
  }

  if (table) {
    return (
      // The guest menu has a side cart on wide screens, so it gets the wide page.
      <main className={table.tracking ? 'page' : 'page wide'}>
        {table.tracking ? (
          <OrderTrackingPage tableNumber={table.tableNumber} />
        ) : (
          <TableMenuPage tableNumber={table.tableNumber} />
        )}
      </main>
    );
  }

  if (pathname === '/') {
    return (
      <main className="page">
        <h1>ROMS – Menu</h1>
        <MenuItemsPage />
      </main>
    );
  }

  // Lab 08 bug B3 (#15): anything else used to fall through to the manager page above.
  return (
    <main className="page">
      <NotFoundPage />
    </main>
  );
}
