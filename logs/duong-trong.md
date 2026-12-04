# AI Engineering Log – Dương Trong (DE200231)

## 2026-12-02 – US-02 Order in batches + US-03 Kitchen queue (Lab 03)

**Plan from the agent:**
- US-02: 7 steps (data model + migration, `GET /api/tables/:number`, order batch endpoints, client routing, table menu + cart, tracking page, verify + docs).
- US-03: 4 steps (list endpoint, status-change endpoint, kitchen screen, verify + docs), no migration because US-02 already adds `OrderItem.status`.

**What we changed in the plan:**
- Removed 5 s auto-refresh of the guest tracking page: it belongs to US-04 AC2.
- Removed refactoring the shared `request()` helper and `asyncHandler` into new files; only exported `request` (one word changed in `api/menu-items.ts`).
- Did not add `react-router-dom`: three or four pages are handled by a small `pathname` switch in `App.tsx`.
- Named the kitchen API `/api/order-items` instead of `/api/kitchen/...` (CLAUDE.md naming rule, reusable by US-04 with `?status=READY`).
- Wrote down the conflict between US-02 AC1 (show only available items) and AC4 (sold-out item has a disabled Add button) as an open question for the Product owner.

**What the agent got wrong:**
- Editing `schema.prisma` and `seed.ts` changed their line endings from CRLF to LF, so `git diff --stat` showed the whole file as rewritten (85 lines for a 40-line change). Rejected the diff, normalised line endings in a separate commit, then redid the change: the diff dropped to the real lines.
- Running the seed before `npx prisma generate` failed with "@prisma/client did not initialize yet"; the agent had assumed the client was already generated.
- After deleting `dev.db` the running server still answered from the old file (table 5 showed OCCUPIED on a fresh DB) until it was restarted.

**Prompt that worked well:** "Implement only step N of the plan in docs/notes/us-XX.md. Stop after it and tell me how to verify it."

**What I learned:** `git diff --stat` after every step is the fastest way to catch an agent change that is much bigger than expected (here: line endings).

**Rule added to CLAUDE.md:** "Keep each file's existing line endings … A diff that rewrites every line of a file is a mistake."

## 2026-12-04 – Lab 06 Rapid UI + MVP (DRAFT written by the agent, Dương Trong to review and edit)

**Plan from the agent:** key screen = guest table menu `/table/:n`; two design options as HTML prototypes; Tailwind v4 + design tokens in `client/src/styles/tokens.css`; split the page into `CategoryNav`, `MenuItemCard`, `CartPanel` on the real API without touching the server; keep the Lab 04/05 E2E green; accessibility audit at 375 px and fix the top 5.

**What we changed in the plan:**
- The agent asked before adding Tailwind (CLAUDE.md: no new dependencies without asking); I approved Tailwind v4.
- No app generator account was used, so the two options were made by the agent and labelled as such; I picked Option A (list + sticky cart) over Option B (photo grid). The agent's reasons: the PRD has no dish photos and guests use phones. _(Add your own reason here.)_
- Components went to `client/src/components/`, not `components/generated/`, because they were not generator output.

**What the agent got wrong:**
- Adding Tailwind broke the layout of every page: Tailwind's own `container` utility overrode our `.container` class and caused horizontal scroll at 375 px. The agent's own audit (scrollWidth vs clientWidth) caught it; the class was renamed to `.page`.
- The first horizontal-scroll check used `window.innerWidth` and reported a false alarm on every page; it had to be changed to `clientWidth` before the result could be trusted.

**Prompt that worked well:** "Audit client/src for accessibility issues (labels, roles, contrast, keyboard). List them, then fix the top 5." – combined with measuring (axe-core, Lighthouse, a Tab walk) instead of only reading code.

**What I learned:** a CSS framework is not neutral when added to an existing app: check every page, not only the new one. Keeping the visible texts and the `li.card` class meant the E2E tests passed without changing any locator.

**Rule added to CLAUDE.md:** "Use only the tokens in styles/tokens.css for colours and spacing." and the 375 px / keyboard / label / contrast rule for new UI.
