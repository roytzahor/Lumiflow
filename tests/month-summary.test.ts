import { describe, expect, it } from 'vitest';
import { computeMonthSummary } from '@/lib/month-summary';

describe('computeMonthSummary', () => {
  it('splits fixed vs one-time and mine vs shared', () => {
    const s = computeMonthSummary([
      { amount: 5000, isRecurring: true, account: { type: 'SHARED' } },
      { amount: 400, installmentGroupId: 'g1', account: { type: 'PRIVATE' } },
      { amount: 90, account: { type: 'SHARED' } },
      { amount: 30, account: { type: 'PRIVATE' } },
    ]);
    expect(s).toEqual({ total: 5520, fixed: 5400, oneTime: 120, mine: 430, shared: 5090, count: 4 });
  });

  it('is all zeros for an empty month and skips non-positive rows', () => {
    expect(computeMonthSummary([{ amount: 0, account: { type: 'PRIVATE' } }])).toEqual({
      total: 0, fixed: 0, oneTime: 0, mine: 0, shared: 0, count: 0,
    });
  });
});
