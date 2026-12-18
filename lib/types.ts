import type {
  Account,
  Transaction,
  Category,
  BudgetSettings,
  RecurringTransaction,
  AccountInvite,
  AccountMember,
  AccountType,
  AccountMemberRole,
  RecurringMonthPolicy,
  SavingsLabel,
} from "@prisma/client";

// Re-export Prisma models for app use
export type {
  Account,
  Category,
  BudgetSettings,
  AccountInvite,
  AccountMember,
  AccountType,
  AccountMemberRole,
  RecurringMonthPolicy,
  SavingsLabel,
};

/** Account fields loaded with transaction / recurring list queries (narrow Prisma select). */
export type TransactionAccountPreview = Pick<Account, "id" | "name" | "type">;

/** Lightweight account row for dashboard / history / quick-add pickers */
/** A member who can be picked as "who paid" for an expense in an account. */
export type AccountPayer = { userId: string; name: string; isMe: boolean };

export type AccountSummary = Pick<Account, "id" | "name" | "type" | "income"> & {
  /** Members of the account (only loaded by `getAccounts`); used by Quick Add's "who paid". */
  payers?: AccountPayer[];
};

/** Transaction with account relation (from findMany with include: { account: true }) */
export type TransactionWithAccount = Transaction & { account: Account };

/** Recurring transaction with account relation */
export type RecurringWithAccount = RecurringTransaction & { account: TransactionAccountPreview };

/** Minimal user info for “who added this expense” (from `paidByUser` include). */
export type TransactionAddedByUser = {
  id: string;
  name: string | null;
  email: string;
};

/** Feed/list item for transactions, including projected recurring rows */
export type TransactionListItem = (Transaction & { account: TransactionAccountPreview }) & {
  isRecurring?: boolean;
  isProjected?: boolean;
  paidByUser?: TransactionAddedByUser | null;
};

export type AccountTotal = {
  accountId: string;
  accountName: string;
  total: number;
};

export type BudgetAlert = {
  id: string;
  severity: 'ok' | 'warning' | 'critical';
  message: string;
};

export type DailyNudge = {
  id: string;
  title: string;
  description: string;
  tone: 'neutral' | 'positive' | 'warning';
};

export type CategoryAnomaly = {
  accountName: string;
  category: string;
  currentAmount: number;
  monthlyAverage: number;
  difference: number;
  percentChange: number;
  direction: 'up' | 'down';
};

/** Flat income entry item for use in UI lists */
export type IncomeEntryItem = {
  id: string;
  amount: number;
  description: string | null;
  date: Date;
  accountId: string;
  accountName: string;
};

/** Per-account one-time income total for a given month */
export type MonthlyIncomeTotal = {
  accountId: string;
  totalAmount: number;
};

/** My contribution ratio for a given account */
export type ContributionRatio = {
  accountId: string;
  myAmount: number;
  totalAmount: number;
  ratio: number;
};

/** Category with proportional attribution for "My Money" view */
export type MyMoneyCategory = {
  name: string;
  amount: number;
  /** Sum of expenses from private accounts attributed 100% to the user */
  personalPortion: number;
  /** Sum of expenses from shared accounts attributed by contribution ratio */
  sharedPortion: number;
};

/** Full "My Money" breakdown for the current month */
export type MyMoneyBreakdown = {
  totalIncome: number;
  totalAttributedExpenses: number;
  balance: number;
  categories: MyMoneyCategory[];
  /** Savings transfers attributed like expenses (private 100%, shared by ratio). */
  totalAttributedSavingsAllocations: number;
  /** Income minus expenses minus savings allocations (cash left). */
  freeBalance: number;
};

/** One member's ratio + pledged amount for a specific shared account. */
export type AccountMemberRatio = {
  userId: string;
  name: string;
  monthlyAmount: number;
  /** monthlyAmount / sum of all members' monthlyAmount for this account. 0 if account total is 0. */
  ratio: number;
};

/** Per-category spend split across all members of one shared account, for one month. */
export type CategoryMemberSplit = {
  category: string;
  total: number;
  members: Array<{ userId: string; name: string; amount: number; ratio: number }>;
};

/** Savings allocation row for lists / history (dates from server are ISO strings in JSON). */
export type SavingsAllocationListItem = {
  id: string;
  amount: number;
  standingOrderToInvestment: boolean;
  label: string;
  description: string | null;
  date: Date;
  accountId: string;
  account: TransactionAccountPreview;
};

/** "Between us" balance of one shared account (see lib/settle-up.ts). */
export type CoupleBalanceMember = { userId: string; name: string; isMe: boolean; net: number };
export type CoupleBalanceTransfer = {
  fromUserId: string;
  fromName: string;
  toUserId: string;
  toName: string;
  amount: number;
};
export type CoupleBalance = {
  accountId: string;
  accountName: string;
  members: CoupleBalanceMember[];
  transfers: CoupleBalanceTransfer[];
  lastSettledAt: string | null;
};
