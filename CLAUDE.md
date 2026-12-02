# CLAUDE.md

## Project
ROMS (Restaurant Ordering Management System) – a web app where restaurant guests order from their table by QR code, and kitchen, waiter, cashier and manager run the order flow. Full spec: `docs/PRD.md` (stories US-01..US-05). The old Spring Boot + React JS version lives in `legacy/` for reference only: do not edit or build it.

## Tech stack
- Frontend: React 18 + Vite + TypeScript (`client/`), plain `fetch`, no router library: `client/src/App.tsx` picks the page from `window.location.pathname`
- Backend: Node.js 22 + Express 4 + TypeScript (`server/`)
- Database: Prisma ORM + SQLite (`server/prisma/schema.prisma`, file `server/prisma/dev.db`); PostgreSQL in Session 9
- Validation: zod (`server/src/schemas/`)
- Monorepo: npm workspaces `client` and `server`
- Tests: not set up yet (Session 4). Do not invent a test command.

## Commands (run from the repo root)
```bash
cp .env.example .env              # first time only
npm install                       # install all workspaces
npm run db:migrate -- --name <n>  # prisma migrate dev (creates/applies migration)
npm run db:seed                   # seed categories and sample menu items
npm run dev                       # server http://localhost:3000 + client http://localhost:5173
npm run dev -w server             # server only
npm run dev -w client             # client only
npm run build                     # tsc + vite build
npm run lint                      # ESLint
```

## Project structure
- `server/src/routes/` – one router per resource (Express objects stay here)
- `server/src/services/` – business logic and Prisma calls (no Express objects)
- `server/src/schemas/` – zod schemas
- `server/src/middleware/`, `server/src/lib/` – error handler, Prisma client, env loading
- `server/prisma/` – `schema.prisma`, `seed.ts`, `migrations/`
- `client/src/pages/` – one file per page (`/` menu management, `/table/:n` guest menu, `/table/:n/orders` tracking, `/kitchen` kitchen screen); `client/src/api/` – fetch helpers for `/api/*`
- `docs/notes/us-XX.md` – approved plan and progress notes for each story
- `docs/` – PRD, problem statement; `docs/design/` – old diagrams; `docs/legacy/` – old docs
- `legacy/` – old implementation, read-only reference

## Conventions
- TypeScript strict mode; no `any` unless a comment explains why.
- REST under `/api/<plural-kebab-case>`, e.g. `/api/menu-items`.
- Validate every request body and id parameter with zod in the route layer.
- Errors are `{ "error": "<message>" }` with the right status: 400 invalid input, 404 not found, 500 unexpected.
- Prices are integer VND, never floats.
- Files in kebab-case; React components in PascalCase.
- The client calls `/api/...` only (Vite proxies to port 3000); never hard-code `http://localhost:3000`.

## Workflow rules for the agent
- For any change bigger than one file: propose a plan and the list of files first, then wait for approval.
- Only implement what is asked. List suggestions separately.
- Do not add npm dependencies without asking first and explaining why.
- Never commit directly to `main`; work on a feature branch and open a PR. Never run `git push --force`.
- Never read, print, create or edit `.env`; add new variables to `.env.example`.
- If something is unclear in the PRD, ask instead of guessing.
- Update this file when commands or structure change.
- Implement one plan step at a time; stop after each step and say how to verify it. Save the approved plan and progress in `docs/notes/us-XX.md`. (Lab 03)
- Stage with `git add -A` (not `git commit -am`) so new files such as migrations are included; check `git status` after each commit. (Lab 03)
- Keep each file's existing line endings (the repo stores LF; Windows checkouts may show CRLF). A diff that rewrites every line of a file is a mistake: revert it and redo the edit. (Lab 03)
- Do not refactor files the current story does not need; list the idea under suggestions instead. (Lab 03)
- Empty query parameters mean "no filter", not "match nothing". (Lab 03)

## Security rules (added in Session 7)
- Not defined yet.
