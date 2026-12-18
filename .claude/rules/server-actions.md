---
paths:
  - "app/actions/**/*.ts"
  - "app/api/**/*.ts"
  - "lib/server/**/*.ts"
---

# Server Actions checklist

Every mutation in `app/actions/<domain>.ts` follows this order (see `app/actions/income.ts` → `addIncomeEntry` for a reference):

1. `'use server';` at the top of the file.
2. `const userId = await requireUserId();` (from `lib/server-user.ts`).
3. Validate input; return `{ success: false, error: '<Hebrew message>' }` on bad input instead of throwing to the client.
4. `await assertUserHasAccount(userId, accountId);` (from `./_shared`) before touching any account-scoped row.
5. Write with `prisma`.
6. `refreshAllViews(userId);` — or `deferRefreshAllViews(userId)` when called during an RSC render.
7. Return `{ success: true }`.

Other rules:
- Reads scope by the user's own account ids (`getUserAccountIds`), never by an id taken from the client alone.
- Dates go through `lib/date-only.ts` / `lib/month-bounds.ts` (UTC-safe).
- Don't change `AccountContributionPlan` math without updating `tests/contribution-ratios.test.ts`.
- Add new actions to the matching domain file; there is no `app/actions.ts` barrel any more.
