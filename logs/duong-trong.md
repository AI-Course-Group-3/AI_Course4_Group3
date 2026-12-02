# AI Engineering Log – Dương Trong (DE200109)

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
