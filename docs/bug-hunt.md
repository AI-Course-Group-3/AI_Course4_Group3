# Bug hunt notes – Lab 08 Part B (Code Review & Debugging)

Session 8. Written by the coding agent (Claude Code) on 2026-12-09 at Dương Trong's request ("làm cái này", then "tự hoàn thiện hết đi").

> **Important:** the instructor's bug-hunt app (`Instructor/demos/bug-hunt/`, 5 seeded bugs) is **not in this repository** and the agent had no access to it. The class exercise (bugs found / 5, time per bug, pairs) is **human-only** and goes in section 2. Sections 1 and 1b record **real bugs in ROMS** that were debugged with the same method on 2026-12-09; the fixes are in [PR #22](https://github.com/AI-Course-Group-3/AI_Course4_Group3/pull/22).

Method for every bug: **1. Reproduce** (failing test first, "do not fix anything yet") → **2. Isolate** (file/function) → **3. Hypothesise** (why, *before* fixing) → **4. Fix** (smallest change at the root cause) → **5. Regression test** (new test green + full suite green).

## 1. Real ROMS bugs (agent-run, PR #22)

Baseline before any change: `npm test` 10 files, **69 tests passed**. After B1–B4: 14 files, **81 passed**; after the review follow-ups: 15 files, **87 passed**; `npm run lint`, `npm run build`, `npm run test:e2e` (2/2) pass. The red output of each reproducing test was saved before the fix (`evidence/b*-red-before-fix.txt` in the submission zip).

### B1 – DELETE of an ordered menu item returns 500 (US-01)
Source: known risk #10 in `docs/security-report.md` (Lab 07).

| Step | What was done |
|------|---------------|
| 1. Reproduce | Steps: create table 4 and dish "Bánh xèo", `POST /api/tables/4/orders` with that dish, then `DELETE /api/menu-items/:id`. Expected: a clear client error, item and order kept. Actual: **500 `Internal server error`**. Test `server/tests/menu-items.test.ts` "US-01 AC5 (bug B1) …" → red: `expected 500 to be 409`, server log `PrismaClientKnownRequestError … code: 'P2003' Foreign key constraint violated` |
| 2. Isolate | `deleteMenuItem` in `server/src/services/menu-item-service.ts` → `prisma.menuItem.delete`; the error reaches `server/src/middleware/error-handler.ts`, which turns every unknown error into 500 |
| 3. Hypothesis | `OrderItem.menuItemId` (`schema.prisma`) has no `onDelete` rule, so the database refuses to delete a dish that any order line points to (P2003). Nothing maps that error to a 4xx. Checked by reading the schema and the log; confirmed |
| 4. Fix | Catch P2003 in `deleteMenuItem` and throw `HttpError(409, "…cannot be deleted. Mark it sold out instead.")`. No schema change, order and bill history stay intact; the manager page already shows the error text. Not chosen: cascade delete (would destroy paid bills), soft delete (needs a migration and a PO decision) |
| 5. Regression | New test green; 13/13 in the file; full suite green |
| Decision | The PRD does not say what happens to an ordered dish. **409 is the default rule**, decided 2026-12-09 by Dương Trong ("làm và merge") as the default; the PO can switch to soft delete later so US-01 AC5 stays true (AI review F3) |

### B2 – Guest tracking page never refreshes (US-04 AC2, issue #14)

| Step | What was done |
|------|---------------|
| 1. Reproduce | Steps: open `/table/3/orders`, move the item to SERVED on `/kitchen` + `/waiter`, wait 10 s. Expected: "Served" within 5 s. Actual: still "Pending" until manual reload. Test `client/src/pages/OrderTrackingPage.test.tsx` with fake timers → red: `Unable to find an element with the text: Served` |
| 2. Isolate | `client/src/pages/OrderTrackingPage.tsx`, the `useEffect` that loads the orders |
| 3. Hypothesis | The effect fetches once on mount and has no timer, unlike `KitchenPage` / `WaiterPage`, which use `setInterval`. Confirmed by reading the code |
| 4. Fix | `reload()` + `setInterval` every 5 s that skips when `document.hidden`, plus a refresh on `visibilitychange` |
| 5. Regression | 2 new tests green (polls within 5 s; no requests while hidden, refresh when shown); full suite green |
| Found later by AI review | The fix had weaknesses: a failed poll replaced the whole list with the error (F4), slow responses could overlap (F5), and then the F5 guard let one hung request stop polling (N1). All three reproduced with a failing test and fixed; see section 1b |

### B3 – Unknown URLs open the manager's menu editor (issue #15)

| Step | What was done |
|------|---------------|
| 1. Reproduce | Open `/table/abc` (or `/kitchn`, `/table`, `/table/5/bill`). Expected: an error page. Actual: the manager page with Edit/Delete buttons. Test `client/src/App.test.tsx` → 4 red, `/` still green |
| 2. Isolate | `client/src/App.tsx`, the last `return` |
| 3. Hypothesis | The manager page is the fallback for *every* path that no regex matches, so a typo in a guest URL lands there |
| 4. Fix | Manager page only for `pathname === '/'`; new `client/src/pages/NotFoundPage.tsx` for the rest |
| 5. Regression | 5/5 green, E2E unchanged and green (it opens `/`) |

### B4 – "Khác" listed first on the guest menu (US-02, issue #18)

| Step | What was done |
|------|---------------|
| 1. Reproduce | A dish without a category created last. Expected: Khai vị, Món chính, …, Khác. Actual: Khác first. The grouping function was moved unchanged to `client/src/lib/group-by-category.ts` so it can be tested; test → red: `expected [ 'Khác', 'Món chính', 'Khai vị' ] to deeply equal [ 'Khai vị', 'Món chính', 'Khác' ]` |
| 2. Isolate | `groupByCategory` (was inside `TableMenuPage.tsx`) |
| 3. Hypothesis | A `Map` keeps insertion order, and the API returns the newest dish first, so the category of the newest dish comes first |
| 4. Fix | Group by category id, sort by id (= the order the manager created the categories, e.g. the seed order), "Khác" last |
| 5. Regression | 2/2 green; full suite green |

## 1b. Bugs found by the AI review and fixed with the same method

| Finding | Reproduce (failing test, red on the code before the fix) | Hypothesis | Fix |
|---|---|---|---|
| F4 | `OrderTrackingPage.test.tsx` "a failed refresh keeps the orders…": after a 500 poll "Cooking" is gone | Render shows `error` *instead of* the list; with polling a failure is routine | Keep the list, show a `role="status"` notice "Could not refresh…" |
| F5 | "does not start a new request while the previous one is still running": 4 requests instead of 2 | Interval and `visibilitychange` start `reload()` without a guard | `inFlight` ref |
| N1 | "a request that never answers is aborted…": no notice after a hung request | The F5 guard + `fetch` without timeout: one hung request blocks every later poll | `AbortController`, abort after one poll interval |
| F6 / N2 | `server/tests/unit/menu-item-service.test.ts`: Prisma `P2025` comes out unchanged (→ 500) | Check-then-delete race; only P2003 was mapped | Map `P2025` to 404; mocked Prisma makes the race deterministic |

**The agent's own mistake here:** the first F5 test reused one `Response` object for several calls. Against the old page code it failed for the wrong reason (`Cannot read properties of null`, a body can be read only once) instead of the intended "4 calls, expected 2". Fixed in `9148f59` so the test fails for the right reason.

### One case where the agent's first attempt was wrong
- **B2:** the agent's "smallest fix" made the page poll, but it kept the old render rule "error → hide the list". Before, the page fetched once, so this rarely mattered; with polling, one failed request on a weak phone network now wipes the list for 5 s. The agent did not see this; the AI reviewer (code-reviewer subagent) did (F4). Then the agent's fix for F5 caused a new bug (N1), found only by a second review round. Lesson: a fix that changes *how often* code runs can turn a rare path into a common one.
- **Commits:** the first split into one commit per bug put a line of the #16 change into the B4 commit, so that commit did not build on its own. Caught by the agent's own check of `git show --stat` before pushing and redone.

## 2. Instructor bug-hunt app (class exercise, human-only)

*To fill in by the pair in class. The agent had no access to `Instructor/demos/bug-hunt/`.*

| Bug | Symptom (from instructor) | Reproduce (steps / failing test) | Isolate (file:function) | Hypothesis (yours, before fixing) | Agent's first guess right? | Fix | Regression test | Time (min) |
|-----|------|------|------|------|------|------|------|------|
| 1 | | | | | | | | |
| 2 | | | | | | | | |
| 3 | | | | | | | | |
| 4 | | | | | | | | |
| 5 | | | | | | | | |

**Bugs found:** __ / 5 · **Total time:** __ min · **Case where the agent's first guess was wrong:** __
