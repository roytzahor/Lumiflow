# Couple Redesign — plan (started 2026-12-18)

Goal: the easiest way for two partners to track **personal and shared** expenses, both
**monthly fixed** bills and **one-time** purchases.

## Problems found in the current app
- Home screen has ~10 cards; the question couples care about ("who owes whom?") isn't answered.
- Adding an expense = pick an "account" from a dropdown + scroll a long form.
- The app always assumes the person typing paid; there was no "who paid".
- Recurring bills created by the cron had no payer at all.

## Plan (one PR each)
1. **Smart + voice Quick Add** ✅
   - One line, typed or spoken (Web Speech API, `he-IL`): `סופר 240 משותף`,
     `נטפליקס 50 כל חודש`, `מקרר 4800 ב-12 תשלומים`, `פיצה 90 נועה שילמה`.
     Parser: `lib/expense-parser.ts` (unit-tested).
   - Big chips instead of dropdowns: **של מי** (account) · **מי שילם** (shared accounts) ·
     **כמה פעמים** (חד-פעמי / כל חודש / תשלומים).
   - Remembers the last account used.
   - `RecurringTransaction.paidByUserId` so monthly bills keep their payer.
2. **Calmer home** ✅ — lead with: spent this month (mine / shared), fixed vs one-time, and a
   "between us" balance with a "we settled" action. Secondary cards move down / to Insights.
3. **Fixed bills screen** ✅ (`/bills`, mobile tab "קבועות") — every monthly bill, who pays it, and the monthly total.

## Notes
- Voice support: Chrome and Safari (iOS 14.5+) per https://caniuse.com/speech-recognition.
  The mic button hides when unsupported; typing still works.
- Attribution math (`AccountContributionPlan` ratios) is unchanged. "Who paid" only sets
  `paidByUserId` / `attributedToUserId` (as if the partner had entered it themselves).
