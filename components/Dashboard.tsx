"use client";

import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { motion, AnimatePresence, useReducedMotion, useScroll, useMotionValueEvent } from "framer-motion";
import dynamic from "next/dynamic";
import { formatUtcMonthYear, getHourInTimezone } from "@/lib/formatters";
import Money from "@/components/ui/Money";
import LockedTeaser from "@/components/ui/LockedTeaser";
import {
    updateDashboardRecurringSectionExpanded,
    updateDashboardSavingsSectionExpanded,
    updateDashboardSpendingSectionExpanded,
} from "@/app/actions/settings";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, ChevronLeft, Lock, Sparkles } from "lucide-react";
import InfoHint from "@/components/InfoHint";

const QuickAddSheet = dynamic(() => import("./QuickAddSheet"), { ssr: false });
const WelcomeTour = dynamic(() => import("./WelcomeTour"), { ssr: false });
const RecurringEditSheet = dynamic(() => import("./RecurringEditSheet"), { ssr: false });
const SavingsAllocationSheet = dynamic(() => import("./SavingsAllocationSheet"), { ssr: false });
const SavingsAllocationCard = dynamic(() => import("./SavingsAllocationCard"), { ssr: false });
const BudgetHealthCard = dynamic(() => import("./BudgetHealthCard"), { ssr: false });
const SpendingTrendCard = dynamic(() => import("./SpendingTrendCard"), { ssr: false });
const SharedSplitCard = dynamic(() => import("./SharedSplitCard"), { ssr: false });
const PersonalIncomeSummaryCard = dynamic(() => import("./PersonalIncomeSummaryCard"), { ssr: false });
const DailySnapshotCard = dynamic(() => import("./DailySnapshotCard"), { ssr: false });
const BudgetSetupPromptCard = dynamic(() => import("./BudgetSetupPromptCard"), { ssr: false });
const IncomeEntrySheet = dynamic(() => import("./IncomeEntrySheet"), { ssr: false });
const PieChart = dynamic(() => import("./PieChart"), {
    ssr: false,
    loading: () => (
        <div className="h-48 rounded-2xl bg-ios-gray-6/20 dark:bg-ios-dark-fill/30 animate-pulse" aria-hidden />
    ),
});
const MonthSelector = dynamic(() => import("./MonthSelector"), { ssr: false });
import type {
    TransactionListItem,
    AccountSummary,
    Category,
    RecurringWithAccount,
    MonthlyIncomeTotal,
    ContributionRatio,
    SavingsAllocationListItem,
    SavingsLabel,
    BudgetAlert,
    DailyNudge,
    CoupleBalance,
} from "@/lib/types";
import { computeMonthSummary } from "@/lib/month-summary";
import ThisMonthCard from "@/components/home/ThisMonthCard";
import BetweenUsCard from "@/components/home/BetweenUsCard";
import { parseScopeAccountId } from "@/lib/scope-account";
import { buildScopeSegments } from "@/lib/scope-segments";
import SegmentedControl from "@/components/ui/SegmentedControl";
import { computeMyMoneyBreakdown, computeAccountMemberSplit } from "@/lib/my-money-utils";
import { IOS_CHART_PALETTE, IOS_SEMANTIC_COLORS } from "@/lib/ios-colors";

interface DashboardProps {
    initialTransactions: TransactionListItem[];
    initialSavingsAllocations?: SavingsAllocationListItem[];
    savingsLabels?: SavingsLabel[];
    nowIso: string;
    selectedMonthIso?: string;
    categories: Category[];
    accounts: AccountSummary[];
    recurringTransactions?: RecurringWithAccount[];
    contributionTotals?: Array<{
        accountId: string;
        accountName: string;
        accountType: "PRIVATE" | "SHARED";
        totalMonthlyInflow: number;
    }>;
    monthlyIncomeEntries?: MonthlyIncomeTotal[];
    myContributionRatios?: ContributionRatio[];
    allAccountContributionRatios?: Array<{
        accountId: string;
        members: Array<{ userId: string; name: string; monthlyAmount: number; ratio: number }>;
    }>;
    currentUserId?: string | null;
    viewerName?: string | null;
    initialRecurringSectionExpanded?: boolean;
    initialSavingsSectionExpanded?: boolean;
    initialSpendingSectionExpanded?: boolean;
    welcomeTourCompletedAt?: Date | string | null;
    budgetSettings?: { monthlyIncome: number; needsPercent: number; wantsPercent: number; savingsPercent: number; savingsGoal?: string | null; savingsGoalAmount?: number | null } | null;
    prevMonthTotal?: number;
    dailyAlert?: BudgetAlert | null;
    dailyNudge?: DailyNudge | null;
    coupleBalances?: CoupleBalance[];
}

function getGreeting(now: Date): string {
    const hour = getHourInTimezone(now, "Asia/Jerusalem");
    if (hour < 6) return "לילה טוב";
    if (hour < 12) return "בוקר טוב";
    if (hour < 17) return "צהריים טובים";
    if (hour < 21) return "ערב טוב";
    return "לילה טוב";
}

function getAccountLabel(account: AccountSummary): string {
    return account.name;
}

function getAccountColor(account: AccountSummary): { bg: string; text: string; ring: string } {
    if (account.type === "SHARED") return { bg: "bg-ios-indigo/8", text: "text-ios-indigo", ring: "ring-ios-indigo/20" };
    return { bg: "bg-ios-teal/8", text: "text-ios-blue", ring: "ring-ios-teal/20" };
}

function getCategoryIcon(categories: Category[], categoryName: string): string {
    const cat = categories.find((c) => c.name === categoryName);
    return cat ? cat.icon : '🛒';
}

type AccountBalanceRow = {
    account: AccountSummary;
    expenses: number;
    monthlyInflow: number;
    balance: number;
};

function DashboardAccountBalanceCard({
    row,
    index,
    reduceMotion,
}: {
    row: AccountBalanceRow;
    index: number;
    reduceMotion: boolean;
}) {
    const { account, expenses, monthlyInflow, balance } = row;
    const colors = getAccountColor(account);
    const isAccountLocked = monthlyInflow === 0 && expenses === 0;
    return (
        <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: reduceMotion ? 0 : 0.24 + index * 0.06 }}
            className={`rounded-2xl p-4 ring-1 ${colors.ring} ${colors.bg}`}
        >
            {isAccountLocked ? (
                <div className="relative overflow-hidden rounded-xl min-h-[112px]">
                    <div className="pointer-events-none select-none blur-[2.5px] opacity-85">
                        <div className="rounded-xl bg-white/70 dark:bg-ios-dark-card/70 p-3">
                            <div className="flex items-center justify-between mb-3">
                                <p className={`text-sm font-semibold ${colors.text}`}>{getAccountLabel(account)}</p>
                                <p className="text-sm font-bold text-ios-subtle dark:text-ios-dark-subtle tabular-nums">₪0</p>
                            </div>
                            <div className="grid grid-cols-3 gap-2 text-center">
                                <div className="rounded-lg bg-ios-gray-6/80 dark:bg-ios-dark-fill/80 px-2 py-2">
                                    <p className="text-[11px] text-ios-subtle dark:text-ios-dark-subtle">הכנסות</p>
                                    <p className="text-sm font-semibold text-ios-text dark:text-ios-dark-text tabular-nums">₪0</p>
                                </div>
                                <div className="rounded-lg bg-ios-gray-6/80 dark:bg-ios-dark-fill/80 px-2 py-2">
                                    <p className="text-[11px] text-ios-subtle dark:text-ios-dark-subtle">הוצאות</p>
                                    <p className="text-sm font-semibold text-ios-text dark:text-ios-dark-text tabular-nums">₪0</p>
                                </div>
                                <div className="rounded-lg bg-ios-gray-6/80 dark:bg-ios-dark-fill/80 px-2 py-2">
                                    <p className="text-[11px] text-ios-subtle dark:text-ios-dark-subtle">מאזן</p>
                                    <p className="text-sm font-semibold text-ios-text dark:text-ios-dark-text tabular-nums">₪0</p>
                                </div>
                            </div>
                        </div>
                    </div>
                    <div className="absolute inset-0 flex items-center justify-center p-3">
                        <div className="w-[235px] rounded-xl bg-white/26 dark:bg-ios-dark-card/42 backdrop-blur-xl border border-white/20 dark:border-white/10 p-3 text-center shadow-card">
                            <div className="w-7 h-7 rounded-full bg-ios-blue/15 text-ios-blue flex items-center justify-center mx-auto mb-2">
                                <Lock className="w-3.5 h-3.5" aria-hidden />
                            </div>
                            <p 
                                data-testid="account-locked-message"
                                className="text-xs text-ios-text dark:text-ios-dark-text leading-relaxed text-pretty"
                            >
                                הוסיפו לחשבון &quot;{getAccountLabel(account)}&quot; הכנסות או הוצאות כדי לפתוח את המאזן
                            </p>
                        </div>
                    </div>
                </div>
            ) : (
                <>
                    <div className="flex items-center justify-between mb-3">
                        <p className={`text-sm font-semibold ${colors.text}`}>{getAccountLabel(account)}</p>
                        <p className={`text-sm font-bold tabular-nums ${balance >= 0 ? "text-ios-green" : "text-ios-red"}`}>
                            <Money amount={balance} />
                        </p>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-lg bg-white/70 dark:bg-ios-dark-card/70 px-2 py-2">
                            <p className="text-[11px] text-ios-subtle dark:text-ios-dark-subtle">הכנסות</p>
                            <p className="text-sm font-semibold text-ios-text dark:text-ios-dark-text tabular-nums">
                                <Money amount={Math.round(monthlyInflow)} signed={false} />
                            </p>
                        </div>
                        <div className="rounded-lg bg-white/70 dark:bg-ios-dark-card/70 px-2 py-2">
                            <p className="text-[11px] text-ios-subtle dark:text-ios-dark-subtle">הוצאות</p>
                            <p className="text-sm font-semibold text-ios-text dark:text-ios-dark-text tabular-nums">
                                <Money amount={Math.round(expenses)} signed={false} />
                            </p>
                        </div>
                        <div className="rounded-lg bg-white/70 dark:bg-ios-dark-card/70 px-2 py-2">
                            <p className="text-[11px] text-ios-subtle dark:text-ios-dark-subtle">מאזן</p>
                            <p className={`text-sm font-semibold tabular-nums ${balance >= 0 ? "text-ios-green" : "text-ios-red"}`}>
                                <Money amount={Math.round(balance)} />
                            </p>
                        </div>
                    </div>
                </>
            )}
        </motion.div>
    );
}

export default function Dashboard({
    initialTransactions = [],
    initialSavingsAllocations = [],
    savingsLabels = [],
    nowIso,
    selectedMonthIso,
    categories = [],
    accounts = [],
    recurringTransactions = [],
    contributionTotals = [],
    monthlyIncomeEntries = [],
    myContributionRatios = [],
    allAccountContributionRatios = [],
    currentUserId = null,
    viewerName = null,
    initialRecurringSectionExpanded = false,
    initialSavingsSectionExpanded = false,
    initialSpendingSectionExpanded = true,
    welcomeTourCompletedAt = null,
    budgetSettings = null,
    prevMonthTotal = 0,
    dailyAlert = null,
    dailyNudge = null,
    coupleBalances = [],
}: DashboardProps) {
    const [isSheetOpen, setIsSheetOpen] = useState(false);
    const [incomeSheetOpen, setIncomeSheetOpen] = useState(false);
    const [savingsSheetOpen, setSavingsSheetOpen] = useState(false);
    const [editingSavings, setEditingSavings] = useState<SavingsAllocationListItem | null>(null);
    const [quickAddIntent, setQuickAddIntent] = useState<{ recurring: boolean } | null>(null);
    const [showStickyHeader, setShowStickyHeader] = useState(false);
    const [selectedRecurring, setSelectedRecurring] = useState<RecurringWithAccount | null>(null);
    const [recurringSectionExpanded, setRecurringSectionExpanded] = useState(initialRecurringSectionExpanded);
    const recurringExpandedRef = useRef(recurringSectionExpanded);
    recurringExpandedRef.current = recurringSectionExpanded;

    useEffect(() => {
        setRecurringSectionExpanded(initialRecurringSectionExpanded);
    }, [initialRecurringSectionExpanded]);

    const [savingsSectionExpanded, setSavingsSectionExpanded] = useState(initialSavingsSectionExpanded);
    const savingsExpandedRef = useRef(savingsSectionExpanded);
    savingsExpandedRef.current = savingsSectionExpanded;

    useEffect(() => {
        setSavingsSectionExpanded(initialSavingsSectionExpanded);
    }, [initialSavingsSectionExpanded]);

    const [spendingSectionExpanded, setSpendingSectionExpanded] = useState(initialSpendingSectionExpanded);
    const spendingExpandedRef = useRef(spendingSectionExpanded);
    spendingExpandedRef.current = spendingSectionExpanded;

    useEffect(() => {
        setSpendingSectionExpanded(initialSpendingSectionExpanded);
    }, [initialSpendingSectionExpanded]);

    const router = useRouter();
    const searchParams = useSearchParams();
    const accountParam = searchParams.get("account");
    const scopeAccountId = useMemo(
        () =>
            parseScopeAccountId(accountParam, accounts, {
                defaultWhenUnset: myContributionRatios.length > 0 ? "my-money" : "all",
            }),
        [accountParam, accounts, myContributionRatios.length]
    );

    useEffect(() => {
        if (!accountParam) return;
        if (accountParam === "my-money" || accountParam === "all") return;
        if (accounts.some((a) => a.id === accountParam)) return;
        const params = new URLSearchParams(searchParams.toString());
        params.delete("account");
        const q = params.toString();
        router.replace(q ? `/?${q}` : "/", { scroll: false });
    }, [accountParam, accounts, searchParams, router]);

    const setScopeAccount = useCallback(
        (next: "all" | string) => {
            const params = new URLSearchParams(searchParams.toString());
            if (next === "all") {
                params.set("account", "all");
            } else {
                params.set("account", next);
            }
            const q = params.toString();
            router.replace(q ? `/?${q}` : "/", { scroll: false });
        },
        [router, searchParams]
    );

    const stableNow = useMemo(() => new Date(nowIso), [nowIso]);
    const selectedMonth = useMemo(() => selectedMonthIso ? new Date(selectedMonthIso) : stableNow, [selectedMonthIso, stableNow]);

    const { scrollY } = useScroll();
    const reduceMotion = useReducedMotion();

    const monthSummary = useMemo(() => computeMonthSummary(initialTransactions), [initialTransactions]);
    const hasSharedAccount = useMemo(() => accounts.some((a) => a.type === "SHARED"), [accounts]);

    const scopedTransactions = useMemo(() => {
        if (scopeAccountId === "all" || scopeAccountId === "my-money") return initialTransactions;
        return initialTransactions.filter((t) => t.accountId === scopeAccountId);
    }, [initialTransactions, scopeAccountId]);

    const recurringForScope = useMemo(() => {
        if (scopeAccountId === "all" || scopeAccountId === "my-money") return recurringTransactions;
        return recurringTransactions.filter((r) => r.accountId === scopeAccountId);
    }, [recurringTransactions, scopeAccountId]);

    const recurringTotalAmount = useMemo(
        () => recurringForScope.reduce((sum, r) => sum + r.amount, 0),
        [recurringForScope]
    );

    const oneTimeIncomeByAccountId = useMemo(
        () => new Map(monthlyIncomeEntries.map((e) => [e.accountId, e.totalAmount])),
        [monthlyIncomeEntries]
    );

    const accountBalancesAll = useMemo(() => {
        const inflowByAccountId = new Map(contributionTotals.map((row) => [row.accountId, row.totalMonthlyInflow]));
        return accounts.map((acc) => {
            const expenses = initialTransactions
                .filter((t) => t.accountId === acc.id && t.amount > 0)
                .reduce((sum, t) => sum + t.amount, 0);
            const savingsOut = initialSavingsAllocations
                .filter((s) => s.accountId === acc.id && s.amount > 0)
                .reduce((sum, s) => sum + s.amount, 0);
            const monthlyInflow = inflowByAccountId.get(acc.id) ?? 0;
            const oneTimeIncome = oneTimeIncomeByAccountId.get(acc.id) ?? 0;
            const balance = monthlyInflow + oneTimeIncome - expenses - savingsOut;
            return { account: acc, expenses, monthlyInflow: monthlyInflow + oneTimeIncome, balance };
        });
    }, [accounts, initialTransactions, initialSavingsAllocations, contributionTotals, oneTimeIncomeByAccountId]);

    const myMoneyBreakdown = useMemo(() => {
        if (myContributionRatios.length === 0) return null;
        return computeMyMoneyBreakdown({
            myContributions: myContributionRatios,
            transactions: initialTransactions.map((t) => ({
                accountId: t.accountId,
                accountType: t.account.type,
                category: t.category,
                amount: t.amount,
            })),
            monthlyIncomeEntries,
            savingsAllocations: initialSavingsAllocations.map((s) => ({
                accountId: s.accountId,
                accountType: s.account.type,
                amount: s.amount,
            })),
        });
    }, [myContributionRatios, initialTransactions, initialSavingsAllocations, monthlyIncomeEntries]);

    const scopedSavings = useMemo(() => {
        if (scopeAccountId === "all" || scopeAccountId === "my-money") return initialSavingsAllocations;
        return initialSavingsAllocations.filter((s) => s.accountId === scopeAccountId);
    }, [initialSavingsAllocations, scopeAccountId]);

    const mySharedAccountContributions = useMemo(() => {
        const ratioByAccountId = new Map(myContributionRatios.map((r) => [r.accountId, r]));
        return accounts
            .filter((a) => a.type === "SHARED" && ratioByAccountId.has(a.id))
            .map((a) => ({ accountName: a.name, amount: ratioByAccountId.get(a.id)!.myAmount }));
    }, [accounts, myContributionRatios]);

    const myPrivateSpend = useMemo(
        () =>
            initialTransactions
                .filter((t) => t.account.type === "PRIVATE" && t.amount > 0)
                .reduce((sum, t) => sum + t.amount, 0),
        [initialTransactions]
    );

    const sharedAccountSplits = useMemo(() => {
        const membersByAccountId = new Map(allAccountContributionRatios.map((r) => [r.accountId, r.members]));
        return accounts
            .filter((a) => a.type === "SHARED")
            .map((account) => {
                const members = membersByAccountId.get(account.id) ?? [];
                const transactionsForAccount = initialTransactions
                    .filter((t) => t.accountId === account.id && t.amount > 0)
                    .map((t) => ({ category: t.category, amount: t.amount }));
                const splits = computeAccountMemberSplit({ transactions: transactionsForAccount, members });
                const hasAllMembersContributing = members.length > 0 && members.every((m) => m.ratio > 0);
                return { account, splits, hasAllMembersContributing };
            });
    }, [accounts, allAccountContributionRatios, initialTransactions]);

    // Show every shared account's split when viewing "all"/"my-money"; when the
    // user has filtered to one specific shared account, show only that
    // account's card (it reads better scoped, and avoids duplicating the same
    // breakdown they already filtered down to see).
    const visibleSharedAccountSplits = useMemo(() => {
        if (scopeAccountId === "all" || scopeAccountId === "my-money") return sharedAccountSplits;
        return sharedAccountSplits.filter((s) => s.account.id === scopeAccountId);
    }, [sharedAccountSplits, scopeAccountId]);

    const chartColors = IOS_CHART_PALETTE;

    const chartData = useMemo(() => {
        if (scopeAccountId === "my-money" && myMoneyBreakdown) {
            return myMoneyBreakdown.categories.map(({ name, amount, sharedPortion }, index) => {
                const cat = categories.find(c => c.name === name);
                return {
                    name,
                    value: amount,
                    color: chartColors[index % chartColors.length],
                    icon: cat ? cat.icon : '✨',
                    attributionTag: sharedPortion > 0 ? 'משולב' : null,
                };
            });
        }

        const categoryMap = new Map<string, number>();
        scopedTransactions.forEach((t) => {
            if (t.amount > 0) {
                categoryMap.set(t.category, (categoryMap.get(t.category) ?? 0) + t.amount);
            }
        });

        return Array.from(categoryMap.entries())
            .map(([name, value], index) => {
                const cat = categories.find(c => c.name === name);
                return {
                    name,
                    value,
                    color: chartColors[index % chartColors.length],
                    icon: cat ? cat.icon : '✨'
                };
            })
            .sort((a, b) => b.value - a.value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [scopedTransactions, categories, scopeAccountId, myMoneyBreakdown]);
    const shouldShowSpendingTeaser = chartData.length < 2;
    const spendingTeaserData = useMemo(() => {
        if (!shouldShowSpendingTeaser) return chartData;
        if (chartData.length === 1) {
            const base = chartData[0];
            return [
                base,
                { name: "קטגוריה נוספת", value: Math.max(base.value * 0.65, 1), color: IOS_SEMANTIC_COLORS.orange, icon: "✨" },
                { name: "קטגוריה נוספת 2", value: Math.max(base.value * 0.4, 1), color: IOS_SEMANTIC_COLORS.green, icon: "✨" },
            ];
        }
        return [
            { name: "דיור", value: 42, color: IOS_SEMANTIC_COLORS.blue, icon: "🏠" },
            { name: "מזון", value: 33, color: IOS_SEMANTIC_COLORS.orange, icon: "🍽️" },
            { name: "בילויים", value: 25, color: IOS_SEMANTIC_COLORS.green, icon: "🎉" },
        ];
    }, [chartData, shouldShowSpendingTeaser]);

    const totalMonthlyInflowScope = useMemo(() => {
        if (scopeAccountId === "all" || scopeAccountId === "my-money") {
            return accountBalancesAll.reduce((sum, row) => sum + row.monthlyInflow, 0);
        }
        const row = accountBalancesAll.find((r) => r.account.id === scopeAccountId);
        return row?.monthlyInflow ?? 0;
    }, [accountBalancesAll, scopeAccountId]);

    useEffect(() => {
        if (searchParams.get('quickAdd') !== '1') return;
        setQuickAddIntent({ recurring: searchParams.get('recurring') === '1' });
        setIsSheetOpen(true);
        const params = new URLSearchParams(searchParams.toString());
        params.delete('quickAdd');
        params.delete('recurring');
        const q = params.toString();
        router.replace(q ? `/?${q}` : '/', { scroll: false });
    }, [searchParams, router]);

    useMotionValueEvent(scrollY, "change", (latest) => {
        setShowStickyHeader(latest > 280);
    });

    const totalSpent = scopeAccountId === "my-money" && myMoneyBreakdown
        ? myMoneyBreakdown.totalAttributedExpenses
        : scopedTransactions.reduce((sum, t) => sum + t.amount, 0);
    const income = scopeAccountId === "my-money" && myMoneyBreakdown
        ? myMoneyBreakdown.totalIncome
        : totalMonthlyInflowScope;
    const hasIncomeConfigured = income > 0;
    const hasAnyTransactionsThisMonth = useMemo(() => initialTransactions.length > 0, [initialTransactions]);
    const isFirstExpenseEmptyState = hasIncomeConfigured && !hasAnyTransactionsThisMonth;
    const savedSoFar = hasIncomeConfigured ? income - totalSpent : 0;
    const rawRatio = hasIncomeConfigured ? (savedSoFar / income) * 100 : 0;
    const savingsRatio = Math.max(Math.min(rawRatio, 100), 0);

    const totalSavingsScope =
        scopeAccountId === "my-money" && myMoneyBreakdown
            ? myMoneyBreakdown.totalAttributedSavingsAllocations
            : scopedSavings.reduce((sum, s) => sum + s.amount, 0);

    const freeAfterSavings =
        hasIncomeConfigured && scopeAccountId === "my-money" && myMoneyBreakdown
            ? myMoneyBreakdown.freeBalance
            : hasIncomeConfigured
              ? income - totalSpent - totalSavingsScope
              : 0;

    const handlePieSliceClick = useCallback(
        (categoryName: string) => {
            const params = new URLSearchParams(searchParams.toString());
            params.set("category", categoryName);
            if (scopeAccountId === "my-money") {
                params.set("account", "all");
            } else {
                params.set("account", scopeAccountId);
            }
            params.delete("quickAdd");
            params.delete("recurring");
            const q = params.toString();
            router.push(`/history?${q}`);
        },
        [router, searchParams, scopeAccountId]
    );

    const handleCloseSheet = () => {
        setIsSheetOpen(false);
        setQuickAddIntent(null);
    };

    const handleRecurringClick = (item: RecurringWithAccount) => {
        setSelectedRecurring(item);
    };

    const handleCloseRecurringSheet = () => {
        setSelectedRecurring(null);
    };

    const toggleRecurringSection = () => {
        const next = !recurringExpandedRef.current;
        setRecurringSectionExpanded(next);
        void updateDashboardRecurringSectionExpanded(next);
    };

    const toggleSavingsSection = () => {
        const next = !savingsExpandedRef.current;
        setSavingsSectionExpanded(next);
        void updateDashboardSavingsSectionExpanded(next);
    };

    const toggleSpendingSection = () => {
        const next = !spendingExpandedRef.current;
        setSpendingSectionExpanded(next);
        void updateDashboardSpendingSectionExpanded(next);
    };

    const scopeSelectorVisible = accounts.length > 1 || myContributionRatios.length > 0;
    const scopeSegments = useMemo(
        () => buildScopeSegments(accounts, myContributionRatios.length > 0),
        [accounts, myContributionRatios.length]
    );
    const perAccountBreakdownVisible = scopeAccountId === "all" && accountBalancesAll.length >= 1;

    const heroTitle =
        scopeAccountId === "all"
            ? "החודש שלי"
            : scopeAccountId === "my-money"
              ? "הכסף שלי"
              : (accounts.find((a) => a.id === scopeAccountId)?.name ?? "חשבון");

    const incomeTileLabel =
        scopeAccountId === "my-money" ? "הכנסות שלי" : scopeAccountId === "all" ? "הכנסות לחשבונות" : "הכנסות";
    const expensesTileLabel = scopeAccountId === "my-money" ? "הוצאות מיוחסות לי" : "הוצאות";
    const savingsTileLabel = scopeAccountId === "my-money" ? "הפרשות (מיוחס)" : "הפרשות לחיסכון";
    const freeTileLabel = scopeAccountId === "my-money" ? "יתרה אחרי הפרשות" : "יתרה פנויה";

    const monthName = formatUtcMonthYear(selectedMonth);
    const sectionEnter = reduceMotion ? false : ({ opacity: 0, y: 20 } as const);
    const sectionDelay = (seconds: number) => ({ delay: reduceMotion ? 0 : seconds });

    return (
        <div className="w-full max-w-md lg:max-w-5xl mx-auto h-full relative min-h-screen pb-28 lg:pb-10 pt-safe">
            {/* Sticky Header */}
            {showStickyHeader && hasIncomeConfigured && (
                <motion.div
                    initial={reduceMotion ? false : { y: -60, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    className="lg:hidden fixed top-0 inset-x-0 z-50 bg-ios-card/85 dark:bg-ios-dark-card/80 backdrop-blur-xl border-b border-gray-200/50 dark:border-white/10 pt-safe will-change-transform"
                >
                    <div className="max-w-md mx-auto px-5 py-3 flex justify-between items-center">
                        <span className="font-bold text-base text-ios-text dark:text-ios-dark-text">
                            {savedSoFar >= 0
                                ? (scopeAccountId === "my-money" ? "חסכתי" : "חסכנו")
                                : "חריגה"} החודש
                        </span>
                        <span className={`font-bold tabular-nums ${savedSoFar >= 0 ? 'text-ios-green' : 'text-ios-red'}`}>
                            <Money amount={savedSoFar} />
                        </span>
                    </div>
                </motion.div>
            )}

            <div className="px-5 pt-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6 lg:px-8 lg:pt-10">
                {/* Header */}
                <header className="mb-3 lg:col-span-2 lg:mb-0 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                        <p className="text-base text-ios-subtle dark:text-ios-dark-subtle mb-1">
                            {viewerName?.trim() ? `${getGreeting(stableNow)}, ${viewerName.trim()}` : getGreeting(stableNow)}
                        </p>
                        <h1 className="text-3xl font-bold text-ios-text dark:text-ios-dark-text tracking-tight">
                            {monthName}
                        </h1>
                    </div>
                    {/* Insights left the mobile tab bar (fixed bills took its slot); keep it one tap away. */}
                    <Link
                        href="/insights"
                        aria-label="תובנות"
                        data-testid="dashboard-insights-link"
                        className="lg:hidden shrink-0 mt-1 h-11 w-11 rounded-full bg-ios-card dark:bg-ios-dark-card shadow-card flex items-center justify-center text-ios-purple active:scale-[0.96] transition-transform"
                    >
                        <Sparkles className="h-5 w-5" aria-hidden />
                    </Link>
                </header>

                <div className={`min-w-0 lg:col-span-2 lg:mb-0 ${scopeSelectorVisible ? "mb-4" : "mb-8"}`} data-testid="dashboard-month-selector">
                    <MonthSelector basePath="/" />
                </div>

                {/* Couple-first headline: what went out, and who owes whom */}
                <div className={`mb-4 grid gap-4 lg:col-span-2 lg:mb-0 ${coupleBalances.length > 0 ? "lg:grid-cols-2" : ""}`}>
                    <ThisMonthCard summary={monthSummary} hasSharedAccount={hasSharedAccount} />
                    <BetweenUsCard balances={coupleBalances} />
                </div>

                {scopeSelectorVisible && (
                    <div className="mb-6 min-w-0 lg:col-span-2 lg:mb-0 lg:max-w-md" data-testid="dashboard-scope-selector">
                        {scopeSegments.kind === "segmented" ? (
                            <SegmentedControl
                                options={scopeSegments.segments}
                                value={scopeAccountId}
                                onChange={(v) => setScopeAccount(v === "all" ? "all" : v)}
                                ariaLabel="חשבון לתצוגה בסקירה"
                            />
                        ) : (
                            <div className="relative w-full min-w-0 max-w-[13rem]">
                                <label htmlFor="dashboard-scope-account" className="sr-only">
                                    חשבון לתצוגה בסקירה
                                </label>
                                <select
                                    id="dashboard-scope-account"
                                    value={scopeAccountId}
                                    onChange={(e) => {
                                        const v = e.target.value;
                                        setScopeAccount(v === "all" ? "all" : v);
                                    }}
                                    aria-label="חשבון לתצוגה בסקירה"
                                    className="w-full min-w-0 appearance-none rounded-xl border border-gray-200/50 dark:border-white/10 bg-ios-gray-6 py-2 ps-3 pe-8 text-sm font-semibold text-ios-text shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ios-blue/40 dark:bg-ios-dark-fill dark:text-ios-dark-text"
                                >
                                    {myContributionRatios.length > 0 && (
                                        <option value="my-money">הכסף שלי</option>
                                    )}
                                    {accounts.map((acc) => (
                                        <option key={acc.id} value={acc.id}>
                                            {getAccountLabel(acc)}
                                        </option>
                                    ))}
                                    <option value="all">כל החשבונות</option>
                                </select>
                                <ChevronDown
                                    className="pointer-events-none absolute end-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ios-subtle dark:text-ios-dark-subtle"
                                    aria-hidden
                                />
                            </div>
                        )}
                    </div>
                )}

                {/* Hero: scope + monthly status */}
                <motion.div
                    initial={sectionEnter}
                    animate={{ opacity: 1, y: 0 }}
                    transition={sectionDelay(0.1)}
                    className={`bg-ios-card dark:bg-ios-dark-card rounded-3xl p-5 sm:p-6 lg:p-8 shadow-card mb-4 lg:col-span-2 lg:mb-0 ${hasIncomeConfigured ? "" : "opacity-80"}`}
                >
                    <div className="mb-5 flex min-w-0 flex-row items-center justify-between gap-3">
                        <h2 className="min-w-0 flex-1 truncate text-lg font-bold tracking-tight text-ios-text dark:text-ios-dark-text">
                            {heroTitle}
                        </h2>
                    </div>

                    {hasIncomeConfigured ? (
                        <>
                            <div className="flex items-center gap-6 lg:gap-10">
                                <div className="relative h-24 w-24 lg:h-28 lg:w-28 flex-shrink-0">
                                    <svg className="h-full w-full -rotate-90" viewBox="0 0 100 100">
                                        <circle
                                            cx="50"
                                            cy="50"
                                            r="42"
                                            stroke="currentColor"
                                            className="text-ios-gray-5 dark:text-ios-dark-fill"
                                            strokeWidth="6"
                                            fill="transparent"
                                        />
                                        <motion.circle
                                            cx="50"
                                            cy="50"
                                            r="42"
                                            stroke="currentColor"
                                            className={savedSoFar >= 0 ? "text-ios-green" : "text-ios-red"}
                                            strokeWidth="6"
                                            fill="transparent"
                                            strokeLinecap="round"
                                            initial={{ pathLength: reduceMotion ? savingsRatio / 100 : 0 }}
                                            animate={{ pathLength: savingsRatio / 100 }}
                                            transition={
                                                reduceMotion
                                                    ? { duration: 0 }
                                                    : { duration: 1.2, ease: "easeOut", delay: 0.3 }
                                            }
                                            strokeDasharray="1"
                                        />
                                    </svg>
                                    <div className="absolute inset-0 flex items-center justify-center">
                                        <span className="text-sm font-bold text-ios-text dark:text-ios-dark-text">
                                            {Math.round(savingsRatio)}%
                                        </span>
                                    </div>
                                </div>
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5">
                                        <p className="text-xs font-medium text-ios-subtle dark:text-ios-dark-subtle">
                                            {scopeAccountId === "my-money" ? "חסכתי החודש" : "חסכנו החודש"}
                                        </p>
                                        {scopeAccountId === "my-money" ? (
                                            <InfoHint ariaLabel="הסבר על חיסכון החודש בכסף שלי">
                                                {myMoneyBreakdown ? (
                                                    <>
                                                        הסכום משקף את ההכנסות שלך פחות הוצאות שמיוחסות אליך (כולל
                                                        חלק יחסי מהחשבון המשותף). כאן למטה פירוט הפרשות חיסכון
                                                        ויתרה פנויה.
                                                    </>
                                                ) : (
                                                    <>
                                                        מצב &quot;הכסף שלי&quot; דורש הגדרת תרומה חודשית לחשבון
                                                        משותף בהגדרות כדי לחשב ייחוד מלא.
                                                    </>
                                                )}
                                            </InfoHint>
                                        ) : null}
                                    </div>
                                    <p
                                        className={`text-2xl font-bold tracking-tight ${savedSoFar >= 0 ? "text-ios-green" : "text-ios-red"}`}
                                    >
                                        <Money amount={savedSoFar} signed={false} />
                                    </p>
                                </div>
                            </div>

                            <div className="mt-5 grid grid-cols-2 gap-2 lg:grid-cols-4 lg:gap-3">
                                <div className="rounded-xl bg-white/70 px-2 py-2.5 text-center dark:bg-ios-dark-card/70">
                                    <p className="text-[11px] font-medium text-ios-subtle dark:text-ios-dark-subtle">
                                        {incomeTileLabel}
                                    </p>
                                    <p className="text-sm font-semibold tabular-nums text-ios-text dark:text-ios-dark-text">
                                        <Money amount={income} signed={false} />
                                    </p>
                                </div>
                                <div className="rounded-xl bg-white/70 px-2 py-2.5 text-center dark:bg-ios-dark-card/70">
                                    <p className="text-[11px] font-medium text-ios-subtle dark:text-ios-dark-subtle">
                                        {expensesTileLabel}
                                    </p>
                                    <p className="text-sm font-semibold tabular-nums text-ios-text dark:text-ios-dark-text">
                                        <Money amount={totalSpent} signed={false} />
                                    </p>
                                </div>
                                <div className="rounded-xl bg-white/70 px-2 py-2.5 text-center dark:bg-ios-dark-card/70">
                                    <p className="text-[11px] font-medium text-ios-subtle dark:text-ios-dark-subtle">
                                        {savingsTileLabel}
                                    </p>
                                    <p className="text-sm font-semibold tabular-nums text-ios-green">
                                        <Money amount={totalSavingsScope} signed={false} />
                                    </p>
                                </div>
                                <div className="rounded-xl bg-white/70 px-2 py-2.5 text-center dark:bg-ios-dark-card/70">
                                    <p className="text-[11px] font-medium text-ios-subtle dark:text-ios-dark-subtle">
                                        {freeTileLabel}
                                    </p>
                                    <p
                                        className={`text-sm font-semibold tabular-nums ${
                                            freeAfterSavings >= 0 ? "text-ios-text dark:text-ios-dark-text" : "text-ios-red"
                                        }`}
                                    >
                                        <Money amount={freeAfterSavings} />
                                    </p>
                                </div>
                            </div>
                        </>
                    ) : (
                        <LockedTeaser
                            className="min-h-[152px] rounded-2xl border border-white/10 bg-ios-gray-6/40 p-5 dark:bg-ios-dark-fill/30"
                            title="הגדירו תרומה חודשית לכל חשבון בהגדרות כדי לראות כמה חסכתם החודש"
                            cta={
                                <Link
                                    href="/settings"
                                    className="inline-flex w-full items-center justify-center rounded-xl bg-ios-blue py-2.5 text-xs font-semibold text-white active:opacity-90"
                                >
                                    הגדרות חשבונות
                                </Link>
                            }
                        >
                            <div className="flex items-center gap-6">
                                <div className="relative h-24 w-24 flex-shrink-0 rounded-full bg-white/70 dark:bg-ios-dark-card/70" />
                                <div className="flex-1 space-y-3">
                                    <div>
                                        <p className="text-xs font-medium text-ios-subtle dark:text-ios-dark-subtle">
                                            חסכנו החודש
                                        </p>
                                        <p className="text-2xl font-bold tracking-tight text-ios-subtle dark:text-ios-dark-subtle">
                                            ₪0
                                        </p>
                                    </div>
                                    <div className="flex gap-6">
                                        <div>
                                            <p className="text-[11px] text-ios-subtle dark:text-ios-dark-subtle">
                                                הכנסות לחשבונות
                                            </p>
                                            <p className="text-sm font-semibold text-ios-subtle dark:text-ios-dark-subtle">
                                                ₪0
                                            </p>
                                        </div>
                                        <div>
                                            <p className="text-[11px] text-ios-subtle dark:text-ios-dark-subtle">הוצאות</p>
                                            <p className="text-sm font-semibold text-ios-subtle dark:text-ios-dark-subtle">
                                                ₪0
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </LockedTeaser>
                    )}
                </motion.div>

                {(!budgetSettings || budgetSettings.monthlyIncome === 0) && (
                    <motion.div
                        initial={sectionEnter}
                        animate={{ opacity: 1, y: 0 }}
                        transition={sectionDelay(0.11)}
                        className="mb-4 lg:col-span-2 lg:mb-0"
                        data-testid="dashboard-budget-prompt"
                    >
                        <BudgetSetupPromptCard />
                    </motion.div>
                )}

                {(scopeAccountId === "all" || scopeAccountId === "my-money") && hasIncomeConfigured && (
                    <motion.div
                        initial={sectionEnter}
                        animate={{ opacity: 1, y: 0 }}
                        transition={sectionDelay(0.12)}
                        className="mb-6 lg:mb-0 lg:self-stretch"
                        data-testid="dashboard-daily-snapshot"
                    >
                        <DailySnapshotCard alert={dailyAlert} nudge={dailyNudge} />
                    </motion.div>
                )}

                {budgetSettings && budgetSettings.monthlyIncome > 0 && (
                    <motion.div
                        initial={sectionEnter}
                        animate={{ opacity: 1, y: 0 }}
                        transition={sectionDelay(0.15)}
                        className="mb-6 lg:mb-0 lg:self-stretch"
                        data-testid="dashboard-personal-income"
                    >
                        <PersonalIncomeSummaryCard
                            netIncome={budgetSettings.monthlyIncome}
                            contributions={mySharedAccountContributions}
                            privateSpend={myPrivateSpend}
                            onAddIncome={() => setIncomeSheetOpen(true)}
                        />
                    </motion.div>
                )}

                {perAccountBreakdownVisible ? (
                    <motion.div
                        data-testid="dashboard-per-account-section"
                        initial={sectionEnter}
                        animate={{ opacity: 1, y: 0 }}
                        transition={sectionDelay(0.2)}
                        className="bg-ios-card dark:bg-ios-dark-card rounded-3xl p-5 shadow-card mb-6 lg:col-span-2 lg:mb-0"
                    >
                        <div className="mb-3 flex items-center justify-between">
                            <h2 className="text-lg font-bold text-ios-text dark:text-ios-dark-text">מאזן לפי חשבון</h2>
                            <span className="text-xs font-semibold text-ios-subtle dark:text-ios-dark-subtle">
                                {accountBalancesAll.length} חשבונות
                            </span>
                        </div>
                        <div className="-mx-1 flex snap-x snap-mandatory flex-row-reverse gap-3 overflow-x-auto px-1 pb-2 pt-0.5 no-scrollbar lg:mx-0 lg:grid lg:grid-cols-3 lg:snap-none lg:overflow-visible lg:px-0">
                            {accountBalancesAll.map((row, index) => (
                                <div
                                    key={row.account.id}
                                    className="w-[min(100%,17.5rem)] max-w-[280px] shrink-0 snap-center lg:w-auto lg:max-w-none"
                                >
                                    <DashboardAccountBalanceCard row={row} index={index} reduceMotion={!!reduceMotion} />
                                </div>
                            ))}
                        </div>
                    </motion.div>
                ) : null}

                {/* Spending Breakdown */}
                <motion.div
                    initial={sectionEnter}
                    animate={{ opacity: 1, y: 0 }}
                    transition={sectionDelay(0.35)}
                    className="bg-ios-card dark:bg-ios-dark-card rounded-3xl p-5 shadow-card mb-6 lg:mb-0"
                >
                    <div className="flex items-start justify-between gap-2">
                        <button
                            type="button"
                            onClick={toggleSpendingSection}
                            aria-expanded={spendingSectionExpanded}
                            className="-mx-1 flex min-w-0 flex-1 items-center justify-between gap-2 rounded-xl px-1 py-0.5 text-start transition-colors active:bg-black/[0.03] dark:active:bg-white/[0.04]"
                        >
                            <div className="flex min-w-0 items-center gap-2">
                                <motion.span
                                    animate={{ rotate: spendingSectionExpanded ? 180 : 0 }}
                                    transition={
                                        reduceMotion
                                            ? { duration: 0 }
                                            : { type: "spring", stiffness: 400, damping: 30 }
                                    }
                                    className="inline-flex flex-shrink-0 text-ios-subtle dark:text-ios-dark-subtle"
                                    aria-hidden
                                >
                                    <ChevronDown className="h-5 w-5" />
                                </motion.span>
                                <h2 className="truncate text-lg font-bold text-ios-text dark:text-ios-dark-text">
                                    התפלגות הוצאות
                                </h2>
                            </div>
                            <span className="flex-shrink-0 text-xs font-semibold text-ios-subtle dark:text-ios-dark-subtle">
                                {chartData.length} קטגוריות
                            </span>
                        </button>
                        {scopeAccountId === "my-money" && myMoneyBreakdown ? (
                            <InfoHint ariaLabel="הסבר על תג משולב בהתפלגות">
                                תג «משולב» מסמן שבקטגוריה נכלל גם חלק מהוצאות בחשבון משותף — אחרי ייחוד לפי אחוז
                                ההשתתפות שלך.
                            </InfoHint>
                        ) : null}
                    </div>
                    {!spendingSectionExpanded && chartData.length >= 2 ? (
                        <p className="mt-2 pe-7 text-xs text-ios-subtle dark:text-ios-dark-subtle">
                            לחצו להרחבת הגרף (התפלגות לפי קטגוריות)
                        </p>
                    ) : null}
                    {!spendingSectionExpanded && chartData.length < 2 ? (
                        <p className="mt-2 pe-7 text-xs leading-relaxed text-ios-subtle dark:text-ios-dark-subtle">
                            {isFirstExpenseEmptyState
                                ? "הוסיפו את ההוצאה הראשונה שלכם החודש כדי לראות כאן את הפירוט."
                                : "הוסיפו הוצאות מקטגוריות נוספות כדי לראות התפלגות מלאה."}
                        </p>
                    ) : null}
                    <AnimatePresence initial={false}>
                        {spendingSectionExpanded && (
                            <motion.div
                                key="spending-chart-body"
                                initial={{ opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: "auto" }}
                                exit={{ opacity: 0, height: 0 }}
                                transition={{
                                    duration: reduceMotion ? 0.01 : 0.2,
                                    ease: "easeInOut",
                                }}
                                className="overflow-hidden"
                            >
                                <div className="pt-3">
                                    {(prevMonthTotal > 0 || totalSpent > 0) && (
                                        <div className="mb-3">
                                            <SpendingTrendCard currentSpent={totalSpent} prevMonthTotal={prevMonthTotal} />
                                        </div>
                                    )}
                                    {isFirstExpenseEmptyState ? (
                                        <div className="rounded-2xl border border-ios-blue/15 bg-ios-blue/5 p-5 text-center">
                                            <p className="mb-1 text-sm font-semibold text-balance text-ios-text dark:text-ios-dark-text">
                                                בואו נתחיל לעקוב!
                                            </p>
                                            <p className="mb-4 text-xs leading-relaxed text-pretty text-ios-subtle dark:text-ios-dark-subtle">
                                                הוסיפו את ההוצאה הראשונה שלכם החודש כדי לראות כאן את הפירוט.
                                            </p>
                                            <button
                                                type="button"
                                                onClick={() => setIsSheetOpen(true)}
                                                className="inline-flex items-center justify-center rounded-xl bg-ios-blue px-5 py-2.5 text-xs font-semibold text-white active:opacity-90"
                                            >
                                                הוספת הוצאה
                                            </button>
                                        </div>
                                    ) : (
                                        <div className="relative overflow-hidden rounded-2xl">
                                            <div
                                                className={
                                                    shouldShowSpendingTeaser
                                                        ? "pointer-events-none select-none blur-[3px] opacity-90"
                                                        : ""
                                                }
                                            >
                                                <PieChart
                                                    data={spendingTeaserData}
                                                    onSliceClick={shouldShowSpendingTeaser ? undefined : handlePieSliceClick}
                                                />
                                            </div>
                                            {shouldShowSpendingTeaser && (
                                                <div className="absolute inset-0 flex items-center justify-center px-4">
                                                    <div className="w-[270px] rounded-2xl border border-white/20 bg-white/28 px-4 py-3.5 text-center shadow-card backdrop-blur-xl dark:border-white/10 dark:bg-ios-dark-card/42">
                                                        <p className="mb-1 text-sm font-semibold text-balance text-ios-text dark:text-ios-dark-text">
                                                            ההתפלגות תיפתח כשתתווספנה קטגוריות נוספות
                                                        </p>
                                                        <p className="text-xs leading-relaxed text-pretty text-ios-subtle dark:text-ios-dark-subtle">
                                                            יש להוסיף הוצאות מקטגוריות נוספות כדי לראות את התפלגות ההוצאות
                                                        </p>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </motion.div>

                {currentUserId && visibleSharedAccountSplits.length > 0 && (
                    <div className="space-y-3 mb-6 lg:mb-0" data-testid="dashboard-shared-split">
                        {visibleSharedAccountSplits.map(({ account, splits, hasAllMembersContributing }, index) => (
                            <motion.div
                                key={account.id}
                                initial={sectionEnter}
                                animate={{ opacity: 1, y: 0 }}
                                transition={sectionDelay(0.36 + index * 0.02)}
                            >
                                <SharedSplitCard
                                    accountName={account.name}
                                    splits={splits}
                                    currentUserId={currentUserId}
                                    hasAllMembersContributing={hasAllMembersContributing}
                                />
                            </motion.div>
                        ))}
                    </div>
                )}

                {budgetSettings && budgetSettings.monthlyIncome > 0 && (
                    <motion.div
                        initial={sectionEnter}
                        animate={{ opacity: 1, y: 0 }}
                        transition={sectionDelay(0.38)}
                        className="mt-3 lg:mt-0"
                    >
                        <BudgetHealthCard
                            monthlyIncome={budgetSettings.monthlyIncome}
                            needsPercent={budgetSettings.needsPercent}
                            wantsPercent={budgetSettings.wantsPercent}
                            spent={totalSpent}
                        />
                    </motion.div>
                )}

                <motion.div
                    initial={sectionEnter}
                    animate={{ opacity: 1, y: 0 }}
                    transition={sectionDelay(0.4)}
                    className="bg-ios-card dark:bg-ios-dark-card rounded-3xl p-5 shadow-card mt-3 lg:mt-0"
                >
                    <button
                        type="button"
                        onClick={toggleRecurringSection}
                        aria-expanded={recurringSectionExpanded}
                        className="w-full flex items-center justify-between gap-2 text-start rounded-xl -mx-1 px-1 py-0.5 active:bg-black/[0.03] dark:active:bg-white/[0.04] transition-colors"
                    >
                        <div className="flex items-center gap-2 min-w-0">
                            <motion.span
                                animate={{ rotate: recurringSectionExpanded ? 180 : 0 }}
                                transition={
                                    reduceMotion
                                        ? { duration: 0 }
                                        : { type: "spring", stiffness: 400, damping: 30 }
                                }
                                className="flex-shrink-0 text-ios-subtle dark:text-ios-dark-subtle inline-flex"
                                aria-hidden
                            >
                                <ChevronDown className="w-5 h-5" />
                            </motion.span>
                            <h2 className="text-lg font-bold text-ios-text dark:text-ios-dark-text truncate">ריכוז הוצאות קבועות</h2>
                        </div>
                        <span className="text-xs font-semibold text-ios-subtle dark:text-ios-dark-subtle flex-shrink-0">{recurringForScope.length} סה״כ</span>
                    </button>
                    {!recurringSectionExpanded && recurringForScope.length > 0 && (
                        <p className="text-xs text-ios-subtle dark:text-ios-dark-subtle mt-2 pe-7">
                            סה״כ קבועות חודשיות:{" "}
                            <span className="font-bold text-ios-text dark:text-ios-dark-text tabular-nums">
                                <Money amount={recurringTotalAmount} signed={false} />
                            </span>
                        </p>
                    )}
                    <AnimatePresence initial={false}>
                        {recurringSectionExpanded && (
                            <motion.div
                                key="recurring-body"
                                initial={{ opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: "auto" }}
                                exit={{ opacity: 0, height: 0 }}
                                transition={{
                                    duration: reduceMotion ? 0.01 : 0.2,
                                    ease: "easeInOut",
                                }}
                                className="overflow-hidden"
                            >
                                <div className={recurringForScope.length === 0 ? "pt-2" : "pt-3"}>
                                    {recurringForScope.length === 0 ? (
                                        <p className="text-sm text-ios-subtle dark:text-ios-dark-subtle py-2">אין הוצאות חוזרות כרגע</p>
                                    ) : (
                                        <div className="bg-ios-gray-6 dark:bg-ios-dark-fill rounded-xl overflow-hidden divide-y divide-gray-200/50 dark:divide-white/10">
                                            {recurringForScope.map((item) => {
                                                const icon = getCategoryIcon(categories, item.category);
                                                const isShared = item.account.type === "SHARED";
                                                const badgeColor = isShared
                                                    ? "text-ios-indigo bg-ios-indigo/8"
                                                    : "text-ios-blue bg-ios-teal/8";
                                                return (
                                                    <button
                                                        key={item.id}
                                                        type="button"
                                                        onClick={() => handleRecurringClick(item)}
                                                        className="w-full flex items-center justify-between min-h-[44px] px-4 py-3 cursor-pointer active:bg-ios-gray-5/70 dark:active:bg-ios-dark-card/50 transition-colors text-start"
                                                    >
                                                        <div className="flex items-center gap-3 flex-1 min-w-0">
                                                            <div className="w-10 h-10 rounded-lg bg-ios-card dark:bg-ios-dark-card flex items-center justify-center text-lg flex-shrink-0 shadow-sm">
                                                                {icon}
                                                            </div>
                                                            <div className="min-w-0">
                                                                <h3 className="text-[15px] font-semibold text-ios-text dark:text-ios-dark-text truncate">{item.description || item.category}</h3>
                                                                <div className="flex items-center gap-2 mt-0.5">
                                                                    <span className={`text-[11px] font-semibold px-1.5 py-0.5 rounded-md ${badgeColor}`}>
                                                                        {item.account.name}
                                                                    </span>
                                                                    <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded-md text-ios-blue bg-ios-blue/10">
                                                                        קבועה
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        </div>
                                                        <div className="flex items-center gap-2 flex-shrink-0">
                                                            <span className="text-[15px] font-bold text-ios-text dark:text-ios-dark-text tabular-nums"><Money amount={item.amount} signed={false} /></span>
                                                            <ChevronLeft className="w-4 h-4 text-ios-gray-4 dark:text-ios-dark-subtle/60" aria-hidden />
                                                        </div>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </motion.div>

                <motion.div
                    initial={sectionEnter}
                    animate={{ opacity: 1, y: 0 }}
                    transition={sectionDelay(0.45)}
                    className="lg:col-span-2"
                >
                    <SavingsAllocationCard
                        allocations={scopedSavings}
                        savingsLabels={savingsLabels}
                        totalAllocations={totalSavingsScope}
                        reduceMotion={!!reduceMotion}
                        sectionExpanded={savingsSectionExpanded}
                        onToggleSection={toggleSavingsSection}
                        savingsGoalName={budgetSettings?.savingsGoal ?? null}
                        savingsGoalAmount={budgetSettings?.savingsGoalAmount ?? null}
                        onAdd={() => {
                            setEditingSavings(null);
                            setSavingsSheetOpen(true);
                        }}
                        onEdit={(row) => {
                            setEditingSavings(row);
                            setSavingsSheetOpen(true);
                        }}
                    />
                </motion.div>
            </div>

            {/* Quick Add Sheet */}
            <QuickAddSheet
                isOpen={isSheetOpen}
                onClose={handleCloseSheet}
                initialData={null}
                categories={categories}
                accounts={accounts}
                openWithRecurring={quickAddIntent?.recurring ?? false}
            />
            <RecurringEditSheet
                isOpen={selectedRecurring !== null}
                recurring={selectedRecurring}
                onClose={handleCloseRecurringSheet}
                categories={categories}
                accounts={accounts}
            />
            <SavingsAllocationSheet
                isOpen={savingsSheetOpen}
                onClose={() => {
                    setSavingsSheetOpen(false);
                    setEditingSavings(null);
                }}
                initialData={editingSavings}
                accounts={accounts}
                savingsLabels={savingsLabels}
            />
            <IncomeEntrySheet
                isOpen={incomeSheetOpen}
                onClose={() => setIncomeSheetOpen(false)}
                accounts={accounts}
            />
            {welcomeTourCompletedAt == null ? (
                <WelcomeTour welcomeTourCompletedAt={welcomeTourCompletedAt} />
            ) : null}
        </div>
    );
}
