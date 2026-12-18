/**
 * Turns the rows of a bank or credit-card export (CSV or XLSX, Hebrew or English
 * headers) into a clean list of expense lines.
 *
 * Israeli exports (Max, Isracard, Cal, bank current-account reports) put a few
 * title rows above the real header row, so we scan for the header instead of
 * assuming it is the first row.
 */

export type StatementCell = string | number | boolean | Date | null | undefined;

export type StatementLine = {
  /** Date-only, YYYY-MM-DD (UTC). */
  date: string;
  description: string;
  /** Positive ILS amount that left the account. */
  amount: number;
  /** "תשלום 2 מתוך 5" → { number: 2, total: 5 }. */
  installment: { number: number; total: number } | null;
  /** Bank / card marked it as a standing order (הוראת קבע). */
  isStandingOrder: boolean;
  /** 0-based index of the source row, for stable React keys. */
  sourceRow: number;
};

export type StatementParseResult = {
  lines: StatementLine[];
  /** Expense rows we could not read (bad date / amount). */
  skippedRows: number;
  /** Refunds and incoming money, ignored on purpose. */
  creditRows: number;
};

export class StatementFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StatementFormatError';
  }
}

type ColumnMap = {
  date: number;
  description: number;
  amount: number | null;
  debit: number | null;
  credit: number | null;
  details: number[];
};

const HEADER_SCAN_LIMIT = 40;

// Ordered by preference: the first keyword that matches a header wins.
const DATE_HEADERS = ['תאריך עסקה', 'תאריך רכישה', 'תאריך העסקה', 'transaction date', 'תאריך', 'date'];
const DESCRIPTION_HEADERS = [
  'שם בית העסק',
  'שם בית עסק',
  'בית העסק',
  'בית עסק',
  'שם העסק',
  'תיאור התנועה',
  'תיאור',
  'תאור',
  'הפעולה',
  'פעולה',
  'פירוט',
  'merchant',
  'description',
  'payee',
];
const AMOUNT_HEADERS = ['סכום חיוב', 'סכום החיוב', 'סכום לחיוב', 'charged amount', 'סכום עסקה', 'סכום', 'amount'];
const DEBIT_HEADERS = ['בחובה', 'חובה', 'debit'];
const CREDIT_HEADERS = ['בזכות', 'זכות', 'credit'];
const DETAIL_HEADERS = ['סוג עסקה', 'סוג העסקה', 'הערות', 'פרטים', 'פירוט נוסף', 'notes', 'type'];

const STANDING_ORDER_PATTERN = /הוראת\s*קבע|הו["״']ק|standing order|direct debit/i;
const INSTALLMENT_PATTERN = /תשלום\s*(\d+)\s*(?:מתוך|מ-?|\/)\s*(\d+)/;
const TOTAL_ROW_PATTERN = /^\s*(סה["״']?כ|סך הכל|total)/i;

function normalizeHeader(cell: StatementCell): string {
  if (cell === null || cell === undefined) return '';
  return String(cell).replace(/\s+/g, ' ').replace(/[:*]/g, '').trim().toLowerCase();
}

function findColumn(headers: string[], keywords: string[], taken: Set<number>): number | null {
  for (const keyword of keywords) {
    const exact = headers.findIndex((h, i) => !taken.has(i) && h === keyword);
    if (exact >= 0) return exact;
  }
  for (const keyword of keywords) {
    const partial = headers.findIndex((h, i) => !taken.has(i) && h.includes(keyword));
    if (partial >= 0) return partial;
  }
  return null;
}

function mapColumns(headerRow: StatementCell[]): ColumnMap | null {
  const headers = headerRow.map(normalizeHeader);
  const taken = new Set<number>();
  const date = findColumn(headers, DATE_HEADERS, taken);
  if (date === null) return null;
  taken.add(date);
  const description = findColumn(headers, DESCRIPTION_HEADERS, taken);
  if (description === null) return null;
  taken.add(description);
  const debit = findColumn(headers, DEBIT_HEADERS, taken);
  if (debit !== null) taken.add(debit);
  const credit = findColumn(headers, CREDIT_HEADERS, taken);
  if (credit !== null) taken.add(credit);
  const amount = debit === null ? findColumn(headers, AMOUNT_HEADERS, taken) : null;
  if (amount !== null) taken.add(amount);
  if (amount === null && debit === null) return null;

  const details: number[] = [];
  for (const keyword of DETAIL_HEADERS) {
    headers.forEach((h, i) => {
      if (!taken.has(i) && h.includes(keyword) && !details.includes(i)) details.push(i);
    });
  }
  return { date, description, amount, debit, credit, details };
}

export function parseStatementAmount(cell: StatementCell): number | null {
  if (typeof cell === 'number') return Number.isFinite(cell) ? cell : null;
  if (typeof cell !== 'string') return null;
  let text = cell.trim();
  if (!text) return null;
  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1);
  }
  if (text.endsWith('-')) {
    negative = true;
    text = text.slice(0, -1);
  }
  text = text.replace(/[₪$€\s\u200e\u200f]|ש["״]ח|nis|ils/gi, '');
  if (text.startsWith('-')) {
    negative = !negative;
    text = text.slice(1);
  }
  // "1.234,50" (European) → "1234.50"; "1,234.50" → "1234.50"; "12,5" → "12.5".
  if (/^\d{1,3}(\.\d{3})+,\d+$/.test(text)) text = text.replace(/\./g, '').replace(',', '.');
  else if (/^\d+,\d{1,2}$/.test(text)) text = text.replace(',', '.');
  else text = text.replace(/,/g, '');
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  const value = Number(text);
  return negative ? -value : value;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function toIsoDate(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** Accepts Date objects, Excel serial numbers and dd/mm/yyyy, dd.mm.yy, yyyy-mm-dd strings. */
export function parseStatementDate(cell: StatementCell): string | null {
  if (cell instanceof Date) {
    if (Number.isNaN(cell.getTime())) return null;
    return toIsoDate(cell.getUTCFullYear(), cell.getUTCMonth() + 1, cell.getUTCDate());
  }
  if (typeof cell === 'number') {
    // Excel serial day (1900 system). 25569 = 1970-01-01.
    if (cell < 20000 || cell > 80000) return null;
    const date = new Date(Math.round((cell - 25569) * 86400000));
    return toIsoDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
  }
  if (typeof cell !== 'string') return null;
  const text = cell.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text);
  if (iso) return toIsoDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(text);
  if (dmy) {
    let year = Number(dmy[3]);
    if (year < 100) year += 2000;
    return toIsoDate(year, Number(dmy[2]), Number(dmy[1]));
  }
  return null;
}

function cellText(cell: StatementCell): string {
  if (cell === null || cell === undefined) return '';
  if (cell instanceof Date) return '';
  return String(cell).replace(/\s+/g, ' ').trim();
}

/**
 * Parse every row of one sheet / CSV file. Throws StatementFormatError when no
 * header row with a date, description and amount column can be found.
 */
export function parseStatementRows(rows: StatementCell[][]): StatementParseResult {
  let headerIndex = -1;
  let columns: ColumnMap | null = null;
  for (let i = 0; i < Math.min(rows.length, HEADER_SCAN_LIMIT); i += 1) {
    columns = mapColumns(rows[i] ?? []);
    if (columns) {
      headerIndex = i;
      break;
    }
  }
  if (!columns) {
    throw new StatementFormatError('לא מצאנו שורת כותרות עם תאריך, תיאור וסכום');
  }
  const map = columns;

  type Raw = { index: number; date: string | null; description: string; value: number | null; details: string };
  const raws: Raw[] = [];
  for (let i = headerIndex + 1; i < rows.length; i += 1) {
    const row = rows[i] ?? [];
    const description = cellText(row[map.description]);
    const dateCell = row[map.date];
    if (!description && (dateCell === null || dateCell === undefined || dateCell === '')) continue;
    if (TOTAL_ROW_PATTERN.test(description) || TOTAL_ROW_PATTERN.test(cellText(dateCell))) continue;

    let value: number | null;
    if (map.debit !== null) {
      const debit = parseStatementAmount(row[map.debit]);
      const credit = map.credit !== null ? parseStatementAmount(row[map.credit]) : null;
      if (debit && debit !== 0) value = -Math.abs(debit);
      else if (credit && credit !== 0) value = Math.abs(credit);
      else value = null;
    } else {
      value = parseStatementAmount(row[map.amount ?? -1]);
    }
    const details = map.details.map((c) => cellText(row[c])).filter(Boolean).join(' ');
    raws.push({ index: i, date: parseStatementDate(dateCell), description, value, details });
  }

  // A single signed amount column: card exports list charges as positive,
  // bank exports list them as negative. Whichever sign dominates is "expense".
  let expenseSign = 1;
  if (map.debit !== null) {
    expenseSign = -1;
  } else {
    const negatives = raws.filter((r) => r.value !== null && r.value < 0).length;
    const positives = raws.filter((r) => r.value !== null && r.value > 0).length;
    expenseSign = negatives > positives ? -1 : 1;
  }

  const lines: StatementLine[] = [];
  let skippedRows = 0;
  let creditRows = 0;
  for (const raw of raws) {
    if (raw.date === null || raw.value === null || raw.value === 0 || !raw.description) {
      skippedRows += 1;
      continue;
    }
    if (Math.sign(raw.value) !== expenseSign) {
      creditRows += 1;
      continue;
    }
    const haystack = `${raw.description} ${raw.details}`;
    const installmentMatch = INSTALLMENT_PATTERN.exec(haystack);
    const installment =
      installmentMatch && Number(installmentMatch[2]) >= 2
        ? { number: Number(installmentMatch[1]), total: Number(installmentMatch[2]) }
        : null;
    lines.push({
      date: raw.date,
      description: raw.description,
      amount: Math.round(Math.abs(raw.value) * 100) / 100,
      installment,
      isStandingOrder: STANDING_ORDER_PATTERN.test(haystack),
      sourceRow: raw.index,
    });
  }
  return { lines, skippedRows, creditRows };
}
