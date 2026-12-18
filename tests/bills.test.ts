import { describe, expect, it } from 'vitest';
import { buildBillsOverview, type BillItem } from '@/lib/bills';

const bill = (over: Partial<BillItem>): BillItem => ({
  id: Math.random().toString(36),
  title: 'x',
  category: 'כללי',
  amount: 100,
  dayOfMonth: 1,
  accountId: 'a',
  accountName: 'acc',
  accountType: 'SHARED',
  payerName: null,
  payerIsMe: false,
  ...over,
});

describe('buildBillsOverview', () => {
  it('groups shared first, sorts by day, totals everything', () => {
    const o = buildBillsOverview([
      bill({ title: 'gym', amount: 200, dayOfMonth: 10, accountType: 'PRIVATE' }),
      bill({ title: 'rent', amount: 5000, dayOfMonth: 1 }),
      bill({ title: 'netflix', amount: 50, dayOfMonth: 15 }),
    ]);
    expect(o.total).toBe(5250);
    expect(o.count).toBe(3);
    expect(o.groups.map((g) => g.key)).toEqual(['SHARED', 'PRIVATE']);
    expect(o.groups[0]?.items.map((i) => i.title)).toEqual(['rent', 'netflix']);
    expect(o.groups[0]?.total).toBe(5050);
  });

  it('drops empty groups', () => {
    const o = buildBillsOverview([bill({ accountType: 'PRIVATE' })]);
    expect(o.groups.map((g) => g.key)).toEqual(['PRIVATE']);
  });

  it('totals shared bills per payer', () => {
    const o = buildBillsOverview([
      bill({ amount: 5000, payerName: 'רועי', payerIsMe: true }),
      bill({ amount: 50, payerName: 'נועה' }),
      bill({ amount: 30, payerName: 'נועה' }),
      bill({ amount: 99, payerName: null }),
      bill({ amount: 10, payerName: 'רועי', payerIsMe: true, accountType: 'PRIVATE' }),
    ]);
    expect(o.sharedByPayer).toEqual([
      { name: 'רועי', isMe: true, total: 5000 },
      { name: 'נועה', isMe: false, total: 80 },
    ]);
  });
});
