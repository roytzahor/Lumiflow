"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import { ChevronLeft, Plus } from "lucide-react";
import AppNav from "@/components/AppNav";
import Money from "@/components/ui/Money";
import { buildBillsOverview, type BillItem } from "@/lib/bills";
import { buildQuickAddHref } from "@/lib/nav-links";
import type { AccountSummary, Category, RecurringWithAccount } from "@/lib/types";

const RecurringEditSheet = dynamic(() => import("./RecurringEditSheet"), { ssr: false });

type Props = {
    items: BillItem[];
    recurringRows: RecurringWithAccount[];
    accounts: AccountSummary[];
    categories: Category[];
};

function categoryIcon(categories: Category[], name: string): string {
    return categories.find((c) => c.name === name)?.icon ?? "🔄";
}

/** "קבועות": every monthly bill in one calm list — what, how much, which day, who pays. */
export default function BillsView({ items, recurringRows, accounts, categories }: Props) {
    const reduceMotion = useReducedMotion();
    const overview = useMemo(() => buildBillsOverview(items), [items]);
    const [editing, setEditing] = useState<RecurringWithAccount | null>(null);

    return (
        <div className="w-full max-w-md lg:max-w-2xl mx-auto px-5 pt-8 lg:pt-10">
            <header className="mb-5 flex items-end justify-between gap-3">
                <div className="min-w-0">
                    <h1 className="text-3xl font-bold tracking-tight text-ios-text dark:text-ios-dark-text text-balance">
                        הוצאות קבועות
                    </h1>
                    <p className="mt-0.5 text-sm text-ios-subtle dark:text-ios-dark-subtle">
                        מה יוצא כל חודש, באיזה יום ומי משלם
                    </p>
                </div>
                <Link
                    href={buildQuickAddHref({}, true)}
                    data-testid="bills-add"
                    aria-label="הוספת הוצאה קבועה"
                    className="shrink-0 h-11 w-11 rounded-full bg-ios-blue text-white flex items-center justify-center shadow-card active:scale-[0.96] transition-transform"
                >
                    <Plus className="h-5 w-5" strokeWidth={2.6} aria-hidden="true" />
                </Link>
            </header>

            <motion.section
                initial={reduceMotion ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ type: "spring", bounce: 0, duration: 0.4 }}
                data-testid="bills-summary"
                className="bg-ios-card dark:bg-ios-dark-card rounded-3xl p-5 shadow-card mb-4"
            >
                <p className="text-sm font-semibold text-ios-subtle dark:text-ios-dark-subtle">בכל חודש</p>
                <p className="mt-1 text-4xl font-bold tracking-tight text-ios-text dark:text-ios-dark-text">
                    <Money amount={overview.total} signed={false} />
                </p>
                <p className="mt-0.5 text-xs text-ios-subtle dark:text-ios-dark-subtle tabular-nums">
                    {overview.count} הוצאות קבועות
                </p>
                {overview.groups.length > 0 && (
                    <div className="mt-4 grid grid-cols-2 gap-2">
                        {overview.groups.map((g) => (
                            <div key={g.key} className="rounded-2xl bg-ios-gray-6 dark:bg-ios-dark-fill px-3 py-2.5">
                                <p className="text-xs text-ios-subtle dark:text-ios-dark-subtle">{g.title}</p>
                                <p className="text-lg font-bold text-ios-text dark:text-ios-dark-text">
                                    <Money amount={g.total} signed={false} />
                                </p>
                            </div>
                        ))}
                    </div>
                )}
                {overview.sharedByPayer.length > 0 && (
                    <p className="mt-3 text-xs text-ios-subtle dark:text-ios-dark-subtle text-pretty">
                        מהמשותפות:{" "}
                        {overview.sharedByPayer.map((p, i) => (
                            <span key={`${p.name}-${i}`}>
                                {i > 0 && " · "}
                                {p.isMe ? "את/ה" : p.name} <Money amount={p.total} signed={false} className="font-semibold" />
                            </span>
                        ))}
                    </p>
                )}
            </motion.section>

            {overview.count === 0 ? (
                <section className="bg-ios-card dark:bg-ios-dark-card rounded-3xl p-6 shadow-card text-center" data-testid="bills-empty">
                    <p className="text-3xl" aria-hidden="true">🗓️</p>
                    <h2 className="mt-2 text-lg font-bold text-ios-text dark:text-ios-dark-text text-balance">עוד אין הוצאות קבועות</h2>
                    <p className="mt-1 text-sm text-ios-subtle dark:text-ios-dark-subtle text-pretty">
                        שכר דירה, חשמל, נטפליקס, חדר כושר… הוסיפו פעם אחת והן יירשמו לבד כל חודש.
                    </p>
                    <Link
                        href={buildQuickAddHref({}, true)}
                        className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-ios-blue px-5 text-sm font-bold text-white active:scale-[0.96] transition-transform"
                    >
                        הוספת הוצאה קבועה
                    </Link>
                </section>
            ) : (
                <div className="space-y-4">
                    {overview.groups.map((g) => (
                        <section key={g.key} aria-labelledby={`bills-${g.key}`} data-testid={`bills-group-${g.key}`}>
                            <div className="mb-2 flex items-baseline justify-between px-1">
                                <h2 id={`bills-${g.key}`} className="text-sm font-semibold text-ios-subtle dark:text-ios-dark-subtle">
                                    {g.title}
                                </h2>
                                <Money amount={g.total} signed={false} className="text-sm font-semibold text-ios-subtle dark:text-ios-dark-subtle" />
                            </div>
                            <div className="bg-ios-card dark:bg-ios-dark-card rounded-3xl shadow-card overflow-hidden divide-y divide-ios-gray-5/70 dark:divide-white/10">
                                {g.items.map((item) => {
                                    const row = recurringRows.find((r) => r.id === item.id) ?? null;
                                    return (
                                        <button
                                            key={item.id}
                                            type="button"
                                            data-testid={`bill-row-${item.id}`}
                                            onClick={() => setEditing(row)}
                                            className="w-full min-h-[60px] flex items-center gap-3 px-4 py-3 text-start active:bg-ios-gray-6 dark:active:bg-ios-dark-fill transition-colors"
                                        >
                                            <div className="h-10 w-10 shrink-0 rounded-xl bg-ios-gray-6 dark:bg-ios-dark-fill flex items-center justify-center text-lg" aria-hidden="true">
                                                {categoryIcon(categories, item.category)}
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <p className="truncate text-[15px] font-semibold text-ios-text dark:text-ios-dark-text">{item.title}</p>
                                                <p className="truncate text-xs text-ios-subtle dark:text-ios-dark-subtle tabular-nums">
                                                    ב-{item.dayOfMonth} לחודש
                                                    {item.accountType === "SHARED" && item.payerName
                                                        ? ` · משלם/ת: ${item.payerIsMe ? "את/ה" : item.payerName}`
                                                        : ""}
                                                </p>
                                            </div>
                                            <Money amount={item.amount} signed={false} className="shrink-0 text-[15px] font-bold text-ios-text dark:text-ios-dark-text" />
                                            <ChevronLeft className="h-4 w-4 shrink-0 text-ios-gray-3 dark:text-ios-dark-subtle/60" aria-hidden="true" />
                                        </button>
                                    );
                                })}
                            </div>
                        </section>
                    ))}
                </div>
            )}

            <RecurringEditSheet
                isOpen={editing !== null}
                recurring={editing}
                onClose={() => setEditing(null)}
                accounts={accounts}
                categories={categories}
            />
            <AppNav />
        </div>
    );
}
