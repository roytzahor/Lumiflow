# Local preview — see LumiFlow running on your machine

One command starts everything and fills the app with demo data, so you can click through
features (or let Claude open them in the desktop app's preview pane).

## What you need
- Node.js 20+ and Yarn (`corepack enable`)
- Docker running (Docker Desktop or OrbStack)

## Start it

```bash
yarn preview:local          # dev server with hot reload (use this while building features)
yarn preview:local --prod   # production build, closest to what Vercel serves
```

Then open http://localhost:3000 and sign in:

| User | Email | Password |
|------|-------|----------|
| Main demo user (owns the accounts, has ~2 months of spending) | `demo@lumiflow.test` | `lumiflow-demo` |
| Partner (member of the shared account) | `partner@lumiflow.test` | `lumiflow-demo` |

These logins only exist in your local Docker database. They are test values, not real accounts.

## What the script does
1. Creates `.env` from `.env.example` if you don't have one, with a random `NEXTAUTH_SECRET`.
2. Starts Postgres in Docker on port 5433 (`docker-compose.yml`).
3. Runs `prisma migrate deploy` on that local database.
4. Runs `node scripts/seed-demo-data.js --demo-user`: creates the demo couple, a private and a
   shared account, budget settings, ~54 transactions and 3 recurring bills. Safe to re-run: it
   replaces old `[DEMO]` rows instead of piling up duplicates.
5. Starts Next.js on port 3000.

The script always points `DATABASE_URL` at the local Docker database, so it can never migrate or
seed a remote database by accident, even if your `.env` points at Neon.

## Claude desktop preview pane
`.claude/launch.json` tells the Claude desktop app how to start the server (`lumiflow` for dev,
`lumiflow-prod` for a production build). Port 3000 is fixed (`autoPort: false`) because sign-in
and invite links expect `http://localhost:3000`.
Format reference: https://code.claude.com/docs/en/desktop

## Common problems
| Message | Fix |
|---------|-----|
| `Docker is installed but not running` | Open Docker Desktop / OrbStack, wait until it says running. |
| `Port 3000 is already in use` | Another server is running. Find it with `lsof -nP -iTCP:3000 -sTCP:LISTEN` and stop it. |
| Sign-in does nothing right after the page loads | The dev server is still compiling. Wait a few seconds and try again. |
| Want a clean database | `docker compose down -v` (deletes the local database volume), then `yarn preview:local`. |

## Tests
| Command | What it checks | Needs DB? |
|---------|----------------|-----------|
| `yarn test` | Vitest unit tests for `lib/` | No |
| `yarn test:coverage` | Same, plus a coverage report in `coverage/` (open `coverage/index.html`). Fails under 85% lines / 75% branches. | No |
| `bash scripts/cypress-e2e-prod-local.sh` | Full Cypress suite on a production build (the authoritative verdict) | Yes (Docker) |

CI runs two jobs on every PR: `checks` (lint, types, unit tests + coverage, ~2 min) and
`build-e2e` (production build + Cypress, seeded with the same demo users).
