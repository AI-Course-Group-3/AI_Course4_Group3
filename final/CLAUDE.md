# CLAUDE.md (final/)

## Project
ROMS final: the old ROMS app (`../legacy/`) ported to the course stack with the same UI and business rules. Deviations and guesses: `docs/PORTING.md`. Run steps: `README.md`.

## Tech stack
- Client: React 18 + Vite + TypeScript (non-strict, ported UI), react-router-dom, axios, @stomp/stompjs
- Server: Node.js 22 + Express 4 + TypeScript strict, Prisma + SQLite, zod, ws (STOMP broker), JWT, bcryptjs
- Tests: vitest + supertest (`server/tests/`, own DB `server/prisma/test.db`)

## Commands (run from `final/`)
```bash
npm install
cp .env.example .env     # then set JWT_SECRET
npm run db:deploy        # apply migrations
npm run db:seed          # demo data (PIN 123456)
npm run db:demo-reset    # wipe orders/bills/reservations, load 30 days of demo history
npm run dev              # :3000 API + :5173 client
npm test                 # vitest
npm run typecheck && npm run lint && npm run build
docker compose up -d --build   # one container on :3000 (needs .env)
```
- Ops endpoints: /actuator/health|info|metrics, /swagger-ui.html, /v3/api-docs (built from the routers in `server/src/app.ts` API_MOUNTS; register new routers there).

## Conventions
- Routes in `server/src/routes/` (Express only there); logic in `server/src/services/`; zod schemas in `server/src/schemas/`.
- Keep the old API paths and the `{ success, message, data }` envelope; errors also carry `error`.
- Money is integer VND. Store UTC; compute and show Vietnam time with `lib/time.ts`.
- Never read, print, create or edit `.env`; add new variables to `.env.example`. No secrets in code.
- Do not edit `../legacy/`. Do not add dependencies without asking.
