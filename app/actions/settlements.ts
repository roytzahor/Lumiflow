'use server';

import { prisma } from '@/lib/prisma';
import { requireUserId } from '@/lib/server-user';
import { assertUserHasAccount, logActionMetric, refreshAllViews } from './_shared';

/**
 * "We settled": record that `fromUserId` paid `toUserId` to even out a shared account.
 * The caller must be one of the two people; both must be members of the account.
 */
export async function recordSettlement(input: {
  accountId: string;
  fromUserId: string;
  toUserId: string;
  amount: number;
}) {
  try {
    const userId = await requireUserId();
    await assertUserHasAccount(userId, input.accountId);

    const amount = Math.round(Number(input.amount) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0) return { success: false, error: 'Invalid amount' };
    if (input.fromUserId === input.toUserId) return { success: false, error: 'Invalid members' };
    if (userId !== input.fromUserId && userId !== input.toUserId) return { success: false, error: 'Forbidden' };

    const memberCount = await prisma.accountMember.count({
      where: { accountId: input.accountId, userId: { in: [input.fromUserId, input.toUserId] } },
    });
    if (memberCount !== 2) return { success: false, error: 'Forbidden' };

    await prisma.settlement.create({
      data: {
        accountId: input.accountId,
        fromUserId: input.fromUserId,
        toUserId: input.toUserId,
        amount,
        createdById: userId,
      },
    });
    await logActionMetric('settlement_recorded', userId, { accountId: input.accountId });
    refreshAllViews(userId);
    return { success: true };
  } catch {
    return { success: false, error: 'Failed to record settlement' };
  }
}
