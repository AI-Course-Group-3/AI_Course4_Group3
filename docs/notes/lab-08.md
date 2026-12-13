# Lab 08 – Code Review & Debugging with AI

Guide: "Lab08_Code_Review_and_Debugging" (Session 8). Work done by the coding agent on 2026-12-09 at Dương Trong's request ("làm cái này", then "tự hoàn thiện hết đi, tự review"). PR: [#22](https://github.com/AI-Course-Group-3/AI_Course4_Group3/pull/22).

## Plan and progress
- [x] Part A. PR for the paired team: #22, 4 real bugs + #16 (12 files, +283 / −21 when opened).
- [x] Part A. AI review with the lab prompt (`code-reviewer` subagent), posted as one PR comment "AI review"; 7 findings, all fixed test-first; round 2 on the fixes: 4 findings, 3 fixed, 1 not valid (N3).
- [ ] Part A. Human review by the paired team on #22, our human + AI review of their PR, author-team judgement of their comments. *Human-only.*
- [x] Part B. Real ROMS bugs B1–B4 debugged with reproduce → isolate → hypothesise → fix → regression: `docs/bug-hunt.md`.
- [ ] Part B. Instructor's bug-hunt app (5 seeded bugs, not in this repo). *Human-only, in class.*
- [x] Part C. Heuristics from the AI data in `docs/review-comparison.md` §6; the team adjusts them after the human data.
- [x] Ordered dish → **409 "mark it sold out"** is the default rule, decided 2026-12-09 by Dương Trong ("làm và merge") as the default; the PO can switch to soft delete later (a `deletedAt` column + migration, so US-01 AC5 holds for ordered dishes too).
- [ ] Exit tickets: one personal rule per member. *Human-only.*

## How to verify
- `npm test` → 15 files, 87 tests pass. Red-before-fix evidence is in the Lab 08 submission zip (`evidence/`).
- Manual: order a dish on `/table/3`, delete it on `/` → "…Mark it sold out instead."; open `/table/3/orders`, move the item to SERVED on `/kitchen` and `/waiter` → "Served" within 5 s; stop the server for 10 s → orders stay, "Could not refresh…" shows; open `/table/abc` → "Page not found".
