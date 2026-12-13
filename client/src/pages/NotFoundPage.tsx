/** Lab 08 bug B3 (#15): unknown paths get this page instead of falling through to the manager's menu editor. */
export default function NotFoundPage() {
  return (
    <section aria-labelledby="not-found-heading">
      <h1 id="not-found-heading" className="m-0 text-h1">
        Page not found
      </h1>
      <p className="text-body text-neutral-700">
        This address does not match any ROMS screen. If you scanned the QR code on your table, please scan it again or
        ask a waiter for help.
      </p>
    </section>
  );
}
