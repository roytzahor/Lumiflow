/**
 * Fixed-bills screen model: every active monthly bill, grouped shared vs personal.
 * Pure + unit-tested (tests/bills.test.ts).
 */

export type BillItem = {
  id: string;
  title: string;
  category: string;
  amount: number;
  dayOfMonth: number;
  accountId: string;
  accountName: string;
  accountType: 'PRIVATE' | 'SHARED';
  /** Who pays it each month; null = not recorded. */
  payerName: string | null;
  payerIsMe: boolean;
};

export type BillGroup = { key: 'SHARED' | 'PRIVATE'; title: string; total: number; items: BillItem[] };

export type BillsOverview = {
  total: number;
  count: number;
  groups: BillGroup[];
  /** Per payer monthly total, only for shared bills with a known payer. */
  sharedByPayer: Array<{ name: string; isMe: boolean; total: number }>;
};

export function buildBillsOverview(items: BillItem[]): BillsOverview {
  const byDay = [...items].sort((a, b) => a.dayOfMonth - b.dayOfMonth || b.amount - a.amount);
  const groups: BillGroup[] = [
    { key: 'SHARED', title: 'משותפות', total: 0, items: [] },
    { key: 'PRIVATE', title: 'אישיות', total: 0, items: [] },
  ];
  const payerTotals = new Map<string, { name: string; isMe: boolean; total: number }>();

  for (const item of byDay) {
    const group = item.accountType === 'SHARED' ? groups[0] : groups[1];
    if (!group) continue;
    group.items.push(item);
    group.total += item.amount;
    if (item.accountType === 'SHARED' && item.payerName) {
      const key = `${item.payerIsMe ? 'me' : 'other'}:${item.payerName}`;
      const row = payerTotals.get(key) ?? { name: item.payerName, isMe: item.payerIsMe, total: 0 };
      row.total += item.amount;
      payerTotals.set(key, row);
    }
  }

  return {
    total: items.reduce((s, i) => s + i.amount, 0),
    count: items.length,
    groups: groups.filter((g) => g.items.length > 0),
    sharedByPayer: Array.from(payerTotals.values()).sort((a, b) => b.total - a.total),
  };
}
