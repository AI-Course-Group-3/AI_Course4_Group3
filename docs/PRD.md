# PRD – ROMS (Restaurant Ordering Management System)  (v1)

> Spec for humans and coding agents. Update it whenever scope changes. Legacy implementation (Spring Boot + React JS) is kept in `legacy/` for reference only.

## 1. Goal
Let guests of a dine-in restaurant order from their table by QR code, and let staff (kitchen, waiter, cashier) and the manager run the order flow from one web app, replacing paper menus and verbal orders.

## 2. Users & roles
| Role | Description | What they can do |
|------|-------------|------------------|
| Guest | person at a table, not signed in | open the menu from the table QR, send orders in batches, see item status |
| Kitchen | cooks | see new order items, mark them cooking / ready |
| Waiter | floor staff | mark ready items as served |
| Cashier | front desk | see the bill of a table, record payment, close the table |
| Manager | restaurant owner | create, edit, delete menu items and mark them available / sold out |

Staff sign-in is **not** part of v1 (see Out of scope); roles are separated by screen only.

## 3. User stories & acceptance criteria
Priority: **M**ust / **S**hould / **C**ould / **W**on't.

### US-01 (Must) – Manage menu items
**As a** manager, **I want** to create, edit and delete menu items, **so that** guests always see the correct menu and prices.

Acceptance criteria (Given / When / Then):
- **Given** I am on the Menu page, **when** I submit a name and a price of 45000, **then** the new item appears at the top of the list and `GET /api/menu-items/:id` returns it with price 45000.
- **Given** the name is empty, **when** I submit the form, **then** I see "Name is required", no request is sent, and nothing is saved.
- **Given** the price is 0 or negative and I send `POST /api/menu-items`, **when** the server validates it, **then** it returns HTTP 400 with `{ "error": "..." }` and the DB is unchanged.
- **Given** an item exists, **when** I change its name and press Save, **then** the list shows the new name and it is still there after a page reload.
- **Given** an item exists, **when** I click Delete and confirm, **then** it disappears from the list and `GET /api/menu-items/:id` returns 404.
- **Given** no item has id 999999, **when** I call `GET /api/menu-items/999999`, **then** the response is HTTP 404 with `{ "error": "..." }`.
- **Given** the DB holds 50 items, **when** I open the Menu page on localhost, **then** the list renders in under 1 s.

### US-02 (Must) – Browse the menu and order in batches
**As a** guest, **I want** to scan my table's QR code and send my order in several rounds, **so that** I can order without waiting for a waiter and earlier orders are never overwritten.

- **Given** I open `/table/5`, **when** the page loads, **then** I see only items marked available, grouped by category, and the header shows "Table 5".
- **Given** I have a cart with 2 items, **when** I press Send order, **then** an order batch with those 2 items (status PENDING) is saved and my cart is empty.
- **Given** I already sent batch 1, **when** I send batch 2, **then** both batches are listed on my tracking page and batch 1 is unchanged.
- **Given** an item is marked sold out, **when** I try to add it, **then** the Add button is disabled and the item cannot be sent.

### US-03 (Must) – Kitchen processes items
**As a** cook, **I want** to see new items and move them to cooking and ready, **so that** the right dishes are prepared in the right order.

- **Given** a batch was sent, **when** I open the kitchen screen (or it refreshes, at most every 5 s), **then** its PENDING items are listed oldest first with table number and quantity.
- **Given** an item is PENDING, **when** I press Start, **then** its status becomes COOKING and it shows the new status after a reload.
- **Given** an item is COOKING, **when** I press Ready, **then** its status becomes READY; a PENDING item cannot jump directly to READY (API returns 400).

### US-04 (Must) – Waiter serves items
**As a** waiter, **I want** to see READY items and confirm they were served, **so that** guests see accurate progress.

- **Given** an item is READY, **when** I open the waiter screen, **then** it is listed with its table number.
- **Given** an item is READY, **when** I press Served, **then** its status becomes SERVED and the guest's tracking page shows "Served" after its next refresh (at most 5 s).

### US-05 (Must) – Cashier closes a table
**As a** cashier, **I want** to see a table's bill and close it after payment, **so that** the table becomes free for the next guests.

- **Given** a table has 3 items (2 × 45000 and 1 × 30000), **when** I open its bill, **then** the total shows 120000.
- **Given** the bill is shown, **when** I choose a payment method (cash or card) and confirm, **then** the bill status becomes PAID and the table status becomes FREE.
- **Given** a bill is already PAID, **when** I confirm payment again, **then** the API returns 400 and no second payment is recorded.

### Should / Could (not in M1 scope)
- **S** US-06 Guest reserves a table online for a date and time slot.
- **S** US-07 Staff sign in with a PIN; each role sees only its own screens.
- **C** US-08 Manager sees daily revenue per payment method.
- **C** US-09 Real-time updates via WebSocket instead of polling.

## 4. Data model (first version)
| Entity | Key fields | Relations |
|--------|-----------|-----------|
| Category | id, name | 1–n MenuItem |
| MenuItem | id, name, description, price (VND, Int), isAvailable, categoryId, createdAt | n–1 Category |
| DiningTable | id, number, status (FREE / OCCUPIED) | 1–n Order |
| Order (batch) | id, tableId, status, createdAt | n–1 DiningTable, 1–n OrderItem |
| OrderItem | id, orderId, menuItemId, quantity, unitPrice, status (PENDING / COOKING / READY / SERVED) | n–1 Order, n–1 MenuItem |
| Bill | id, tableId, total, paymentMethod, status (OPEN / PAID), paidAt | n–1 DiningTable |

M1 implements only Category (seed) and MenuItem; other entities are added with their stories.

## 5. Main screens / flow
1. Menu management (manager) – list, create, edit, delete menu items.
2. Table menu (guest) – browse by category, cart, send order.
3. Order tracking (guest) – batches and item status.
4. Kitchen screen – PENDING / COOKING items.
5. Waiter screen – READY items.
6. Cashier screen – bill, pay, close table.

## 6. Non-functional requirements (measurable)
- List pages with 50 items render in < 1 s on localhost.
- Every request body is validated on the server with zod; invalid input returns 400 `{ "error": "..." }`.
- Prices are stored as integer VND; no floating-point money.
- The guest pages work at 375 px width with no horizontal scroll bar.

## 7. Out of scope
- Staff login, JWT, PIN, roles enforced on the server (earliest Session 7)
- Online table reservation
- PayOS / VietQR payment, vouchers, loyalty points
- AI chatbot (Gemini), real-time WebSocket, push notifications
- Shift settlement, revenue reports, QR standee PDF export
- Deployment to VPS / Docker / PostgreSQL (Session 9)

## 8. Constraints
- Stack: React + Vite + TypeScript (`client/`), Node.js + Express + TypeScript (`server/`), Prisma + SQLite, zod, npm workspaces (Lab 02 recommended stack).
- About 7 weeks of part-time work, 3–5 members.
- No paid APIs.

## 9. Open questions
- Who takes each team role (Product/Spec owner, Tech lead, QA/Test lead, Security & DevOps lead, Reviewer)?
- Is polling every 5 s acceptable for kitchen and waiter screens until WebSocket is added?
- Should a table QR open `/table/:number` directly, or carry a token (to prevent guests ordering for other tables)?
