import { prisma } from '@/lib/prisma';
import { computeNetBalances, suggestTransfers } from '@/lib/settle-up';
import type { CoupleBalance } from '@/lib/types';

function displayName(user: { name: string | null; email: string }): string {
  return user.name?.trim() || user.email.split('@')[0] || user.email;
}

/**
 * "Between us" balances for every shared account (2+ members) the user belongs to.
 * All-time up to today: every expense with a known payer, minus settle-up payments.
 */
export async function loadCoupleBalances(userId: string): Promise<CoupleBalance[]> {
  const accounts = await prisma.account.findMany({
    where: { type: 'SHARED', isArchived: false, members: { some: { userId } } },
    orderBy: { name: 'asc' },
    select: {
      id: true,
      name: true,
      members: {
        orderBy: { createdAt: 'asc' },
        select: { userId: true, user: { select: { name: true, email: true } } },
      },
      contributionPlans: { select: { userId: true, monthlyAmount: true } },
    },
  });
  const coupleAccounts = accounts.filter((a) => a.members.length >= 2);
  if (coupleAccounts.length === 0) return [];

  const accountIds = coupleAccounts.map((a) => a.id);
  const [expenseSums, settlements] = await Promise.all([
    prisma.transaction.groupBy({
      by: ['accountId', 'paidByUserId'],
      // Up to now only: installment plans create every future month's row up front.
      where: { accountId: { in: accountIds }, paidByUserId: { not: null }, date: { lte: new Date() } },
      _sum: { amount: true },
    }),
    prisma.settlement.findMany({
      where: { accountId: { in: accountIds } },
      orderBy: { date: 'desc' },
      select: { accountId: true, fromUserId: true, toUserId: true, amount: true, date: true },
    }),
  ]);

  return coupleAccounts.map((account) => {
    const planByUser = new Map(account.contributionPlans.map((p) => [p.userId, p.monthlyAmount]));
    const members = account.members.map((m) => ({ userId: m.userId, monthlyAmount: planByUser.get(m.userId) ?? 0 }));
    const names = new Map(account.members.map((m) => [m.userId, displayName(m.user)]));
    const accountSettlements = settlements.filter((s) => s.accountId === account.id);

    const net = computeNetBalances(
      members,
      expenseSums
        .filter((row) => row.accountId === account.id)
        .map((row) => ({ amount: row._sum.amount ?? 0, paidByUserId: row.paidByUserId })),
      accountSettlements
    );

    return {
      accountId: account.id,
      accountName: account.name,
      members: account.members.map((m) => ({
        userId: m.userId,
        name: names.get(m.userId) ?? '',
        isMe: m.userId === userId,
        net: net.get(m.userId) ?? 0,
      })),
      transfers: suggestTransfers(net).map((t) => ({
        ...t,
        fromName: names.get(t.fromUserId) ?? '',
        toName: names.get(t.toUserId) ?? '',
      })),
      lastSettledAt: accountSettlements[0]?.date.toISOString() ?? null,
    };
  });
}
