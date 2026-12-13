---
description: Run the tests, fix failures in SOURCE code only (never tests), repeat up to 3 rounds, then report
argument-hint: "[optional test file, e.g. server/tests/bills.test.ts]"
allowed-tools: Read, Grep, Glob, Edit, Write, Bash(npm test:*), Bash(npx vitest run:*), Bash(npm run lint:*), Bash(npm run build:*), Bash(npx prisma generate:*), Bash(git status:*), Bash(git diff:*), Bash(git checkout -- :*)
---
You are running the team's `/test-and-fix` workflow for ROMS. Follow CLAUDE.md, especially "Testing rules (Lab 04)".

Target: `$ARGUMENTS` (empty = the whole suite).

## Steps
1. Run the tests:
   - If a target was given: `npx vitest run $ARGUMENTS`
   - Otherwise: `npm test`
   If Prisma says the client is not generated, run `npx prisma generate --schema server/prisma/schema.prisma` once and retry.
2. If everything passes: reply with ONE line, `✅ <n> tests passed (<target>)`, and stop. Do not edit anything.
3. If something fails, for each failure write one line: `<test name> → <reason in plain words>`.
4. Fix the cause in the SOURCE code (`server/src/`, `client/src/` except `*.test.tsx`, `server/prisma/schema.prisma` only if the story needs it).
   - Do NOT edit, delete, skip (`.skip`, `.only`, `.todo`) or weaken any test in `server/tests/`, `client/src/**/*.test.tsx` or `e2e/`.
   - If you believe a test itself is wrong, STOP and explain why (quote the test name and the PRD acceptance criterion). Do not change it.
   - Never hard-code values from test data in application code, never add `if (process.env.NODE_ENV === 'test')` / `VITEST` branches.
   - Never read or edit `.env`.
5. Re-run ONLY the failing test files (`npx vitest run <file> ...`). Repeat steps 3–5 at most **3 rounds** in total.
6. When the targeted tests pass, run the full `npm test` once to catch regressions.
7. Safety check before you finish:
   - `git diff --stat -- server/tests client/src e2e` must show no `*.test.ts(x)` or `e2e/` file. If it does, revert those files with `git checkout -- <file>` and say so.
   - `git diff --stat` must not show a file with every line rewritten (line-ending change). If it does, revert and redo that edit.

## Final report (always, even if you stop early)
| Round | Failing test | Cause | Fix (file:line) |
|---|---|---|---|

Then:
- **Files changed:** list from `git diff --stat`
- **Result:** `npm test` → n passed / n failed
- **Not fixed / needs a human:** anything left, or "nothing"

Do not commit. The human reviews the diff and commits.
