import MenuItemsPage from './pages/MenuItemsPage';
import OrderTrackingPage from './pages/OrderTrackingPage';
import TableMenuPage from './pages/TableMenuPage';

// Tiny path-based routing: only three screens so far, so no router library (see docs/notes/us-02.md).
function matchTable(pathname: string) {
  const match = /^\/table\/(\d+)(\/orders)?\/?$/.exec(pathname);
  if (!match) return null;
  return { tableNumber: Number(match[1]), tracking: Boolean(match[2]) };
}

export default function App() {
  const table = matchTable(window.location.pathname);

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
