#!/usr/bin/env bash
# One command to see LumiFlow running locally with demo data:
#
#   yarn preview:local          # dev server with hot reload (default)
#   yarn preview:local --prod   # production build + next start (closest to Vercel)
#
# What it does, in order:
#   1. Creates .env from .env.example if it is missing (with a random NEXTAUTH_SECRET).
#   2. Starts Postgres in Docker (docker-compose.yml, port 5433).
#   3. Applies Prisma migrations to that local database.
#   4. Seeds a demo couple: demo@lumiflow.test and partner@lumiflow.test (password: lumiflow-demo).
#   5. Starts the app on http://localhost:3000.
#
# Safety: DATABASE_URL and DIRECT_URL are forced to the local Docker database, so this script
# can never migrate or seed a remote (Neon) database, even if .env points at one.
# Docs: docs/LOCAL_PREVIEW.md
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

MODE="dev"
if [[ "${1:-}" == "--prod" ]]; then MODE="prod"; fi
PORT=3000

LOCAL_DB_URL='postgresql://lumiflow:lumiflow@127.0.0.1:5433/lumiflow?schema=public'
export DATABASE_URL="$LOCAL_DB_URL"
export DIRECT_URL="$LOCAL_DB_URL"
export NEXTAUTH_URL="http://localhost:${PORT}"
export NEXT_PUBLIC_APP_URL="http://localhost:${PORT}"

step() { printf '\n==> %s\n' "$1"; }
fail() { printf '\n[local-preview] %s\n' "$1" >&2; exit 1; }

step "Checking tools"
command -v node >/dev/null || fail "Node.js is not installed. Install Node 20+ (https://nodejs.org)."
command -v yarn >/dev/null || fail "Yarn is not installed. Run: corepack enable"
command -v docker >/dev/null || fail "Docker is not installed. Install Docker Desktop or OrbStack."
docker info >/dev/null 2>&1 || fail "Docker is installed but not running. Start Docker Desktop / OrbStack and try again."

if [[ ! -f .env ]]; then
  step "Creating .env from .env.example"
  cp .env.example .env
  SECRET="$(openssl rand -base64 32 2>/dev/null || node -e "console.log(require('crypto').randomBytes(32).toString('base64'))")"
  # Use a separator that never appears in base64 output.
  sed -i.bak "s|^NEXTAUTH_SECRET=.*|NEXTAUTH_SECRET=\"${SECRET}\"|" .env && rm -f .env.bak
fi

if [[ ! -d node_modules ]]; then
  step "Installing dependencies"
  yarn install --frozen-lockfile
fi

if lsof -nP -iTCP:${PORT} -sTCP:LISTEN >/dev/null 2>&1; then
  fail "Port ${PORT} is already in use. Stop the other server first (lsof -nP -iTCP:${PORT} -sTCP:LISTEN)."
fi

step "Starting local Postgres (docker compose, port 5433)"
docker compose up -d postgres
./node_modules/.bin/wait-on "tcp:127.0.0.1:5433" -t 120000

step "Applying database migrations"
yarn -s prisma generate
yarn -s prisma migrate deploy

step "Seeding demo data"
node scripts/seed-demo-data.js --demo-user

if [[ "$MODE" == "prod" ]]; then
  step "Building for production"
  yarn build
  step "Starting production server on http://localhost:${PORT}"
  exec yarn -s next start -p "${PORT}"
else
  step "Starting dev server on http://localhost:${PORT}"
  exec yarn -s next dev -p "${PORT}"
fi
