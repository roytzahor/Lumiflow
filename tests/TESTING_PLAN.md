# Lumiflow Test Plan

## Goals
- Prevent regressions in critical user journeys.
- Verify auth + welcome/first-run + invite flows.
- Validate recurring month policy behavior.
- Keep CI fast enough for every PR.

## Test Layers

### 1) Unit tests (Vitest)
- `lib/recurring-utils`
  - month-end policy behavior (`ROLL_TO_LAST_DAY` / `SKIP_MONTH`)
  - next run date calculations
- `lib/invite-utils`
  - token hashing deterministic behavior

### 2) E2E tests (Cypress)
- `auth-onboarding.cy.ts`
  - sign up → `/welcome` → dashboard
  - monthly contribution via Settings (replaces old onboarding income step)
- `invite-popup.cy.ts`
  - owner creates invite link
  - invited user signs up via callback URL
  - invite confirmation popup appears and accept succeeds
- `recurring-short-month.cy.ts`
  - recurring toggle on
  - short-month policy hidden for day 28
  - short-month policy shown for day 30

## CI execution strategy
- Run on PR and push to `main`.
- Order:
  1. install deps
  2. prisma migrate deploy
  3. unit tests
  4. build
  5. e2e tests (start app + Cypress run)
- Use PostgreSQL service in GitHub Actions to keep tests realistic.

## Current setup (2026-12-18)
- `yarn test:coverage` gates `lib/` coverage (85% lines / 75% branches); CI uploads the HTML report.
- CI is split: `checks` (lint, types, unit + coverage) and `build-e2e` (prod build + Cypress).
- Cypress retries a failed test once in `cypress run` only (`retries.runMode: 1`).
- `demo-preview.cy.ts` signs in as the seeded demo couple (`yarn db:seed:demo-user`) via the
  NextAuth API, so the local preview path (`yarn preview:local`) can't silently break.

## Next incremental improvements
- Add API-level integration tests for invite acceptance and account membership.
- Add visual regression snapshots for major screens.
