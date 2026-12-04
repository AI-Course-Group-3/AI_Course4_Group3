import CashierPage from './pages/CashierPage';
import KitchenPage from './pages/KitchenPage';
import MenuItemsPage from './pages/MenuItemsPage';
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
      <main className="container wide">
        <KitchenPage />
      </main>
    );
  }

  if (/^\/cashier\/?$/.test(pathname)) {
    return (
      <main className="container">
        <CashierPage />
      </main>
    );
  }

  if (/^\/waiter\/?$/.test(pathname)) {
    return (
      <main className="container">
        <WaiterPage />
      </main>
    );
  }

  if (table) {
    return (
      <main className="container">
        {table.tracking ? (
          <OrderTrackingPage tableNumber={table.tableNumber} />
        ) : (
          <TableMenuPage tableNumber={table.tableNumber} />
        )}
      </main>
    );
  }

  return (
    <main className="container">
      <h1>ROMS – Menu</h1>
      <MenuItemsPage />
    </main>
  );
}
