'use server';

// Bank / credit-card statement import: compare an uploaded month against what
// the user already logged, then add the lines they pick.
// The file itself is parsed in the browser (lib/statement-import/parse.ts);
// only the parsed lines reach the server, and every field is re-validated here.

import { randomUUID } from 'crypto';
import { parseDateInputToUtc, toDateInputValueFromUtc } from '@/lib/date-only';
import { addCalendarMonthsUtc } from '@/lib/installment-utils';
import { prisma } from '@/lib/prisma';
import { resolveMonthlyDate } from '@/lib/recurring-utils';
import { ensureUserBootstrap, getUserAccountIds, requireUserId } from '@/lib/server-user';
import { matchStatement, type StatementLineResult, type SuggestionKind } from '@/lib/statement-import/match';
import type { StatementLine } from '@/lib/statement-import/parse';
import { assertUserHasAccount, logActionMetric, refreshAllViews } from './_shared';

const MAX_LINES = 500;
const MATCH_WINDOW_DAYS = 5;
const HISTORY_MONTHS = 3;
const DAY_MS = 86_400_000;

function sanitizeLine(raw: StatementLine): StatementLine | null {
  const date = typeof raw.date === 'string' ? parseDateInputToUtc(raw.date) : null;
  const amount = Number(raw.amount);
  const description = typeof raw.description === 'string' ? raw.description.trim().slice(0, 120) : '';
  if (!date || !Number.isFinite(amount) || amount <= 0 || amount > 1_000_000 || !description) return null;
  const inst = raw.installment;
  const installment =
    inst &&
    Number.isInteger(inst.number) &&
    Number.isInteger(inst.total) &&
    inst.total >= 2 &&
    inst.total <= 60 &&
    inst.number >= 1 &&
    inst.number <= inst.total
      ? { number: inst.number, total: inst.total }
      : null;
  return {
    date: toDateInputValueFromUtc(date),
    description,
    amount: Math.round(amount * 100) / 100,
    installment,
    isStandingOrder: raw.isStandingOrder === true,
    sourceRow: Number.isInteger(raw.sourceRow) ? raw.sourceRow : 0,
  };
}

export type AnalyzeStatementResult =
  | { success: true; results: StatementLineResult[] }
  | { success: false; error: string };

export async function analyzeStatement(rawLines: StatementLine[]): Promise<AnalyzeStatementResult> {
  try {
    const userId = await requireUserId();
    await ensureUserBootstrap(userId);
    if (!Array.isArray(rawLines) || rawLines.length === 0) return { success: false, error: 'No lines' };
    if (rawLines.length > MAX_LINES) return { success: false, error: 'Too many lines' };
    const lines = rawLines.map(sanitizeLine).filter((l): l is StatementLine => l !== null);
    if (lines.length === 0) return { success: false, error: 'No valid lines' };

    const accountIds = await getUserAccountIds(userId);
    if (accountIds.length === 0) return { success: true, results: matchStatement({ lines, transactions: [], history: [], recurring: [] }) };

    const dayValues = lines.map((l) => parseDateInputToUtc(l.date)!.getTime());
    const from = new Date(Math.min(...dayValues) - MATCH_WINDOW_DAYS * DAY_MS);
    const to = new Date(Math.max(...dayValues) + MATCH_WINDOW_DAYS * DAY_MS);
    const historyFrom = addCalendarMonthsUtc(from, -HISTORY_MONTHS);
    const installmentTotals = lines.filter((l) => l.installment).map((l) => l.installment!.total);

    const select = {
      id: true,
      date: true,
      amount: true,
      description: true,
      installmentNumber: true,
      installmentTotal: true,
    } as const;
    const [windowRows, historyRows, installmentRows, recurringRows] = await Promise.all([
      prisma.transaction.findMany({ where: { accountId: { in: accountIds }, date: { gte: from, lte: to } }, select }),
      prisma.transaction.findMany({
        where: { accountId: { in: accountIds }, date: { gte: historyFrom, lt: from } },
        select,
      }),
      installmentTotals.length
        ? prisma.transaction.findMany({
            where: { accountId: { in: accountIds }, installmentTotal: { in: installmentTotals } },
            select,
          })
        : Promise.resolve([]),
      prisma.recurringTransaction.findMany({
        where: { accountId: { in: accountIds }, active: true },
        select: { id: true, amount: true, dayOfMonth: true, description: true, startDate: true },
      }),
    ]);

    const toPlain = (row: (typeof windowRows)[number]) => ({ ...row, date: toDateInputValueFromUtc(row.date) });
    const byId = new Map<string, ReturnType<typeof toPlain>>();
    for (const row of [...windowRows, ...installmentRows]) byId.set(row.id, toPlain(row));

    const results = matchStatement({
      lines,
      transactions: Array.from(byId.values()),
      history: historyRows.map(toPlain),
      recurring: recurringRows.map((r) => ({ ...r, startDate: toDateInputValueFromUtc(r.startDate) })),
    });
    await logActionMetric('statement_analyzed', userId, {
      lines: lines.length,
      missing: results.filter((r) => r.status === 'missing').length,
    });
    return { success: true, results };
  } catch {
    return { success: false, error: 'Failed to analyze statement' };
  }
}

export type StatementImportItem = {
  line: StatementLine;
  kind: SuggestionKind;
  category: string;
  accountId: string;
};

export type ImportStatementResult = { success: true; created: number } | { success: false; error: string };

export async function importStatementLines(items: StatementImportItem[]): Promise<ImportStatementResult> {
  try {
    const userId = await requireUserId();
    await ensureUserBootstrap(userId);
    if (!Array.isArray(items) || items.length === 0) return { success: false, error: 'Nothing selected' };
    if (items.length > MAX_LINES) return { success: false, error: 'Too many lines' };

    const checkedAccounts = new Set<string>();
    for (const item of items) {
      if (typeof item.accountId !== 'string' || !item.accountId) return { success: false, error: 'Missing account' };
      if (!checkedAccounts.has(item.accountId)) {
        await assertUserHasAccount(userId, item.accountId);
        checkedAccounts.add(item.accountId);
      }
    }

    let created = 0;
    await prisma.$transaction(async (db) => {
      for (const item of items) {
        const line = sanitizeLine(item.line);
        const category = typeof item.category === 'string' ? item.category.trim().slice(0, 60) : '';
        if (!line || !category) continue;
        const date = parseDateInputToUtc(line.date)!;
        const base = {
          amount: line.amount,
          description: line.description,
          accountId: item.accountId,
          category,
          paidByUserId: userId,
          attributedToUserId: userId,
        };

        if (item.kind === 'installment' && line.installment) {
          // The card shows the purchase date on every installment; installment N
          // lands N-1 months later. Add this one and the ones still to come.
          const groupId = randomUUID();
          const { number, total } = line.installment;
          const rows = [];
          for (let n = number; n <= total; n += 1) {
            rows.push({
              ...base,
              date: addCalendarMonthsUtc(date, n - 1),
              installmentGroupId: groupId,
              installmentNumber: n,
              installmentTotal: total,
            });
          }
          await db.transaction.createMany({ data: rows });
          created += rows.length;
          continue;
        }

        let recurringTransactionId: string | undefined;
        if (item.kind === 'recurring') {
          const dayOfMonth = date.getUTCDate();
          const nextRun =
            resolveMonthlyDate(date.getUTCFullYear(), date.getUTCMonth() + 1, dayOfMonth, 'ROLL_TO_LAST_DAY') ??
            new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 2, 1));
          const recurring = await db.recurringTransaction.create({
            data: {
              amount: line.amount,
              description: line.description,
              category,
              accountId: item.accountId,
              startDate: date,
              nextRun,
              dayOfMonth,
              monthPolicy: 'ROLL_TO_LAST_DAY',
              active: true,
            },
          });
          recurringTransactionId = recurring.id;
        }
        await db.transaction.create({ data: { ...base, date, recurringTransactionId } });
        created += 1;
      }
    });

    await logActionMetric('statement_imported', userId, { items: items.length, created });
    refreshAllViews(userId);
    return { success: true, created };
  } catch {
    return { success: false, error: 'Failed to import' };
  }
}
