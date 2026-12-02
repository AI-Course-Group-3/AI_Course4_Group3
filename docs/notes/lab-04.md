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
- [ ] C. At least 10 meaningful unit + API tests (US-01, US-02, US-03, zod schema, client form) and 1 E2E for the main flow (manager adds a dish → guest orders it → kitchen sees it). Find, fix and document one weak test.
- [ ] D. `.github/workflows/ci.yml`, job `test`: lint, `npm test`, E2E, upload the Playwright report on failure.

### PR 2 – branch `feat/us-04-waiter-serves` (Part B, test-first)
- [ ] B1. Failing acceptance tests for US-04 in one commit (drafted by the agent at the team's request, reviewed by the team; noted in the commit and PR).
- [ ] B2. Code that makes them pass, without touching the tests: READY → SERVED, `/waiter` screen. Plan and progress in `docs/notes/us-04.md`.
- Merge with "Create a merge commit" (not squash) so the red-before-green history stays on `main`.

## Human-only steps
- Turn on the required status check `test` for `main` (Settings → Branches/Rulesets) after CI has run once.
- Review and merge the PRs (PR 1 first).
- Exit ticket quiz on the LMS; each member writes their own AI Engineering Log.
