/**
 * Turns one free-text (typed or spoken) line into Quick Add fields.
 *
 * Examples (Hebrew-first, English keywords also understood):
 *   "סופר 240 משותף"                 → 240, shared, one-time
 *   "נטפליקס 50 כל חודש"            → 50, monthly
 *   "מקרר 4800 ב-12 תשלומים"        → 4800, installments × 12
 *   "פיצה 90 נועה שילמה"            → 90, shared, paid by partner "נועה"
 *
 * Pure and framework-free so it can be unit-tested (tests/expense-parser.test.ts).
 * Anything the parser is unsure about is left `undefined` so the form keeps the
 * user's current choice instead of overwriting it.
 */

export type ParsedFrequency = 'once' | 'monthly' | 'installments';
export type ParsedScope = 'private' | 'shared';

export type ParsedExpense = {
  amount?: number;
  /** What's left of the line once amount and keywords are removed. */
  description: string;
  scope?: ParsedScope;
  frequency?: ParsedFrequency;
  /** Only set when frequency === 'installments'. */
  installments?: number;
  /** 'me', or the partner's display name exactly as passed in `partnerNames`. */
  paidBy?: 'me' | { partnerName: string };
};

export type ParseExpenseOptions = {
  /** Display names of the other members of the user's shared account(s). */
  partnerNames?: string[];
};

const HEBREW_NUMBER_WORDS: Record<string, number> = {
  'שניים': 2, 'שני': 2, 'שתיים': 2, 'שתי': 2,
  'שלושה': 3, 'שלוש': 3,
  'ארבעה': 4, 'ארבע': 4,
  'חמישה': 5, 'חמש': 5,
  'שישה': 6, 'שש': 6,
  'שבעה': 7, 'שבע': 7,
  'שמונה': 8,
  'תשעה': 9, 'תשע': 9,
  'עשרה': 10, 'עשר': 10,
  'שנים עשר': 12, 'שתים עשרה': 12, 'שנים עשרה': 12,
};

const MONTHLY_PATTERNS: RegExp[] = [
  /כל\s+חודש/,
  /חודשי(?:ת)?/,
  /הוראת\s+קבע/,
  /(?:^|\s)קבוע(?:ה)?(?=\s|$)/,
  /(?:^|\s)מנוי(?=\s|$)/,
  /\bmonthly\b/i,
  /\bevery\s+month\b/i,
];

const SHARED_PATTERNS: RegExp[] = [
  /(?:^|\s)משותף(?:ת)?(?=\s|$)/,
  /(?:^|\s)ביחד(?=\s|$)/,
  /(?:^|\s)לשנינו(?=\s|$)/,
  /(?:^|\s)של\s+שנינו(?=\s|$)/,
  /\bshared\b/i,
];

const PRIVATE_PATTERNS: RegExp[] = [
  /(?:^|\s)(?:פרטי|פרטית|אישי|אישית)(?=\s|$)/,
  /\bprivate\b/i,
  /\bpersonal\b/i,
];

/** "שילמתי" / "אני שילמתי" / "I paid" → me. */
const PAID_BY_ME_PATTERNS: RegExp[] = [/(?:אני\s+)?שילמתי/, /\bi\s+paid\b/i];

/** "היא שילמה" / "הוא שילם" / "בת הזוג שילמה" → the (single) partner. */
const PAID_BY_PARTNER_GENERIC: RegExp[] = [
  /(?:^|\s)(?:היא|הוא)\s+שילמ(?:ה)?(?=\s|$)/,
  /(?:^|\s)(?:בת|בן)\s+הזוג\s+שילמ(?:ה)?(?=\s|$)/,
  /(?:^|\s)שילמ(?:ה)?\s+(?:בת|בן)\s+הזוג(?=\s|$)/,
];

const CURRENCY_PATTERN = /(?:₪|ש["״']?ח|שקלים|שקל|nis|ils)/gi;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function removeMatch(text: string, pattern: RegExp): { text: string; matched: boolean } {
  const match = text.match(pattern);
  if (!match || match.index === undefined) return { text, matched: false };
  return {
    text: `${text.slice(0, match.index)} ${text.slice(match.index + match[0].length)}`,
    matched: true,
  };
}

function removeAny(text: string, patterns: RegExp[]): { text: string; matched: boolean } {
  let out = text;
  let matched = false;
  for (const p of patterns) {
    const r = removeMatch(out, p);
    out = r.text;
    matched = matched || r.matched;
  }
  return { text: out, matched };
}

/**
 * Parses a numeric token. A comma followed by exactly 3 digits is a thousands
 * separator ("1,200"); any other comma is a decimal point ("12,5" from the iOS
 * Hebrew keyboard).
 */
export function parseAmountToken(token: string): number | undefined {
  const cleaned = token.trim();
  if (!/^\d[\d,.]*$/.test(cleaned)) return undefined;
  let normalized = cleaned;
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(normalized)) {
    normalized = normalized.replace(/,/g, '');
  } else {
    normalized = normalized.replace(',', '.');
  }
  const value = Number(normalized);
  if (!Number.isFinite(value) || value <= 0) return undefined;
  return Math.round(value * 100) / 100;
}

function extractInstallments(text: string): { text: string; count?: number } {
  // "ב-12 תשלומים", "12 תשלומים", "בשלושה תשלומים", "in 3 payments"
  const digitMatch = text.match(/(?:ב[-־]?\s*)?(\d{1,2})\s*(?:תשלומים|payments|installments)/i);
  if (digitMatch && digitMatch.index !== undefined) {
    const count = Number(digitMatch[1]);
    const rest = `${text.slice(0, digitMatch.index)} ${text.slice(digitMatch.index + digitMatch[0].length)}`;
    return { text: rest.replace(/\bin\s*$/i, ' '), count: count >= 2 && count <= 60 ? count : undefined };
  }
  const words = Object.keys(HEBREW_NUMBER_WORDS).sort((a, b) => b.length - a.length);
  for (const word of words) {
    const re = new RegExp(`(?:^|\\s)ב?[-־]?${escapeRegExp(word)}\\s+תשלומים`);
    const m = text.match(re);
    if (m && m.index !== undefined) {
      return {
        text: `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}`,
        count: HEBREW_NUMBER_WORDS[word],
      };
    }
  }
  return { text };
}

function extractPaidByPartner(
  text: string,
  partnerNames: string[]
): { text: string; partnerName?: string } {
  for (const fullName of partnerNames) {
    const candidates = Array.from(
      new Set([fullName.trim(), fullName.trim().split(/\s+/)[0] ?? ''].filter((n) => n.length >= 2))
    );
    for (const name of candidates) {
      const n = escapeRegExp(name);
      const patterns = [
        new RegExp(`(?:^|\\s)${n}\\s+שילמ(?:ה)?(?=\\s|$)`, 'i'),
        new RegExp(`(?:^|\\s)שילמ(?:ה)?\\s+${n}(?=\\s|$)`, 'i'),
        new RegExp(`(?:^|\\s)${n}\\s+paid(?=\\s|$)`, 'i'),
        new RegExp(`(?:^|\\s)paid\\s+by\\s+${n}(?=\\s|$)`, 'i'),
      ];
      for (const p of patterns) {
        const r = removeMatch(text, p);
        if (r.matched) return { text: r.text, partnerName: fullName };
      }
    }
  }
  if (partnerNames.length === 1) {
    const r = removeAny(text, PAID_BY_PARTNER_GENERIC);
    if (r.matched) return { text: r.text, partnerName: partnerNames[0] };
  }
  return { text };
}

export function parseExpenseUtterance(input: string, options: ParseExpenseOptions = {}): ParsedExpense {
  const partnerNames = (options.partnerNames ?? []).filter((n) => n.trim().length > 0);
  let text = ` ${input.replace(/\s+/g, ' ').trim()} `;
  const result: ParsedExpense = { description: '' };

  // 1. Installments first, so "12 תשלומים" is never read as the amount.
  const inst = extractInstallments(text);
  text = inst.text;
  if (inst.count) {
    result.frequency = 'installments';
    result.installments = inst.count;
  }

  // 2. Who paid (implies a shared expense when it's the partner).
  const partner = extractPaidByPartner(text, partnerNames);
  text = partner.text;
  if (partner.partnerName) {
    result.paidBy = { partnerName: partner.partnerName };
    result.scope = 'shared';
  } else {
    const me = removeAny(text, PAID_BY_ME_PATTERNS);
    text = me.text;
    if (me.matched) result.paidBy = 'me';
  }

  // 3. Monthly / shared / private keywords.
  const monthly = removeAny(text, MONTHLY_PATTERNS);
  text = monthly.text;
  if (monthly.matched && !result.frequency) result.frequency = 'monthly';

  const shared = removeAny(text, SHARED_PATTERNS);
  text = shared.text;
  if (shared.matched) result.scope = 'shared';

  const priv = removeAny(text, PRIVATE_PATTERNS);
  text = priv.text;
  if (priv.matched && !result.scope) result.scope = 'private';

  // 4. Amount: first number token (currency signs may be glued to it).
  text = text.replace(CURRENCY_PATTERN, ' ');
  const amountMatch = text.match(/(?:^|\s)(\d[\d,.]*)(?=\s|$)/);
  if (amountMatch && amountMatch.index !== undefined) {
    const value = parseAmountToken(amountMatch[1] ?? '');
    if (value !== undefined) {
      result.amount = value;
      text = `${text.slice(0, amountMatch.index)} ${text.slice(amountMatch.index + amountMatch[0].length)}`;
    }
  }

  // 5. Whatever is left is the description (drop dangling connector words).
  result.description = text
    .replace(/(?:^|\s)(?:על|ב|של|for|on)(?=\s*$)/i, ' ')
    .replace(/^\s*(?:על|for)\s+/i, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.\-–]+|[\s,.\-–]+$/g, '')
    .trim();

  return result;
}
