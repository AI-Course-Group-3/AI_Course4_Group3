# Lab 04 – Testing with AI

Guide: "Huong_dan_Lab04_Testing_with_AI" (Session 4). Plan approved by Dương Trong on 2026-12-02.

US-03 (kitchen) was already built and merged in Lab 03, so the test-first part ("Feature 3") is done on the next new story, **US-04 – Waiter serves items**.

## Plan
### PR 1 – branch `chore/test-setup` (Part A + C + D)
- [x] A. Test tooling: only `vitest`, `supertest`, `@types/supertest`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom`, `@playwright/test`.
  - `server/src/app.ts` already exports the app without `listen`, so no split was needed.
  - Server tests use `server/prisma/test.db`: recreated from the migrations once per run (`tests/global-setup.ts`), every row deleted before each test (`tests/setup.ts`), files run one after another (`fileParallelism: false`).
  - The test `DATABASE_URL` lives in `server/tests/test-database-url.ts`, not in `server/.env.test`, because CLAUDE.md forbids creating `.env*` files and `.gitignore` ignores `.env.*`. It is not a secret.
  - Playwright in `e2e/`, `webServer` migrates + seeds `server/prisma/e2e.db` and runs `npm run dev`, waits for http://localhost:5173.
  - Scripts `npm test` (root `vitest.config.ts` with projects `server` + `client`) and `npm run test:e2e`; CLAUDE.md commands + testing rules.
- [x] C. At least 10 meaningful unit + API tests (US-01, US-02, US-03, zod schema, client form) and 1 E2E for the main flow (manager adds a dish → guest orders it → kitchen sees it). Find, fix and document one weak test.
- [x] D. `.github/workflows/ci.yml`, job `test`: lint, `npm test`, E2E, upload the Playwright report on failure.

### PR 2 – branch `feat/us-04-waiter-serves` (Part B, test-first)
- [ ] B1. Failing acceptance tests for US-04 in one commit (drafted by the agent at the team's request, reviewed by the team; noted in the commit and PR).
- [ ] B2. Code that makes them pass, without touching the tests: READY → SERVED, `/waiter` screen. Plan and progress in `docs/notes/us-04.md`.
- Merge with "Create a merge commit" (not squash) so the red-before-green history stays on `main`.

## Human-only steps
- Turn on the required status check `test` for `main` (Settings → Branches/Rulesets) after CI has run once.
- Review and merge the PRs (PR 1 first).
- Exit ticket quiz on the LMS; each member writes their own AI Engineering Log.

## Test inventory (PR 1)
| File | Kind | What it protects |
|------|------|------------------|
| `server/tests/menu-items.test.ts` | API | US-01 AC1–AC6, PUT on unknown id, non-numeric id → 400 |
| `server/tests/orders.test.ts` | API | US-02 AC2–AC4, unknown table → 404, empty batch → 400 |
| `server/tests/order-items.test.ts` | API | US-03 AC1–AC3, unknown item → 404, empty `?status=` = no filter |
| `server/tests/unit/schemas.test.ts` | Unit | name 100 vs 101 chars, trim, price as string, status filter parsing |
| `client/src/pages/MenuItemsPage.test.tsx` | Unit (React) | US-01 AC2 "Name is required" with no request; AC1 POST body |
| `e2e/order-flow.spec.ts` | E2E | manager adds dish → guest orders at table 1 → kitchen shows it |

`npm test`: 33 passed (31 server, 2 client). `npm run test:e2e`: 1 passed.

## Mutation check (guide Part B step 6)
Each line was broken on purpose, `npm test` run, then reverted with `git checkout -- <file>`.
| Broken on purpose | Test that went red |
|-------------------|--------------------|
| `deleteMenuItem` no longer calls `prisma.menuItem.delete` | US-01 AC5 |
| sold-out check removed from `placeOrder` | US-02 AC4 |
| kitchen transition `PENDING → READY` instead of `PENDING → COOKING` | US-03 AC2, AC3, empty-filter test |
| client "Name is required" check removed | client US-01 AC2 |

## Weak test found and fixed
- **Weak test:** a delete test that only did `expect(res.status).toBeDefined()` after `DELETE /api/menu-items/:id` (the agent wrote this weak version on purpose to compare it with the real one; it was never committed).
- **Why weak:** it passes for any status, even 500, and never checks that the row is gone.
- **Fix:** `expect(res.status).toBe(204)`, `prisma.menuItem.count()` is 0, and `GET /api/menu-items/:id` returns 404 (test "US-01 AC5").
- **Proof:** with `prisma.menuItem.delete(...)` commented out in `menu-item-service.ts`, the weak test stayed green and the fixed test failed with `expected 1 to be +0`. The team should still hunt for a weak test of its own in this suite and record it in a member's AI Engineering Log.
