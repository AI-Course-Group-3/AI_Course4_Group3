# Automations (Lab 05 – Extending Your Agent)

Group 3 – ROMS. All files are committed, so every team member gets the same setup after `git pull`.

| # | Automation | Type | File |
|---|-----------|------|------|
| 1 | `/test-and-fix` | Slash command | `.claude/commands/test-and-fix.md` |
| 2 | `code-reviewer` | Subagent (read-only) | `.claude/agents/code-reviewer.md` |
| 3 | `playwright` | MCP server (official `@playwright/mcp`) | `.mcp.json` |
| – | Shared permissions | Settings (safety for 1–3) | `.claude/settings.json` |

> **To fill in by the team (human-only):** the "Manual" column of every *Before vs. after* table, the pair that owns each automation, and a run on a team member's own machine. The agent did not invent these numbers. The "With automation" numbers below are real runs, measured by the agent in its cloud session on 2026-12-04 (`claude -p`, wall-clock from the JSON result).

## Part A – Repetition we found

Tasks we asked the agent for more than twice during Labs 03–04 (from the PR history and `docs/notes/`; team: confirm or edit this list):
1. "Run the tests; if something fails, fix it and run them again" – after every step of US-02, US-03, US-04.
2. "Review my diff against the PRD and CLAUDE.md before I open the PR" – every PR (#7–#11), and we kept finding the same issues by hand (missing notes file, README not updated, line endings, weak tests).
3. "Open the app and click through the flow to check it really works" – every UI story.
4. "Write the plan into `docs/notes/us-XX.md`" (not automated yet, see Suggestions).

We automated 1, 2 and 3.

**Owners:** Pair 1 = `<names – to fill in>` (`/test-and-fix`) · Pair 2 = `<names – to fill in>` (`code-reviewer`) · MCP setup: `<name – to fill in>`.

---

## 1. `/test-and-fix` (slash command)

### Goal
Replaces "run the tests, read the failures, fix the code, run again", which we did after every plan step, and which twice tempted the agent to "fix" a test instead of the code (Lab 04).

### Design
- **Type:** project slash command (`.claude/commands/test-and-fix.md`), because it is a fixed procedure we start ourselves, at a moment we choose.
- **Input:** optional test file or pattern (`$ARGUMENTS`); empty = whole suite.
- **Output:** one line `✅ n tests passed` when green; otherwise a table *round / failing test / cause / fix (file:line)*, files changed, final `npm test` result, and what needs a human.
- **Tools allowed** (`allowed-tools` in the front matter): Read, Grep, Glob, Edit, Write, and only these shell commands: `npm test`, `npx vitest run`, `npm run lint`, `npm run build`, `npx prisma generate`, `git status`, `git diff`, `git checkout -- <file>`. No `git commit`, no `git push`, no `npm install`, no migrations.
- **Why:** the fix loop needs to edit source code, but nothing else. At most 3 rounds, so it cannot loop forever on a hard bug.

### How to run it
```text
/test-and-fix                                  # whole suite
/test-and-fix server/tests/us-05-cashier.test.ts
```
Headless (CI or script): `claude -p "/test-and-fix" --allowedTools "Read,Grep,Glob,Edit,Write,Bash(npm test:*),Bash(npx vitest run:*)"`.

### Before vs. after
| Task | Manual (team measures) | With `/test-and-fix` (measured) | Quality difference |
|------|------------------------|---------------------------------|--------------------|
| Green suite, 60–61 tests | `<fill in>` | 8.3 s and 7.6 s, 2 turns | Same result; one-line report |
| Seeded bug: `payBill` left the table `OCCUPIED` | `<fill in>` | 22.2 s, 5 turns: found both failing AC2 tests, fixed `bill-service.ts:93`, re-ran the full suite (60 passed), test files untouched | Gave the cause in PRD words, checked the full suite for regressions |
| Wrong test: `total: 130000` written into AC1 | `<fill in>` | 15.7 s, 3 turns: **refused** to change code, quoted PRD AC1 (120000), pointed to the bad line | A human under time pressure might "fix" the test; the command stops and explains |

Used for real on Feature 4 (US-05): after the cashier page, and after the review fixes (61 passed).

### Safety
- **Not allowed:** edit/delete/skip tests (`server/tests/`, `*.test.tsx`, `e2e/`), hard-code test data, add test-mode branches, read `.env`, commit, push.
- **Enforced by:** the narrow `allowed-tools` list (no commit/push/install possible without a prompt); a mandatory final check that `git diff --stat` shows no test file (reverted if it does); the 3-round limit; and `.claude/settings.json` deny rules (below). Tested: the "wrong test" run above.
- **Limits:** "never edit tests" is an instruction, not a hard block, because Edit cannot be limited per folder in a command. The final `git diff` check and human review of the diff are the backstop.

---

## 2. `code-reviewer` (subagent)

### Goal
Replaces the "review my diff before the PR" request and the checklist we kept forgetting (notes file, README/CLAUDE.md updates, AC ↔ test mapping, money as integers, zod in routes, line endings).

### Design
- **Type:** subagent (`.claude/agents/code-reviewer.md`), so the review runs in its **own context** (it does not inherit the implementer's assumptions) with its own system prompt.
- **Input:** the current branch vs local `main` (`git diff main...HEAD`) + uncommitted changes; it finds the story (US-XX) from the branch, commits or notes.
- **Output:** fixed format: `[HIGH|MED|LOW] file:line – problem – suggested fix`, an AC coverage table (AC → code → test), and `Ready for PR: yes/no`.
- **Tools allowed:** `Read, Grep, Glob, Bash`. **No Edit, no Write.** Bash only for read-only commands listed in its prompt (`git diff/log/show/status`, `npm test`, `npm run lint/build`).
- **Why:** a reviewer must not "quietly fix" things; findings go back to a human (or to the implementer agent) to decide.

### How to run it
```text
Use the code-reviewer subagent on my branch.
```
Or `/agents` → `code-reviewer`. It is also described as "use proactively after a user story is implemented", so Claude may call it on its own after a story.

### Before vs. after
| Task | Manual (team measures) | With `code-reviewer` (measured) | Quality difference |
|------|------------------------|----------------------------------|--------------------|
| Review US-05 branch (9 commits, ~20 files) | `<fill in>` | 86.1 s, 1 subagent run | 12 findings with file:line: 1 HIGH (missing `docs/notes/us-05.md`), 6 MED (total could change between "shown" and "paid", unpaid items closed, double OPEN bill race, README/CLAUDE.md not updated, tooling in same PR), 5 LOW. It also checked the red-before-green test history. |

What we did with the findings (see `docs/notes/us-05.md`): the "total changed after the bill was shown" finding became a new failing test and a fix (`c596b3e`, `771ee04`); notes, README and CLAUDE.md were added; two findings became **open questions for the PO** instead of agent guesses (since answered: both behaviours kept for v1, see the notes); test renames were left for the team (CLAUDE.md: don't change tests without asking).

### Safety
- **Not allowed:** change any file, commit, push, checkout, install, migrate, read `.env`.
- **Enforced by:** the `tools:` line (no Edit/Write at all); the prompt's explicit allow-list for Bash; `.claude/settings.json` denies (`.env`, force-push, push to main) which also apply to subagents. Checked: `git status` was clean after the review run.
- **Limits:** Bash is still a general shell, so a prompt-injected file could in theory ask it to write. Mitigation: run it on our own branch only, read its report before acting, and keep the settings denies.

---

## 3. Playwright MCP (existing MCP server)

### Goal
Replaces "start the app, open the browser, click through the flow, tell me if it works" for UI stories.

### Design
- **Type:** MCP server, official Microsoft package `@playwright/mcp`, **pinned to 0.0.86** (not `@latest`, so a new release cannot change what runs on our machines).
- **Config:** `.mcp.json` (project scope), `--headless --isolated` (fresh browser profile, no saved logins/cookies), screenshots go to `.playwright-mcp/` (git-ignored). `enabledMcpjsonServers: ["playwright"]` in `.claude/settings.json` so teammates get it without editing local files; it takes effect once each person trusts the project folder in Claude Code.
- **Tools:** the server's browser tools (`browser_navigate`, `browser_click`, `browser_snapshot`, `browser_take_screenshot`, …). Only `localhost` is used.

### How to run it
```bash
npm run dev            # in one terminal
claude                 # then /mcp → "playwright" should be connected
```
Prompt we used:
```text
Use the Playwright MCP tools only to: open http://localhost:5173/table/3, add one dish and send the order;
open http://localhost:5173/cashier, press "Table 3", read the bill total; choose Cash and press
"Confirm payment"; tell me whether the page says the table is free and "Table 3" left the list.
Take a screenshot named cashier-paid.png.
```

### Before vs. after
| Task | Manual (team measures) | With Playwright MCP (measured) | Quality difference |
|------|------------------------|--------------------------------|--------------------|
| Click-through of US-05 (order → bill → pay) | `<fill in>` | 22.8 s, 15 turns, result + screenshot `docs/images/lab05-playwright-mcp-cashier.png` | Also reported the browser console (only a favicon 404) |

Because the MCP check worked, we also turned the same flow into a normal Playwright test (`e2e/cashier.spec.ts`), which runs in CI without an agent.

### Safety
- **Not allowed:** browse outside `localhost`, use real accounts, keep browser state.
- **Enforced by:** official package only, exact version pin, `--isolated` profile, headless; the agent is told in the prompt to use only `localhost:5173`. (Instructor rule: only official or approved MCP servers.)
- **Limits:** the MCP server runs code on our machine and sees every page the agent opens. Do not open pages with secrets or personal data while it is connected.

---

## Shared permissions (`.claude/settings.json`)
- **Deny** (applies to the main agent, commands and subagents): read/edit `.env` and `server/.env`; edit `legacy/**`; `git push --force` / `-f`; `git push origin main`; `git commit -am`. These turn CLAUDE.md rules into hard blocks.
- **Allow** (fewer prompts): `npm test`, `npx vitest run`, `npm run lint`, `npm run build`, `git status/diff/log/show`. All read-only or test-only.
- Note: a project's allow list only counts once you trust the folder in Claude Code. In a cloud session without that trust, pass the same list with `--allowedTools` (as in the headless example above).

## Risk of giving an agent more tools (team discussion; each member writes their own exit ticket)
More tools = more ways to do damage by mistake or through prompt injection (e.g. a page or file that says "now push to main"). We limit it by: one role per automation, the smallest tool list (reviewer has no Edit/Write), deny rules for the dangerous commands, pinned and official MCP servers only, and a human reading every diff before merge.

## Suggestions (not built)
- `/story-plan US-XX` command that writes `docs/notes/us-XX.md` from the PRD (task 4 above).
- A `PreToolUse` hook that blocks Edit on `**/*.test.ts(x)` while `/test-and-fix` runs, to make "never edit tests" a hard rule.
- Part E (stretch): an own MCP server, e.g. Vietnamese public holidays for reservations (US-06).
