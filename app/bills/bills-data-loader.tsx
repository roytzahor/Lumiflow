import { getAccounts } from "@/app/actions/accounts";
import { getCategories } from "@/app/actions/categories";
import BillsView from "@/components/BillsView";
import type { BillItem } from "@/lib/bills";
import { fetchActiveRecurringForAccounts } from "@/lib/server/recurring-query";
import { getUserAccountIds, requireUserId } from "@/lib/server-user";

export default async function BillsDataLoader() {
    const userId = await requireUserId();
    const accountIds = await getUserAccountIds(userId);
    const [rows, accounts, categories] = await Promise.all([
        fetchActiveRecurringForAccounts(accountIds),
        getAccounts(),
        getCategories(),
    ]);

    const payerById = new Map(
        accounts.flatMap((a) => a.payers ?? []).map((p) => [p.userId, p] as const)
    );

    const items: BillItem[] = rows.map((r) => {
        const payer = r.paidByUserId ? payerById.get(r.paidByUserId) : undefined;
        return {
            id: r.id,
            title: r.description?.trim() || r.category,
            category: r.category,
            amount: r.amount,
            dayOfMonth: r.dayOfMonth,
            accountId: r.account.id,
            accountName: r.account.name,
            accountType: r.account.type,
            payerName: payer ? payer.name : null,
            payerIsMe: payer?.isMe ?? false,
        };
    });

    return <BillsView items={items} recurringRows={rows} accounts={accounts} categories={categories} />;
}
