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

export type LineSuggestion = {
  kind: SuggestionKind;
  category: string | null;
  recurringReason: RecurringReason | null;
};

/**
 * strong: same business name (or a card installment with the same number).
 * weak: only amount and date line up, and the names differ. The UI asks the
 * user to confirm these instead of hiding them as "already logged".
 */
export type MatchConfidence = 'strong' | 'weak';

export type StatementLineResult =
  | {
      line: StatementLine;
      status: 'matched';
      transactionId: string;
      matchedTransaction: Pick<ExistingTransaction, 'date' | 'amount' | 'description'>;
      confidence: MatchConfidence;
      suggestion: LineSuggestion;
    }
  | {
      line: StatementLine;
      status: 'covered-by-recurring';
      recurringId: string;
      matchedRecurring: Pick<ExistingRecurring, 'amount' | 'dayOfMonth' | 'description'>;
      confidence: MatchConfidence;
      suggestion: LineSuggestion;
    }
  | { line: StatementLine; status: 'missing'; suggestion: LineSuggestion };

export type StatementMatchInput = {
  lines: StatementLine[];
  /** Transactions around the statement period (a few days either side is enough). */
  transactions: ExistingTransaction[];
  /** Transactions from earlier months, used to spot repeating merchants. */
  history: ExistingTransaction[];
  recurring: ExistingRecurring[];
};

const MAX_DAY_GAP = 4;
/** When the business names differ, amount and date must agree much more tightly. */
const WEAK_MAX_DAY_GAP = 2;
const WEAK_MAX_AMOUNT_GAP = 1;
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
  type Pair = { lineIndex: number; tx: ExistingTransaction; score: number; confidence: MatchConfidence };
  const pairs: Pair[] = [];
  lines.forEach((line, lineIndex) => {
    for (const tx of transactions) {
      if (!amountsClose(line.amount, tx.amount)) continue;
      const similar = sameMerchant(line.description, tx.description);
      if (line.installment && tx.installmentTotal === line.installment.total) {
        // Card exports keep the original purchase date on every installment,
        // so only the installment number has to line up.
        if (tx.installmentNumber === line.installment.number) {
          pairs.push({ lineIndex, tx, score: similar ? -10 : 0, confidence: 'strong' });
        }
        continue;
      }
      // An installment charge is never the same as a plain expense with another name.
      if (line.installment && !similar) continue;
      const gap = Math.abs(dayNumber(line.date) - dayNumber(tx.date));
      const amountGap = Math.abs(line.amount - tx.amount);
      if (similar) {
        if (gap > MAX_DAY_GAP) continue;
        pairs.push({ lineIndex, tx, score: gap * 10 + amountGap - 100, confidence: 'strong' });
      } else {
        if (gap > WEAK_MAX_DAY_GAP || amountGap > WEAK_MAX_AMOUNT_GAP) continue;
        pairs.push({ lineIndex, tx, score: gap * 10 + amountGap, confidence: 'weak' });
      }
    }
  });
  pairs.sort((a, b) => a.score - b.score);
  for (const pair of pairs) {
    if (results[pair.lineIndex] || usedTransactions.has(pair.tx.id)) continue;
    usedTransactions.add(pair.tx.id);
    const line = lines[pair.lineIndex];
    results[pair.lineIndex] = {
      line,
      status: 'matched',
      transactionId: pair.tx.id,
      matchedTransaction: { date: pair.tx.date, amount: pair.tx.amount, description: pair.tx.description },
      confidence: pair.confidence,
      suggestion: suggest(line, history),
    };
  }

  // 2. Unmatched lines that an active recurring rule already covers.
  const usedRecurring = new Set<string>();
  lines.forEach((line, index) => {
    if (results[index]) return;
    let best: { rule: ExistingRecurring; confidence: MatchConfidence } | null = null;
    for (const rule of recurring) {
      if (usedRecurring.has(rule.id) || rule.startDate > line.date) continue;
      if (sameMerchant(line.description, rule.description)) {
        if (amountsClose(line.amount, rule.amount, 0.1)) {
          best = { rule, confidence: 'strong' };
          break;
        }
      } else if (
        !best &&
        !line.installment &&
        Math.abs(line.amount - rule.amount) <= WEAK_MAX_AMOUNT_GAP &&
        dayGapOfMonth(line.date, rule.dayOfMonth) <= WEAK_MAX_DAY_GAP
      ) {
        best = { rule, confidence: 'weak' };
      }
    }
    if (best) {
      usedRecurring.add(best.rule.id);
      results[index] = {
        line,
        status: 'covered-by-recurring',
        recurringId: best.rule.id,
        matchedRecurring: {
          amount: best.rule.amount,
          dayOfMonth: best.rule.dayOfMonth,
          description: best.rule.description,
        },
        confidence: best.confidence,
        suggestion: suggest(line, history),
      };
    }
  });

  // 3. Everything else is missing: suggest one-time, installment or recurring.
  return lines.map((line, index) => results[index] ?? { line, status: 'missing', suggestion: suggest(line, history) });
}

function suggest(line: StatementLine, history: ExistingTransaction[]): LineSuggestion {
  const category = detectCategory(line.description)?.name ?? null;
  if (line.installment) return { kind: 'installment', category, recurringReason: null };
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
  return { kind: recurringReason ? 'recurring' : 'one-time', category, recurringReason };
}
