/**
 * "Between us" math for shared accounts: who paid more than their fair share, and how to
 * settle it with the fewest transfers. Pure + unit-tested (tests/settle-up.test.ts).
 *
 * Fair share follows the same rule as the rest of the app's attribution: each member's
 * `AccountContributionPlan` ratio, or an equal split when nobody has pledged anything.
 */

export type SettleMember = { userId: string; monthlyAmount: number };
export type SettleExpense = { amount: number; paidByUserId: string | null };
export type SettlePayment = { fromUserId: string; toUserId: string; amount: number };
export type SettleTransfer = { fromUserId: string; toUserId: string; amount: number };

const EPSILON = 0.005;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Each member's share ratio (sums to 1). Equal split when no member has a positive plan. */
export function computeShareRatios(members: SettleMember[]): Map<string, number> {
  const ratios = new Map<string, number>();
  if (members.length === 0) return ratios;
  const total = members.reduce((sum, m) => sum + Math.max(0, m.monthlyAmount), 0);
  for (const m of members) {
    ratios.set(m.userId, total > 0 ? Math.max(0, m.monthlyAmount) / total : 1 / members.length);
  }
  return ratios;
}

/**
 * Net position per member. Positive = the others owe them; negative = they owe.
 * Expenses with no payer (or a payer who left the account) are treated as paid from a common
 * pot and don't move anyone's balance. Settle-up payments move money from `from` to `to`.
 */
export function computeNetBalances(
  members: SettleMember[],
  expenses: SettleExpense[],
  payments: SettlePayment[] = []
): Map<string, number> {
  const ratios = computeShareRatios(members);
  const net = new Map<string, number>(members.map((m) => [m.userId, 0]));

  for (const e of expenses) {
    if (!e.paidByUserId || !net.has(e.paidByUserId) || !(e.amount > 0)) continue;
    net.set(e.paidByUserId, (net.get(e.paidByUserId) ?? 0) + e.amount);
    ratios.forEach((ratio, userId) => {
      net.set(userId, (net.get(userId) ?? 0) - e.amount * ratio);
    });
  }

  for (const p of payments) {
    if (!net.has(p.fromUserId) || !net.has(p.toUserId) || !(p.amount > 0)) continue;
    net.set(p.fromUserId, (net.get(p.fromUserId) ?? 0) + p.amount);
    net.set(p.toUserId, (net.get(p.toUserId) ?? 0) - p.amount);
  }

  net.forEach((value, userId) => net.set(userId, round2(value)));
  return net;
}

/** Fewest transfers that zero everyone out (greedy: biggest debtor pays biggest creditor). */
export function suggestTransfers(net: Map<string, number>): SettleTransfer[] {
  const entries = Array.from(net.entries());
  const debtors = entries.filter(([, v]) => v < -EPSILON).map(([id, v]) => ({ id, left: -v }));
  const creditors = entries.filter(([, v]) => v > EPSILON).map(([id, v]) => ({ id, left: v }));
  debtors.sort((a, b) => b.left - a.left);
  creditors.sort((a, b) => b.left - a.left);

  const transfers: SettleTransfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const d = debtors[i];
    const c = creditors[j];
    if (!d || !c) break;
    const amount = round2(Math.min(d.left, c.left));
    if (amount > EPSILON) transfers.push({ fromUserId: d.id, toUserId: c.id, amount });
    d.left -= amount;
    c.left -= amount;
    if (d.left <= EPSILON) i += 1;
    if (c.left <= EPSILON) j += 1;
  }
  return transfers;
}
