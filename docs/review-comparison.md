# Review comparison – human vs. AI (Lab 08 Part A)

Session 8, Group 3 (ROMS). Prepared by the coding agent (Claude Code) on 2026-12-09 at Dương Trong's request ("làm cái này", then "tự hoàn thiện hết đi, tự review"). `Templates/Review_Comparison_template.md` is not in this repo, so the structure follows the Lab 08 guide.

> **Who wrote what.** AI findings: `code-reviewer` subagent (two rounds). "Author-side verdict" columns: the author's coding agent, at Dương Trong's request; each verdict is backed by a failing test or a line of code, but it is **not** a human judgement by the team. **TODO (human)** cells need the paired team or our members (the other team's human comments, times, our review of their PR). The agent did not invent any of them.

## 1. Set-up

| | Our PR (reviewed by the other team) | Their PR (reviewed by us) |
|---|---|---|
| Pairing | Group 3 ↔ **TODO (human)**: team given by the instructor | |
| PR | [#22](https://github.com/AI-Course-Group-3/AI_Course4_Group3/pull/22): 4 bug fixes (B1–B4) + #16. Size when given for review: 12 files, +283 / −21 | **TODO (human)**: link |
| Stories | US-01 (AC5), US-02, US-04 (AC2) in `docs/PRD.md` | **TODO (human)** |
| Human reviewers, files each, time | **TODO (human)** (other team) | **TODO (human)** (our members) |
| AI review | `code-reviewer` subagent with the Lab 08 prompt, read-only. Round 1 on the PR: **67 s**, ran `npm test` + `npm run lint` itself. Round 2 on the follow-up commits: **68 s**. Posted as one PR comment ["AI review"](https://github.com/AI-Course-Group-3/AI_Course4_Group3/pull/22#issuecomment-7539060098) | **TODO (human)**: run after your human review, post as one comment "AI review" |

Note on order: the lab says AI review comes *after* the human review. On PR #22 Dương Trong asked the agent to post it before the other team reviewed, so the other team may have seen it. Say so in the class discussion.

## 2. Comments on our PR #22

Categories: `[correctness]` `[security]` `[performance]` `[readability]` `[tests]` `[api-design]` `[ux]` `[docs]`.

| # | Source | Category | File:line | Comment (short) | AI severity | Author-side verdict | Evidence | Fixed in |
|---|--------|----------|-----------|-----------------|------|------|------|------|
| F1 | AI r1 | docs | `README.md:57` | DELETE row says 204 only; 409 undocumented; CLAUDE.md lists only 400/404/500 | medium | **valid, low** | line read | `00c64ec` |
| F2 | AI r1 | docs | `docs/security-report.md:32` | Row 10 still "Later" for the bug the PR fixes; no notes entry | low | **valid, low** | line read | `00c64ec` + `docs/notes/lab-08.md` |
| F3 | AI r1 | tests | `server/tests/menu-items.test.ts:71` | Test named after US-01 AC5 but asserts the opposite; rule not approved by PO | medium | **valid, medium** (business rule, PO decides) | PRD read | `10cff14` (renamed); 409 kept as the default rule |
| F4 | AI r1 | ux | `client/src/pages/OrderTrackingPage.tsx` | With polling, one failed request replaces the order list with an error | medium | **valid, medium** | new test red on old code: "Cooking" gone after a 500 | `ce86726` |
| F5 | AI r1 | correctness | `OrderTrackingPage.tsx` | Overlapping polls; an older answer can overwrite a newer status | low | **valid, low** | new test red on old code: 4 requests instead of 2 | `ce86726`, `9148f59` |
| F6 | AI r1 | correctness | `server/src/services/menu-item-service.ts` | Two DELETEs at once: second gets P2025 → 500 | low | **valid, low** | API test red: `[204, 500]` | `10cff14`, test made deterministic in `da66008` |
| F7 | AI r1 | tests | `OrderTrackingPage.test.tsx` | B2 test does not prove the timer caused the refresh | low | **valid, low** | test read | `ce86726` |
| N1 | AI r2 | correctness | `OrderTrackingPage.tsx:28` | The F5 guard + `fetch` without timeout: one hung request stops all polling, no notice | medium | **valid, medium** (a regression from our own F5 fix) | new test red on previous commit: no notice after a hung request | `3882b3f` |
| N2 | AI r2 | tests | `server/tests/menu-items.test.ts` | The F6 race test depends on timing; could pass without the fix | low | **valid, low** (it was red once, but nothing guarantees it) | read | `da66008` (unit test with mocked Prisma, red without the fix) |
| N3 | AI r2 | tests | `OrderTrackingPage.test.tsx:80` | Commit `ce86726` was a red commit; F5 test fixed afterwards | low | **not valid** | at `ce86726` the file ran 18/18 green; the reused `Response` only broke against the *old* page code | – |
| N4 | AI r2 | docs | `docs/security-report.md:32` | Line reference out of date, F6 not mentioned | low | **valid, low** | line read | `46c631b` |
| H… | Human (other team) | | | **TODO (human)**: one row per GitHub comment, with "also found by AI?" | | **TODO (author team)** | | |

## 3. Numbers

| Metric | Human | AI (round 1) | AI (round 2) |
|--------|-------|----|----|
| Comments | TODO | 7 | 4 (+ a status line for each of F1–F7: all "resolved") |
| By category | TODO | correctness 2, tests 2, docs 2, ux 1 | correctness 1, tests 2, docs 1 |
| Security / performance / readability / api-design | TODO | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 |
| Valid (author-side) | TODO | **7 / 7** | **3 / 4** |
| Medium / low (author-side; no high) | TODO | 2 / 5 | 1 / 2 (+1 invalid) |
| Reproduced with a failing test | – | 4 (F4, F5, F6, F7 strengthened) | 2 (N1, N2) |
| Time | TODO min | 67 s | 68 s |
| Only this side found it | TODO | TODO (after human data) | |

Totals for AI: **11 comments, 10 valid (91 %), 0 high, 3 medium.** 6 bugs or test gaps were proven by a test that failed before the fix. The one wrong finding (N3) was a confident claim about git history that the reviewer did not check by running the tests at that commit.

## 4. Examples

- **Best AI comment:** N1. It found that our own fix for F5 (skip a poll while one is running) creates a new failure: one hung request stops polling for good, with no notice. Specific line, why it matters (US-04 AC2), a concrete fix and a test to add.
- **AI comment that was wrong:** N3, "ce86726 is a red commit". Running the tests at that commit shows 18/18 green.
- **AI found a business-rule question but could not answer it:** F3 (409 vs soft delete for an ordered dish). Settled by a person: 409 is the default, decided 2026-12-09 by Dương Trong ("làm và merge") as the default; the PO can switch to soft delete later.
- **Human found, AI missed:** TODO (human).
- **AI found, human missed:** TODO (human); candidates F4/N1 (timing on a bad network).

## 5. Our review of the other team's PR

TODO (human): link, our human comments (categorised, with time), then the AI review comment, then their team's valid/severity judgement copied here.

## 6. Heuristics for trusting AI review (from the data above)

Drafted from 11 AI findings on PR #22 and 4 test-first bug fixes. **The team keeps 3–5 and changes them once the human-review data is in.**

1. **Trust AI review for "the repo no longer agrees with itself".** 3 of 11 findings (F1, F2, N4) were docs and records that the code change made out of date. All 3 were valid and cheap to check.
2. **Turn every correctness finding into a failing test before fixing it.** 6 findings were proven this way (F4–F7, N1, N2). The test also showed one finding to be wrong (N3), and that check took one command.
3. **Run the AI review again after fixing its findings.** Round 2 found a medium regression (N1) caused by our own fix for round 1 (F5). The same agent wrote the fix and its test, so they shared the blind spot.
4. **Don't trust AI claims about history or process without checking.** The only invalid finding (N3) was about a past commit, stated with "high confidence", and was not checked by running the tests.
5. **AI can point at a business-rule conflict, but only the PO can settle it, and "0 security findings" is not proof of safety.** F3 (409 vs soft delete) needed a person's decision. Both rounds reported 0 security findings, but every staff endpoint is still open (US-07); the reviewer only saw the diff.

## 7. Follow-up commits on PR #22

`ce86726`, `10cff14`, `00c64ec`, `9148f59` (round 1) and `3882b3f`, `da66008`, `46c631b` (round 2). After round 2: 15 test files, **87 tests** pass; lint and build pass. TODO (human): commits that answer the other team's comments.
