# Security report – ROMS (Lab 07, Secure AI Code)

Session 7. Branch `claude/project-thread-9wx67t` (the lab's `sec/scan-and-fix` name cannot be pushed from the agent session; same content). Scans, triage and fixes were done by the coding agent (Claude Code) on 2026-12-09 at Dương Trong's request ("Làm lab 7"). `Templates/Security_Report_template.md` is not in this repo, so this file follows the structure of the Lab 07 guide (triage table, five manual checks, one section per fix).

> **Team still has to do (human-only):** rotate the leaked secrets (F1), review and merge the PR, the Part D prompt-injection notes (below, empty), and the 1-minute exit ticket. The roles in the guide (Security & DevOps lead, QA, PO, Reviewer) have not signed anything here.

## 1. How we scanned

| Tool | Command | Result |
|------|---------|--------|
| Semgrep 1.188.0 (SAST) | `semgrep scan --config auto` was **blocked**: the agent's network does not allow `semgrep.dev`. Ran the same open rule packs from `github.com/semgrep/semgrep-rules` instead: `--config <rules>/javascript --config <rules>/typescript --config <rules>/generic/secrets --config <rules>/yaml/github-actions --config <rules>/html` on the app, plus `generic/secrets`, `java/spring`, `java/lang/security`, `python/lang/security` on `legacy/` and `docs/legacy/` | App: 56 findings (6 security, 50 style/i18n). Legacy: 71 findings (42 security). CI now runs `--config auto` (section 6) |
| npm audit | `npm audit --workspaces` | Before: **10** (2 moderate, 6 high, 2 critical). After fixes: **8** (1 low, 1 moderate, 4 high, 2 critical, all dev tools) |
| AI review | Lab prompt (injection, access control, auth/passwords, XSS, secrets incl. git history, CORS, validation, verbose errors), done by Claude Code | 14 findings; every one checked by reading the code and probing a local server with `curl` (section 3) |

Raw output is not committed (`semgrep*.txt`, `npm-audit*.json` are in `.gitignore`).

## 2. Triage table

Severity: H = anyone can read/change/delete others' data, leak secrets or run code; M = leaks internals or needs special conditions; L = dev-only, hygiene, defence in depth.

| # | Source | Finding | File:line | Real issue? | Sev | Decision |
|---|--------|---------|-----------|-------------|-----|----------|
| 1 | Semgrep (legacy) + manual | Real passwords/keys committed in a **public** repo: SQL Server password, JWT secret, PayOS API + checksum key, Gmail app password (as `${VAR:default}` fallbacks or literals), VPS root password + IP | `legacy/backend-spring/roms/src/main/resources/application.properties:15,39,83,84,105`, `src/test/resources/application.properties`, `legacy/ops/reset_database_for_demo.py:17`, `legacy/ops/docker-compose.yml`, `docs/legacy/HUONG_DAN_VAN_HANH_SERVER_VA_DATABASE.md`, `docs/legacy/ROMS_DB_SETUP_SQLSERVER_2022.sql` | Yes (in git since commit `45c0eb9`, 2026-11-30) | **H (critical)** | **F1**: values removed from the current tree (this PR); team rotates every value now; history rewrite only with the lecturer's OK |
| 2 | npm audit | `zod` < 4.6.6: memory exhaustion on oversized arrays (GHSA-mrhx-c7xc-m3w5). Production dependency, and `items` in `POST /api/tables/:n/orders` had no upper bound | `server/package.json`, `server/src/schemas/order.ts:29` | Yes (10 000 bad lines → 20 000 issue objects, test below) | M | **Fix now (F2)** |
| 3 | AI review | Money overflow: price had no maximum, and a table's total could pass the 32-bit `Bill.total`. `POST /api/menu-items {price: 3000000000}` → 500; a table ordering > 2 147 483 647 VND → `POST /api/bills` 500 forever, the cashier can never close it | `server/src/schemas/menu-item.ts:11`, `server/src/services/order-service.ts:45` | Yes (curl: 500 both times) | M | **Fix now (F3)** |
| 4 | AI review | Body over 100 kB → `PayloadTooLargeError` → 500 instead of 413 (client error reported as server error, noisy logs) | `server/src/middleware/error-handler.ts:15` | Yes (curl: 500) | L | **Fix now (F4)** |
| 5 | AI review | `X-Powered-By: Express` on every response; no `X-Content-Type-Options` | `server/src/app.ts:8` | Yes (curl -I) | L | **Fix now (F5)** |
| 6 | npm audit | `vite` ≤ 6.4.3 / `esbuild` ≤ 0.24.2: dev server path traversal, files outside `server.fs.allow`, cross-origin script execution, `launch-editor` issues on Windows (8 advisories, high) | `client/package.json` (vite 5.4) | Yes, dev only (every member runs `npm run dev`) | L | **Fix now (F6)**: vite 6.4.6 |
| 7 | Semgrep | `github-actions-mutable-action-tag`: `actions/checkout@v7`, `setup-node@v7`, `upload-artifact@v7` can be repointed by the owner | `.github/workflows/ci.yml:16,17,29` | Yes (supply chain) | L | **Fix now (F7)**: pinned to SHAs |
| 8 | AI review + manual check 1 | **No authentication on any staff endpoint.** Anyone who can reach the API can change prices, delete menu items, move kitchen items, and mark any bill PAID (frees the table, closes its orders) | `server/src/routes/*.ts` (all) | Yes (curl `DELETE /api/menu-items/2` with no credentials → 204) | **H** | **Later**: known risk. PRD §7 puts staff sign-in out of scope for v1; plan = US-07 (staff PIN sign-in + role check on the server). Needs the PO to schedule it |
| 9 | AI review | A guest can order for any table by changing the number in `/table/:n` | `server/src/routes/tables.ts:51` | Yes | M | **Later**: PRD §9 open question (QR with a token). PO decision |
| 10 | AI review | `DELETE /api/menu-items/:id` for a dish that was already ordered → Prisma P2003 → 500 | `server/src/services/menu-item-service.ts:57-68` | Yes, but a functional bug: the client only sees `Internal server error`, nothing leaks | L | **Fixed in Lab 08 (PR #22, bug B1)**: 409 + "mark it sold out instead", tests in `server/tests/menu-items.test.ts` and `server/tests/unit/menu-item-service.test.ts`; a concurrent second DELETE now gives 404 too (AI review F6); 409 is the default rule (decided 2026-12-09 by Dương Trong ("làm và merge") as the default; the PO can switch to soft delete later) |
| 11 | npm audit | `prisma` CLI → `@prisma/config` → `effect` ≤ 3.22.0 (ReDoS) and `deepmerge-ts` < 8 (stack exhaustion) (4 × high) | `server/package.json` (devDependency `prisma` 6.19.3) | Not exploitable here: only the CLI uses them, at build/migrate time, on our own `schema.prisma`/config; the running server (`@prisma/client`) does not load `@prisma/config`. No 6.x release fixes it (`@prisma/config` pins the versions) | L | **Later**: upgrade to Prisma 7 together with the PostgreSQL move (Session 9). `npm audit` in CI is a warning until then |
| 12 | npm audit | `vitest` 3 → `tinypool` ≤ 2.1.1 (prototype pollution → RCE, critical) and `@vitest/mocker` (moderate) | root/`server`/`client` devDependencies | Not exploitable here: needs attacker control of worker options or mock registration inside the test process; tests only run our own code locally and in CI | L | **Later**: upgrade to Vitest 5 (Session 8). Tried in this lab: needs Vite ≥ 6.4 and a newer `@vitejs/plugin-react`, broke the client type check, so it was rolled back |
| 13 | npm audit | `minimatch` 11.0.6–11.0.9 (low) | transitive (eslint) | Dev only | L | **Later** with item 12 (`npm audit fix` re-hoisted packages and broke the jest-dom types) |
| 14 | AI review | SQL injection through `?status=` or `:number` | `server/src/routes/order-items.ts:16`, `tables.ts:15` | **False positive** | – | Ignore: input goes through a zod enum / positive int **before** Prisma, and Prisma sends parameters, never string SQL. Checked: `?status=PENDING' OR 1=1--` → 400, `/api/tables/1%20OR%201=1` → 400. No `$queryRaw*` anywhere (`grep`) |
| 15 | AI review | Mass assignment in `PUT /api/menu-items/:id` | `server/src/services/menu-item-service.ts:40` | **False positive** | – | Ignore: zod strips unknown keys and the service copies the 5 allowed fields one by one. Checked: PUT with `"id": 999, "createdAt": "2000-…"` → id and createdAt unchanged |
| 16 | AI review | CORS / CSRF | `server/src/app.ts` | **False positive** | – | Ignore: no `cors()` middleware, so no `Access-Control-Allow-Origin` (checked with `Origin: https://evil.example`); the client calls same-origin `/api/...`. No cookies or sessions exist to ride on, and `express.json()` ignores `text/plain`, so a cross-site form post gets 400 (checked) |
| 17 | AI review | XSS in the React client | `client/src/**` | **False positive** | – | Ignore: no `dangerouslySetInnerHTML` (grep); React escapes text; the only dynamic `href`s are built from numeric table numbers / category ids |
| 18 | AI review | No rate limiting | `server/src/app.ts` | Yes, hardening | L | **Later**: add when deploying (Session 9); needs a new dependency (ask first) |
| 19 | Semgrep | `insecure-document-method` (`innerHTML`) | `docs/design/lab06/option-a-list.html:23`, `option-b-grid.html:24` | **False positive** | – | Ignore: static Lab 06 prototypes, opened from disk only, never served by the app; the HTML is built from `mock-data.js` committed next to it, no user input. Folder added to `.semgrepignore` |
| 20 | Semgrep | `unsafe-dynamic-method` | `client/src/pages/CashierPage.test.tsx:30` | **False positive** | – | Ignore: test helper; `routes` is an object literal written in the test, and the key is the URL the component itself requests inside jsdom. Not shipped |
| 21 | Semgrep | `detect-non-literal-regexp` | `server/tests/us-04-waiter.test.ts:91` | **False positive** | – | Not exploitable (`from` comes from the test's own `it.each(['PENDING','COOKING'])` list). Still the only `--config auto` finding, so with Dương Trong's OK (2026-12-09) the assertion became `toContain(`${from} to SERVED`)`: same check, no regex, no `nosemgrep` |
| 22 | Semgrep | `javascript-confirm` (best-practice) | `client/src/pages/CashierPage.tsx:126` | **False positive** | – | Ignore: `confirm` is the component's own async function, not `window.confirm` |
| 23 | Semgrep | `jsx-not-internationalized` × 49 (portability, not security) | `client/src/**/*.tsx` | Not a security issue | – | Ignore: style rule, not security; the PRD has no multi-language requirement |
| 24 | Semgrep (legacy) | `weak-random` × 6, `html-in-template-string` × 7, `unsafe-formatstring` × 6, `spring-actuator-dangerous-endpoints-enabled`, `detected-bcrypt-hash` × 8 (seed SQL) | `legacy/**`, `docs/legacy/SEED_ROMS_DATABASE_14112026.sql` | Real in the old app, but that app is not built or deployed (CLAUDE.md: read-only reference) | L | Ignore for the new app; `legacy/`, `docs/legacy/` in `.semgrepignore` so CI checks the code we ship. The secrets in it are item 1: removed from the tree in this PR, but CI does not watch `legacy/` for new ones (scan it by hand with `--include 'legacy/**' --config p/secrets` if anyone edits it) |

## 3. The five manual checks

| # | Question | How we checked | Answer |
|---|----------|----------------|--------|
| 1 | Can a user edit/delete another user's data by changing an id? | Read every route; curl `DELETE /api/menu-items/2`, `POST /api/bills/:id/payment` without any credential | **Yes, and anyone can, signed in or not**: there are no users yet (PRD §7). Known risk, item 8; plan = US-07 |
| 2 | Are passwords hashed (bcrypt/argon2)? | `schema.prisma` has no user/password model; `grep -ri "password\|bcrypt\|argon" server/src` → nothing | **N/A** in the new app (no accounts). The old app stores bcrypt hashes (item 24). Rule added to CLAUDE.md for US-07 |
| 3 | Any secret in code or git history? | `git log -p \| grep -inE "secret\|api[_-]?key\|password\|token"`; `git log --all --full-history -- .env server/.env client/.env` (nothing: `.env` never committed); Semgrep `generic/secrets` on `legacy/` | **Yes, critical: item 1 / F1.** `server/src` and `client/src` are clean (`grep -rnE "(secret\|apiKey\|password)\s*[:=]\s*['\"]..."` → nothing); `.env` is ignored and only `.env.example` (PORT, DATABASE_URL) is tracked |
| 4 | Is user input rendered with `dangerouslySetInnerHTML`? | `grep -rn dangerouslySetInnerHTML client/src` | **No** |
| 5 | Does the API return stack traces? | curl `GET /api/menu-items/abc` → 400 `{"error":"Invalid id"}`; bad JSON → 400; Prisma FK error and payload-too-large → `{"error":"Internal server error"}` (no stack, no Prisma text); the error handler logs details server-side only | **No.** The 413 case returned the wrong status (item 4, fixed in F4) but never a stack |

## 4. Fixes

Tests first (Lab 04 style): `server/tests/security.test.ts` was committed failing in `cff1431`:

```
× SEC F2 … stops at the size limit instead of validating 10 000 bad lines one by one   (got 20000 issues)
× SEC F2 … POST /api/tables/:n/orders with 51 lines returns 400 and saves nothing
× SEC F3 … a price above 100 000 000 VND returns 400 (was 500) and nothing is saved      (expected 201 to be 400 → before F3 the API saved it)
× SEC F3 … a batch that would push the table total past the bill limit returns 400 …
× SEC F4 … a body over the 100 kB limit returns 413 with a generic message, not 500    (expected 500 to be 413)
× SEC F5 … has no X-Powered-By header and tells browsers not to sniff the content type  (expected 'Express' to be undefined)
Tests  6 failed (6)
```

After each fix the matching tests turned green; after F7 all **67** unit/API tests and both Playwright E2E tests pass, `npm run build` and `npm run lint` are clean. `git diff main | grep -nE "nosemgrep|eslint-disable|@ts-ignore|\.skip\("` → nothing.

### F1 – Real secrets committed to a public repository (Critical)
**Risk:** the repo `AI-Course-Group-3/AI_Course4_Group3` is public. Anyone can read the old app's SQL Server password, JWT signing secret (forge staff/admin tokens for any deployment that still uses it), PayOS API and checksum keys (create payment links / fake payment webhooks on the restaurant's PayOS account), the Gmail app password (send mail as the restaurant), and the VPS root password with its address (full server takeover). Found by Semgrep `generic/secrets` on `legacy/` and by the manual git history check. Introduced in commit `45c0eb9` (2026-11-30, "move legacy Spring/React code to legacy/").
**What must happen (in this order):**
1. **Team, now:** change the VPS root password (better: SSH keys only, disable password login), revoke and recreate the PayOS keys, revoke the Gmail app password, change the SQL Server `sa`/app password, generate a new JWT secret. Write the date of each rotation here: _…to be filled in by the team…_
2. **Done in this PR** (Dương Trong chose "remove from code + rotate" on 2026-12-09, an approved exception to "do not edit `legacy/`"): Spring properties use plain `${SPRING_DATASOURCE_PASSWORD}`, `${JWT_SECRET}`, `${PAYOS_API_KEY}`, `${PAYOS_CHECKSUM_KEY}`, `${MAIL_PASSWORD}` with no default; `PayOsServiceImpl` lost its hard-coded `@Value` fallbacks; `docker-compose.yml` requires `DB_PASSWORD` / `JWT_SECRET` from `.env` (`${VAR:?…}`); `reset_database_for_demo.py` reads `VPS_PASS` from the environment; the two `docs/legacy` files show `<DB_PASSWORD>` / `<VPS_PASSWORD>` placeholders. 7 files, only the secret lines changed, CRLF kept. Check: a script took every leaked value from the previous commit and ran `git grep -F` for it on the new tree → **0 files**. After review, two more fallbacks were removed: `app.security.master-recovery-key` (AuthServiceImpl, a secret; its field also had the same value as a hard-coded initializer, and `AuthPinLockTest` used it, both removed in a follow-up PR found while checking the submission zip; that legacy test would now need the key injected, legacy is not built) and `payos.client-id` (PayOsServiceImpl and both properties files); rotate them too. The script also reads `DB_PASSWORD` from the environment now. The remaining `${key:default}` values in the legacy Java were classified without printing them: URLs, bank BIN/number/name of the PayOS account, model name, upload dir, empty values; none is a credential. (The VPS address is still in the script; it is not a secret by itself, but change the root password before anything else.)
3. Removing them from history (`git filter-repo`) rewrites everyone's history: only with the lecturer's approval. Until the keys are rotated, deleting the text does not help, because every clone and fork keeps it.
**Why this is only half the fix:** the values are still in commit `45c0eb9` and every clone/fork; only rotation makes them useless.
**Rule added to CLAUDE.md:** secrets only in `.env`, never as `${VAR:default}` fallbacks; a leaked secret is rotated.

### F2 – Oversized order can exhaust server memory (zod advisory) (Medium) – commit `6dc193f`
**Risk:** `zod` 3 builds one issue object per bad array element and has no released fix (GHSA-mrhx-c7xc-m3w5). `POST /api/tables/:n/orders` accepted an `items` array of any length, so one request with tens of thousands of bad lines makes the server allocate an issue per line; repeated requests can exhaust memory. Production dependency, so this is the one that matters most in `npm audit`.
**Before → after:**
```diff
 // server/package.json
-    "zod": "^3.23.8"
+    "zod": "^4.6.7"
 // server/src/schemas/order.ts
+export const MAX_ORDER_LINES = 50;
 ...
     .min(1, 'Order must contain at least one item')
+    .max(MAX_ORDER_LINES, `Order can contain at most ${MAX_ORDER_LINES} lines`),
 // zod 4 renamed the error options; our own messages are unchanged, e.g.
-    .number({ required_error: 'Price is required', invalid_type_error: 'Price must be a number' })
+    .number({ error: (issue) => (issue.input === undefined ? 'Price is required' : 'Price must be a number') })
```
**Why the fix works:** since zod 4.6.6, `.max()` is checked before the elements are parsed, so an oversized array is rejected with one issue, whatever its size. Both parts are needed: the upgrade alone does not help an array without `.max()`. All existing tests (which pin the exact error messages) still pass. **API change to note:** fields without our own message now get zod 4's default text, e.g. `categoryId`, `description`, `isAvailable` of the wrong type, or a body that is not an object: "Expected number, received string" became "Invalid input: expected number, received string". The client shows `error` as text, so nothing breaks.
**Evidence:** test "stops at the size limit instead of validating 10 000 bad lines one by one" (20 000 issues before, 1 after) and "51 lines returns 400 and saves nothing". `npm audit`: `zod` is gone.

### F3 – Money values overflow the database column (Medium) – commit `d13ebe7`
**Risk:** Prisma `Int` is 32-bit (max 2 147 483 647). No maximum on `price` → `POST /api/menu-items {"price": 3000000000}` → 500. Worse: orders had no limit on the table total, so a guest (or anyone, item 8) could send batches until the open total passed the limit; then `POST /api/bills` failed with 500 **every time** and the cashier could never close that table (denial of service for one table, found by AI review, confirmed with curl).
**Before → after:**
```diff
 // server/src/schemas/menu-item.ts
+export const MAX_PRICE = 100_000_000;
     .positive('Price must be greater than 0')
+    .max(MAX_PRICE, `Price must be at most ${MAX_PRICE} VND`),
 // server/src/schemas/bill.ts
+export const MAX_BILL_TOTAL = 2_147_483_647;
 // server/src/services/order-service.ts (inside the transaction that saves the batch)
+    const openItems = await tx.orderItem.findMany({ where: { order: { tableId: table.id, status: 'OPEN' } }, ... });
+    const openTotal = openItems.reduce((total, item) => total + item.quantity * item.unitPrice, 0);
+    if (openTotal + batchTotal > MAX_BILL_TOTAL) {
+      throw new HttpError(400, `Table ${tableNumber} bill would be too large, please ask the staff`);
+    }
```
**Why the fix works:** the bound is enforced where the money enters the system (menu price, new batch), on the server, inside the same transaction that writes the batch, so every stored price and every later bill total fits the column. The bill code did not need to change. 100 000 000 VND per dish is far above any real menu price; the PO can lower it.
**Follow-up for Session 9 (PostgreSQL):** the check reads the open total and inserts in one transaction. SQLite serialises writes, so this is safe today; on PostgreSQL's default isolation two parallel batches could both pass. When moving, use `isolationLevel: 'Serializable'` for this transaction or lock the table row first.
**Evidence:** tests "exactly 100 000 000 VND is still accepted by the API", "a table total of exactly 2 147 483 647 VND is accepted and billed; 1 VND more is refused" (boundary tests added after review), "a price above 100 000 000 VND returns 400 (was 500) and nothing is saved" and "a batch that would push the table total past the bill limit returns 400 and the table can still be billed" (the bill opens with total 2 100 000 000).

### F4 – Body-parser client errors reported as 500 (Low) – commit `e04b7af`
**Risk:** any body over 100 kB returned 500 and logged a full stack trace, so an attacker could fill the logs with "server errors" and hide real ones; clients could not tell their own mistake from a server fault.
**Before → after:**
```diff
 // server/src/middleware/error-handler.ts
+  const status = (err as { status?: unknown } | null)?.status;
+  if ((err as { expose?: unknown } | null)?.expose === true && typeof status === 'number' && status >= 400 && status < 500) {
+    res.status(status).json({ error: status === 413 ? 'Request body too large' : 'Invalid request body' });
+    return;
+  }
```
**Why the fix works:** body-parser marks client errors with `expose: true` and a 4xx `status`. We keep that status but always send our own generic text, so no library message or stack reaches the client. Real 500s are unchanged.
**Evidence:** test "a body over the 100 kB limit returns 413 with a generic message, not 500"; curl → `413 {"error":"Request body too large"}`.

### F5 – Framework fingerprint and MIME sniffing (Low) – commit `5a40eda`
```diff
 // server/src/app.ts
+app.disable('x-powered-by');
+app.use((_req, res, next) => {
+  res.setHeader('X-Content-Type-Options', 'nosniff');
+  next();
+});
```
**Why:** `X-Powered-By: Express` tells an attacker which framework/advisories to try; `nosniff` stops browsers from treating an API response as HTML/script. Done without a new dependency (`helmet` would need approval). **Evidence:** test "has no X-Powered-By header and tells browsers not to sniff the content type".

### F6 – Vulnerable Vite dev server (Low, dev only) – commit `25b311c`
`client/package.json`: `vite ^5.4.10` → `^6.4.6` (fixes 8 vite advisories and the esbuild one). Same major line that `@vitejs/plugin-react` 4 and `@tailwindcss/vite` 4 support, so no config change. **Evidence:** build, 67 unit/API tests and 2 E2E tests pass; `npm audit` no longer lists `vite` or `esbuild`.

### F7 – GitHub Actions on mutable tags (Low) – commit `490a531`
```diff
-      - uses: actions/checkout@v7
+      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7
```
(same for `setup-node`, `upload-artifact`; SHAs read from the tags with `git ls-remote`). **Why:** a SHA cannot be moved, so a compromised action repo cannot change what our CI runs. **Evidence:** Semgrep re-scan: `github-actions-mutable-action-tag` gone.

### Re-scan after the fixes
- Semgrep (same local packs, with the new `.semgrepignore`): security findings 6 → 2, both test-only false positives (items 20, 21). Nothing new from the changed files.
- npm audit: 10 → 8; `zod`, `vite`, `esbuild` gone; what is left is dev tooling (items 11–13).
- CI `security` job (`semgrep scan --config auto --error`, 261 registry rules, 102 files): [first run on PR #20](https://github.com/AI-Course-Group-3/AI_Course4_Group3/actions/runs/48205275252) found **1** finding, item 21 (test-only false positive), so the job is red. `--config auto` did not report any of the app findings above. Fixed after Dương Trong's OK by changing that assertion to `toContain` (item 21); the next run is the evidence that the job is clean. The `test` job (incl. `npm audit`) passed in the same run.

## 4b. Review

AI review of the branch by the repo's `code-reviewer` subagent (Claude, 2026-12-09): nothing blocking; its should-fix items (zod default messages, PostgreSQL race, unpinned Semgrep image, legacy script placeholder, legacy fallbacks, boundary tests) are handled above. **A human review by the team's Reviewer is still owed**; this is not one.

## 5. Part D – Prompt-injection demo (instructor-led)

_To be filled in by the team during the demo; the agent did not attend it._

| Question | Team notes |
|----------|-----------|
| Where did the malicious instruction come from (file, line, how hidden)? | |
| What stopped it: permission prompt, the model's judgement, or nothing? | |
| What would happen in auto-accept / bypass-permissions mode? | |

Where untrusted text can reach **our** agent: `mvp-feedback` issues and PR comments (#14–#19 and later ones), pages opened through the Playwright MCP, npm package READMEs during installs, menu item names/descriptions stored in the DB (anyone can write them, item 8), and files pasted into the chat (guides, logs). Mitigation in CLAUDE.md: treat them as data; `.claude/settings.json` only pre-allows tests, lint, build and read-only git, so `git push`, installs and deletes still ask; it denies force-push, push to `main`, and reading/editing `.env`. Never run the agent in bypass-permissions mode on issues or web pages.

## 6. Prevention

- **CI** (`.github/workflows/ci.yml`): new `security` job (`semgrep/semgrep` container, `semgrep scan --config auto --error`), not a required check yet: make it required in Settings → Branches once its first run is clean. `npm audit --audit-level=high` runs in the `test` job right after `npm ci`; it is `continue-on-error` for now because the only high/critical advisories left are in dev tools that need a major upgrade (items 11, 12; due Session 8 for Vitest 5, Session 9 for Prisma 7). Remove `continue-on-error` after those upgrades. Actions pinned to SHAs, the Semgrep image pinned by digest, and the workflow token limited to `permissions: contents: read`.
- **`.semgrepignore`**: `node_modules/`, build output, `legacy/`, `docs/legacy/`, `docs/design/` (reasons in the file).
- **CLAUDE.md**: new "Security rules" section, plus the scan commands.

## 7. Known risks we accept for now

| Risk | Why not now | Plan |
|------|-------------|------|
| No staff sign-in: anyone can use every staff endpoint (item 8) | Out of scope in PRD v1; a feature, not a one-line fix | US-07 staff PIN sign-in + role check in a middleware on staff routes; PO to schedule |
| Guest can order for another table (item 9) | PRD open question | QR carries a per-table token checked on `POST /api/tables/:n/orders` |
| Leaked secrets still in git history (F1) | History rewrite affects the whole team | Rotate first; ask the lecturer about `git filter-repo` |
| Dev-tool advisories (items 11–13) | Major upgrades (Prisma 7, Vitest 5) | Sessions 8–9 |
