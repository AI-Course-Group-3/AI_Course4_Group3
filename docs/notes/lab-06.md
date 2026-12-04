# Lab 06 – Rapid UI with AI + MVP checkpoint

Guide: "Lab06_Rapid_UI_and_MVP" (Session 6). Work done by the coding agent on 2026-12-04 at Dương Trong's request ("tiếp lab 6").
Tailwind v4 approved by Dương Trong on 2026-12-04 (CLAUDE.md: ask before adding dependencies).

## Key screen
Guest table menu `/table/:n` (US-02). It is the first screen of the main flow and the one guests use most, on a phone.

## Plan and progress
- [x] A. Two clearly different options for the key screen: `docs/design/lab06/` (agent-made HTML prototypes, screenshots in `docs/images/lab06/`). Recommendation: Option A.
- [x] A. Decision: **Option A** chosen by Dương Trong on 2026-12-04.
- [ ] A. Optional for the exit ticket: try the same prompt in v0 / Bolt / Lovable with your own login (free tier) and compare. *Human-only.*
- [x] B1. Components in `client/src/components/` (not `generated/`, because they were not produced by an app generator): `CategoryNav`, `MenuItemCard`, `CartPanel`; `TableMenuPage` keeps the state and the real API calls (`GET /api/tables/:n`, `GET /api/menu-items`, `POST /api/tables/:n/orders`). No server change, no mock data in the app.
- [x] B2. Tailwind v4 via `@tailwindcss/vite`, without preflight so the staff screens keep their look; the old shared classes sit in `@layer components` so utilities win.
- [x] B3. Design tokens `client/src/styles/tokens.css` (Tailwind `@theme`): primary, accent, neutral greys, feedback colours, `text-h1` / `text-h2` / `text-body` (+ `text-small`), spacing `xs…3xl` + `touch` (44 px). Tailwind's default palette and type scale are switched off, so only tokens can be used. Rule added to CLAUDE.md. The old screens' colours in `index.css` now use the same tokens.
- [x] B4. E2E from Lab 04/05 (`e2e/order-flow.spec.ts`, `e2e/cashier.spec.ts`) still pass **without changing any locator**: the menu cards keep the `card` class and the visible texts ("Add", "Send order", "Order sent (1 item).", "Table 1").
- [x] C. Responsive + accessibility check (below).
- [x] Role rotation recorded in README.md (Dương Trong = Tech lead; the other roles are a proposal the team must confirm).
- [ ] MVP checkpoint: live demo, feedback form, `mvp-feedback` issues. *Human-only.*

## Part C – responsive + accessibility checklist (2026-12-04)
Tools: Playwright (Chromium) at 375 × 740 and 1280 × 800, axe-core 4.10 (WCAG 2 A/AA + best practice), Lighthouse 12.6 accessibility (mobile + desktop), keyboard Tab walk, manual review of `client/src`.

| Check | Result |
|---|---|
| Works at 375 px (iPhone SE) | ✅ no horizontal scroll on all 6 pages (`scrollWidth == clientWidth`) |
| Tab reaches every button/link/input, visible focus | ✅ every focused element shows a 2 px primary outline |
| Every input has a label | ✅ menu form (Name, Description, Price, Available), cashier radios (Cash, Card) |
| Text contrast ≥ 4.5:1 | ✅ every token pair computed (values in `tokens.css`); Lighthouse accessibility **100** on `/`, `/table/5`, `/table/5/orders`, `/kitchen`, `/waiter`, `/cashier`, mobile and desktop |
| Images have alt text | ✅ n/a: the app has no `<img>` (0 images on every page) |
| axe-core violations | ✅ 0 on all 6 pages at both widths |

### Top 5 issues found and fixed
1. **Horizontal scroll on every page (375 px and desktop).** Tailwind ships a `container` utility that overrode our `.container` class (width 100 % + padding → page 32 px too wide). Caught by the audit right after adding Tailwind; fixed by renaming the class to `.page` with `box-sizing: border-box`.
2. **Same accessible name on many buttons.** Every dish had a button just named "Add", and the cart had several "Remove one" / "Add one" buttons, so a screen-reader user could not tell them apart. Now "Add Bún bò Huế", "Remove one Bún bò Huế", "One more Bún bò Huế" (visible text unchanged).
3. **Status changes not announced.** "Order sent…" and "Loading…" were plain paragraphs. Now `role="status"` (polite live region); errors and the sold-out warning use `role="alert"`.
4. **Small touch targets on the phone.** Default buttons were about 21 px high. Guest controls are now at least 44 × 44 px (`--spacing-touch`).
5. **No consistent focus style.** Focus relied on browser defaults, which disappear on styled buttons. A global `:focus-visible` outline in the primary colour now covers links, buttons and inputs on all screens.

Also improved on the guest page: the cart and Send button stay visible at the bottom of the phone screen; dishes are `h3` headings under category `h2` sections, and category chips jump to sections.

### Left for later (not fixed, suggestions)
- Kitchen "Start"/"Ready" and waiter "Served" buttons repeat the same name per row; giving them the dish and table in the accessible name would change locators in `WaiterPage.test.tsx`, so it needs the team's OK first.
- `index.html` says `lang="en"` while dish names are Vietnamese; decide the UI language (EN or VI) for M3.
- The older screens still use px spacing in `index.css`; move them to the spacing tokens when those screens are restyled.
- Order tracking page does not refresh by itself (US-04 AC2 says the guest sees "Served" within 5 s).

## MVP checkpoint – before the demo (5 minutes before your slot)
- [ ] `git pull` on `main` after PR 13 is merged, `npm install`, `npm run db:migrate -- --name init` only if the DB is new, `npm run db:seed`.
- [ ] Stop any `npm run test:e2e`, then `npm run dev`; open http://localhost:5173/table/5 once to warm up Vite.
- [ ] Browser zoom 100 %, DevTools device toolbar on iPhone SE for the guest tab, notifications off.
- [ ] Tabs ready in this order: `/`, `/table/5`, `/kitchen`, `/waiter`, `/table/5/orders`, `/cashier`.
- [ ] If table 5 is OCCUPIED from a rehearsal, pay its bill on `/cashier` first so the demo starts clean.
- [ ] One person demos, one person writes down the feedback (who said it, what screen) for the issues.

## MVP checkpoint – demo script (3 minutes)
Before: `npm run dev`, open two tabs, one at 375 px (DevTools → iPhone SE) for the guest.
1. **User and problem (1 sentence):** "Guests at a busy restaurant wait for a waiter to order; ROMS lets them order from their table by QR and lets the kitchen, waiter and cashier follow each dish."
2. **Main flow, live:**
   1. `/` (manager): add "Bún chả Hà Nội", 50000 → appears at the top.
   2. `/table/5` on the phone view: tap a category chip, Add 2 dishes, change a quantity in the cart, Send order → "Order sent (2 items)."
   3. `/kitchen`: the items appear under Pending with "Table 5" → Start → Ready.
   4. `/waiter`: the item is listed with Table 5 → Served. `/table/5/orders` (reload) shows "Served".
   5. `/cashier`: Table 5 → bill total → Card → Confirm payment → "Paid by CARD. Table 5 is free."
3. **What's next (1 sentence):** "Next we add staff PIN sign-in and security rules (Session 7) and move to PostgreSQL for deployment (Session 9)."

Fallback if something breaks live: the E2E run (`npm run test:e2e`) drives the same flow.

## After class – Product owner
- For every point on the feedback forms, open an issue with the **MVP feedback** template (`.github/ISSUE_TEMPLATE/mvp-feedback.md`, label `mvp-feedback`). Create the label once in GitHub → Issues → Labels if it does not exist.
- Confirm the proposed role rotation in `README.md` with the team.
- Exit ticket: each member writes their own (one thing the app generator did better than the coding agent, one thing worse); this needs the team's own generator run.
