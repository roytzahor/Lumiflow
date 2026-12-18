/**
 * Compares parsed statement lines with what the user already logged in
 * LumiFlow, and suggests how to add the lines that are missing.
 *
 * Pure: the caller loads the existing rows (see lib/server) and passes plain data.
 */
import { detectCategory } from '@/lib/category-dictionary';
import type { StatementLine } from './parse';

export type ExistingTransaction = {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  amount: number;
  description: string | null;
  installmentNumber: number | null;
  installmentTotal: number | null;
};

export type ExistingRecurring = {
  id: string;
  amount: number;
  dayOfMonth: number;
  description: string | null;
  /** YYYY-MM-DD. The rule only generates charges from this date on. */
  startDate: string;
};

export type SuggestionKind = 'one-time' | 'recurring' | 'installment';

export type RecurringReason = 'standing-order' | 'subscription' | 'seen-before';

export type StatementLineResult =
  | { line: StatementLine; status: 'matched'; transactionId: string }
  | { line: StatementLine; status: 'covered-by-recurring'; recurringId: string }
  | {
      line: StatementLine;
      status: 'missing';
      suggestion: {
        kind: SuggestionKind;
        category: string | null;
        recurringReason: RecurringReason | null;
      };
    };

export type StatementMatchInput = {
  lines: StatementLine[];
  /** Transactions around the statement period (a few days either side is enough). */
  transactions: ExistingTransaction[];
  /** Transactions from earlier months, used to spot repeating merchants. */
  history: ExistingTransaction[];
  recurring: ExistingRecurring[];
};

const MAX_DAY_GAP = 4;
const DAY_MS = 86_400_000;

// Merchants that are almost always a monthly charge.
const SUBSCRIPTION_KEYWORDS = [
  'netflix',
  'נטפליקס',
  'spotify',
  'ספוטיפיי',
  'apple.com',
  'icloud',
  'google one',
  'youtube',
  'disney',
  'amazon prime',
  'chatgpt',
  'openai',
  'claude',
  'anthropic',
  'סלקום',
  'cellcom',
  'פרטנר',
  'partner',
  'פלאפון',
  'pelephone',
  'הוט',
  'hot mobile',
  ' yes ',
  'בזק',
  'bezeq',
  'גולן טלקום',
  'חשמל',
  'חברת החשמל',
  'ארנונה',
  'עירית',
  'עיריית',
  'מי ',
  'תאגיד מים',
  'ביטוח',
  'הראל',
  'מגדל',
  'כלל ביטוח',
  'הפניקס',
  'מנורה',
  'ועד בית',
  'הולמס פלייס',
  'חדר כושר',
  'קופת חולים',
  'מכבי',
  'כללית',
  'מאוחדת',
  'לאומית',
];

function dayNumber(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

function amountsClose(a: number, b: number, tolerance = 0.02): boolean {
  return Math.abs(a - b) <= Math.max(1, Math.max(a, b) * tolerance);
}

/** "NETFLIX.COM  866-579" → "netflix com" — the merchant part, for loose comparisons. */
export function merchantKey(description: string | null): string {
  if (!description) return '';
  return description
    .toLowerCase()
    .replace(/[0-9]/g, ' ')
    .replace(/[^a-z\u0590-\u05ff\s]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 1)
    .slice(0, 2)
    .join(' ');
}

function sameMerchant(a: string | null, b: string | null): boolean {
  const ka = merchantKey(a);
  const kb = merchantKey(b);
  if (!ka || !kb) return false;
  return ka === kb || ka.includes(kb) || kb.includes(ka);
}

function isSubscriptionMerchant(description: string): boolean {
  const text = ` ${description.toLowerCase()} `;
  return SUBSCRIPTION_KEYWORDS.some((keyword) => text.includes(keyword));
}

function dayGapOfMonth(lineDate: string, dayOfMonth: number): number {
  const day = Number(lineDate.slice(8, 10));
  const gap = Math.abs(day - dayOfMonth);
  return Math.min(gap, 31 - gap);
}

export function matchStatement(input: StatementMatchInput): StatementLineResult[] {
  const { lines, transactions, history, recurring } = input;
  const results: (StatementLineResult | null)[] = lines.map(() => null);
  const usedTransactions = new Set<string>();

  // 1. Pair statement lines with logged transactions, best pairs first.
  type Pair = { lineIndex: number; txId: string; score: number };
  const pairs: Pair[] = [];
  lines.forEach((line, lineIndex) => {
    for (const tx of transactions) {
      if (!amountsClose(line.amount, tx.amount)) continue;
      const similar = sameMerchant(line.description, tx.description);
      if (line.installment && tx.installmentTotal === line.installment.total) {
        // Card exports keep the original purchase date on every installment,
        // so only the installment number has to line up.
        if (tx.installmentNumber === line.installment.number) {
          pairs.push({ lineIndex, txId: tx.id, score: similar ? -10 : 0 });
        }
        continue;
      }
      const gap = Math.abs(dayNumber(line.date) - dayNumber(tx.date));
      if (gap > MAX_DAY_GAP) continue;
      const score = gap * 10 + Math.abs(line.amount - tx.amount) - (similar ? 15 : 0);
      pairs.push({ lineIndex, txId: tx.id, score });
    }
  });
  pairs.sort((a, b) => a.score - b.score);
  for (const pair of pairs) {
    if (results[pair.lineIndex] || usedTransactions.has(pair.txId)) continue;
    usedTransactions.add(pair.txId);
    results[pair.lineIndex] = { line: lines[pair.lineIndex], status: 'matched', transactionId: pair.txId };
  }

  // 2. Unmatched lines that an active recurring rule already covers.
  const usedRecurring = new Set<string>();
  lines.forEach((line, index) => {
    if (results[index]) return;
    const rule = recurring.find(
      (r) =>
        !usedRecurring.has(r.id) &&
        r.startDate <= line.date &&
        amountsClose(line.amount, r.amount, 0.1) &&
        (sameMerchant(line.description, r.description) || dayGapOfMonth(line.date, r.dayOfMonth) <= MAX_DAY_GAP),
    );
    if (rule) {
      usedRecurring.add(rule.id);
      results[index] = { line, status: 'covered-by-recurring', recurringId: rule.id };
    }
  });

  // 3. Everything else is missing: suggest one-time, installment or recurring.
  return lines.map((line, index) => {
    const existing = results[index];
    if (existing) return existing;
    const category = detectCategory(line.description)?.name ?? null;
    if (line.installment) {
      return { line, status: 'missing', suggestion: { kind: 'installment', category, recurringReason: null } };
    }
    let recurringReason: RecurringReason | null = null;
    if (line.isStandingOrder) recurringReason = 'standing-order';
    else if (isSubscriptionMerchant(line.description)) recurringReason = 'subscription';
    else if (
      history.some(
        (tx) =>
          tx.date.slice(0, 7) !== line.date.slice(0, 7) &&
          sameMerchant(line.description, tx.description) &&
          amountsClose(line.amount, tx.amount, 0.1),
      )
    ) {
      recurringReason = 'seen-before';
    }
    return {
      line,
      status: 'missing',
      suggestion: { kind: recurringReason ? 'recurring' : 'one-time', category, recurringReason },
    };
  });
}
