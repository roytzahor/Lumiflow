/**
 * Headline numbers for the home screen: this month's spending split into fixed vs one-time
 * and mine vs shared. Pure + unit-tested (tests/month-summary.test.ts).
 */

export type MonthSummaryRow = {
  amount: number;
  isRecurring?: boolean;
  installmentGroupId?: string | null;
  account: { type: 'PRIVATE' | 'SHARED' };
};

export type MonthSummary = {
  total: number;
  /** Monthly bills + installment payments: money that's committed every month. */
  fixed: number;
  oneTime: number;
  mine: number;
  shared: number;
  count: number;
};

export function computeMonthSummary(rows: MonthSummaryRow[]): MonthSummary {
  const out: MonthSummary = { total: 0, fixed: 0, oneTime: 0, mine: 0, shared: 0, count: 0 };
  for (const row of rows) {
    if (!(row.amount > 0)) continue;
    out.total += row.amount;
    out.count += 1;
    if (row.isRecurring || row.installmentGroupId) out.fixed += row.amount;
    else out.oneTime += row.amount;
    if (row.account.type === 'SHARED') out.shared += row.amount;
    else out.mine += row.amount;
  }
  return out;
}
