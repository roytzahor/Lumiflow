import { describe, expect, it } from 'vitest';
import { parseCsv } from '@/lib/statement-import/csv';
import {
  parseStatementAmount,
  parseStatementDate,
  parseStatementRows,
  StatementFormatError,
  type StatementLine,
} from '@/lib/statement-import/parse';
import { matchStatement, merchantKey, type ExistingTransaction } from '@/lib/statement-import/match';

describe('parseCsv', () => {
  it('strips BOM, handles quotes and detects semicolons', () => {
    const rows = parseCsv('\ufeffa;b\r\n"x;1";"say ""hi"""\n\n');
    expect(rows).toEqual([
      ['a', 'b'],
      ['x;1', 'say "hi"'],
    ]);
  });
});

describe('parseStatementAmount', () => {
  it.each([
    ['1,234.50', 1234.5],
    ['₪ 45.90', 45.9],
    ['-45', -45],
    ['45.00-', -45],
    ['(12)', -12],
    ['12,5', 12.5],
    ['1.234,50', 1234.5],
    ['', null],
    ['abc', null],
  ])('%s → %s', (input, expected) => {
    expect(parseStatementAmount(input)).toBe(expected);
  });
});

describe('parseStatementDate', () => {
  it('reads common formats', () => {
    expect(parseStatementDate('05/11/2026')).toBe('2026-11-05');
    expect(parseStatementDate('5.11.26')).toBe('2026-11-05');
    expect(parseStatementDate('2026-11-05')).toBe('2026-11-05');
    expect(parseStatementDate(new Date(Date.UTC(2026, 10, 5)))).toBe('2026-11-05');
    expect(parseStatementDate(46331)).toBe('2026-11-05');
    expect(parseStatementDate('31/02/2026')).toBeNull();
  });
});

describe('parseStatementRows', () => {
  it('finds the header under title rows in a credit-card export', () => {
    const rows = [
      ['פירוט עסקאות לכרטיס 1234'],
      [],
      ['תאריך עסקה', 'שם בית העסק', 'קטגוריה', 'סוג עסקה', 'סכום עסקה', 'סכום חיוב', 'הערות'],
      ['01/11/2026', 'שופרסל דיל', 'מזון', 'רגילה', '250.40', '250.40', ''],
      ['03/11/2026', 'NETFLIX.COM', 'פנאי', 'הוראת קבע', '54.90', '54.90', ''],
      ['10/09/2026', 'KSP', 'מחשבים', 'תשלומים', '1,200.00', '400.00', 'תשלום 3 מתוך 3'],
      ['12/11/2026', 'זיכוי - ZARA', 'ביגוד', 'זיכוי', '-100', '-100', ''],
      ['', 'סה"כ', '', '', '', '805.30', ''],
    ];
    const result = parseStatementRows(rows);
    expect(result.creditRows).toBe(1);
    expect(result.lines.map((l) => [l.date, l.description, l.amount])).toEqual([
      ['2026-11-01', 'שופרסל דיל', 250.4],
      ['2026-11-03', 'NETFLIX.COM', 54.9],
      ['2026-09-10', 'KSP', 400],
    ]);
    expect(result.lines[1].isStandingOrder).toBe(true);
    expect(result.lines[2].installment).toEqual({ number: 3, total: 3 });
  });

  it('reads a bank export with debit / credit columns', () => {
    const rows = [
      ['תאריך', 'תאריך ערך', 'תיאור', 'אסמכתא', 'חובה', 'זכות', 'יתרה'],
      ['02/11/2026', '02/11/2026', 'חברת החשמל', '111', '320.00', '', '5000'],
      ['05/11/2026', '05/11/2026', 'משכורת', '222', '', '12000', '17000'],
    ];
    const result = parseStatementRows(rows);
    expect(result.lines).toHaveLength(1);
    expect(result.lines[0]).toMatchObject({ description: 'חברת החשמל', amount: 320, date: '2026-11-02' });
    expect(result.creditRows).toBe(1);
  });

  it('treats negatives as expenses when they dominate a signed column', () => {
    const rows = [
      ['Date', 'Description', 'Amount'],
      ['2026-11-01', 'Rent', '-5000'],
      ['2026-11-02', 'Coffee', '-14'],
      ['2026-11-10', 'Salary', '9000'],
    ];
    const result = parseStatementRows(rows);
    expect(result.lines.map((l) => l.amount)).toEqual([5000, 14]);
  });

  it('throws a readable error when no header row exists', () => {
    expect(() => parseStatementRows([['a', 'b'], ['1', '2']])).toThrow(StatementFormatError);
  });
});

function line(partial: Partial<StatementLine> & Pick<StatementLine, 'date' | 'description' | 'amount'>): StatementLine {
  return { installment: null, isStandingOrder: false, sourceRow: 0, ...partial };
}

function tx(partial: Partial<ExistingTransaction> & Pick<ExistingTransaction, 'id' | 'date' | 'amount'>): ExistingTransaction {
  return { description: null, installmentNumber: null, installmentTotal: null, ...partial };
}

describe('matchStatement', () => {
  it('matches logged transactions and flags the missing ones', () => {
    const results = matchStatement({
      lines: [
        line({ date: '2026-11-01', description: 'שופרסל דיל', amount: 250.4 }),
        line({ date: '2026-11-04', description: 'ארומה', amount: 32 }),
      ],
      transactions: [tx({ id: 't1', date: '2026-11-02', amount: 250, description: 'סופר' })],
      history: [],
      recurring: [],
    });
    expect(results[0]).toMatchObject({ status: 'matched', transactionId: 't1', confidence: 'weak' });
    expect(results[1]).toMatchObject({ status: 'missing', suggestion: { kind: 'one-time' } });
  });

  it('uses each logged transaction only once', () => {
    const results = matchStatement({
      lines: [
        line({ date: '2026-11-01', description: 'קפה', amount: 14 }),
        line({ date: '2026-11-01', description: 'קפה', amount: 14 }),
      ],
      transactions: [tx({ id: 't1', date: '2026-11-01', amount: 14 })],
      history: [],
      recurring: [],
    });
    expect(results.map((r) => r.status)).toEqual(['matched', 'missing']);
  });

  it('does not match when dates are far apart', () => {
    const [result] = matchStatement({
      lines: [line({ date: '2026-11-20', description: 'x', amount: 100 })],
      transactions: [tx({ id: 't1', date: '2026-11-01', amount: 100 })],
      history: [],
      recurring: [],
    });
    expect(result.status).toBe('missing');
  });

  it('matches installments by number, ignoring the original purchase date', () => {
    const [result] = matchStatement({
      lines: [line({ date: '2026-09-10', description: 'KSP', amount: 400, installment: { number: 3, total: 3 } })],
      transactions: [tx({ id: 'i3', date: '2026-11-10', amount: 400, installmentNumber: 3, installmentTotal: 3 })],
      history: [],
      recurring: [],
    });
    expect(result).toMatchObject({ status: 'matched', transactionId: 'i3' });
  });

  it('treats a line as covered when an active recurring rule fits', () => {
    const [result] = matchStatement({
      lines: [line({ date: '2026-11-03', description: 'NETFLIX.COM', amount: 54.9 })],
      transactions: [],
      history: [],
      recurring: [{ id: 'r1', amount: 54.9, dayOfMonth: 3, description: 'Netflix', startDate: '2026-01-03' }],
    });
    expect(result).toMatchObject({ status: 'covered-by-recurring', recurringId: 'r1' });
  });

  it('ignores recurring rules that start after the charge', () => {
    const [result] = matchStatement({
      lines: [line({ date: '2026-11-03', description: 'NETFLIX.COM', amount: 54.9 })],
      transactions: [],
      history: [],
      recurring: [{ id: 'r1', amount: 54.9, dayOfMonth: 3, description: 'Netflix', startDate: '2026-12-03' }],
    });
    expect(result.status).toBe('missing');
  });

  it('suggests recurring for standing orders, subscriptions and repeat merchants', () => {
    const results = matchStatement({
      lines: [
        line({ date: '2026-11-02', description: 'גן ילדים', amount: 1500, isStandingOrder: true }),
        line({ date: '2026-11-03', description: 'SPOTIFY P1234', amount: 21.9 }),
        line({ date: '2026-11-15', description: 'מספרת דוד', amount: 80 }),
        line({ date: '2026-11-15', description: 'KSP', amount: 400, installment: { number: 1, total: 3 } }),
      ],
      transactions: [],
      history: [tx({ id: 'h1', date: '2026-10-14', amount: 80, description: 'מספרת דוד' })],
      recurring: [],
    });
    expect(results.map((r) => (r.status === 'missing' ? [r.suggestion.kind, r.suggestion.recurringReason] : r.status))).toEqual([
      ['recurring', 'standing-order'],
      ['recurring', 'subscription'],
      ['recurring', 'seen-before'],
      ['installment', null],
    ]);
  });

  it('suggests a category from the dictionary', () => {
    const [result] = matchStatement({
      lines: [line({ date: '2026-11-02', description: 'חברת החשמל', amount: 320 })],
      transactions: [],
      history: [],
      recurring: [],
    });
    expect(result.status === 'missing' && result.suggestion.category).toBe('חשבונות');
  });
});

describe('matchStatement confidence', () => {
  it('marks a match strong when the business name is the same', () => {
    const [result] = matchStatement({
      lines: [line({ date: '2026-12-01', description: 'שופרסל דיל', amount: 250.4 })],
      transactions: [tx({ id: 't1', date: '2026-12-03', amount: 248, description: 'שופרסל' })],
      history: [],
      recurring: [],
    });
    expect(result).toMatchObject({
      status: 'matched',
      confidence: 'strong',
      matchedTransaction: { description: 'שופרסל', amount: 248 },
    });
  });

  it('does not hide an installment behind a different expense with a similar amount (IKEA bug)', () => {
    const [result] = matchStatement({
      lines: [line({ date: '2026-12-02', description: 'IKEA', amount: 300, installment: { number: 2, total: 5 } })],
      transactions: [tx({ id: 't1', date: '2026-12-03', amount: 306, description: 'קניית ציוד לבית' })],
      history: [],
      recurring: [],
    });
    expect(result.status).toBe('missing');
  });

  it('needs a near-exact amount and date when names differ', () => {
    const results = matchStatement({
      lines: [
        line({ date: '2026-12-02', description: 'IKEA', amount: 300 }),
        line({ date: '2026-12-02', description: 'ארומה', amount: 30 }),
      ],
      transactions: [
        tx({ id: 't1', date: '2026-12-03', amount: 306, description: 'קניית ציוד לבית' }),
        tx({ id: 't2', date: '2026-12-02', amount: 30, description: 'קפה' }),
      ],
      history: [],
      recurring: [],
    });
    expect(results[0].status).toBe('missing');
    expect(results[1]).toMatchObject({ status: 'matched', transactionId: 't2', confidence: 'weak' });
  });

  it('prefers the same-name expense over a closer-dated different one', () => {
    const [result] = matchStatement({
      lines: [line({ date: '2026-12-02', description: 'IKEA', amount: 300 })],
      transactions: [
        tx({ id: 'other', date: '2026-12-02', amount: 300, description: 'מתנה' }),
        tx({ id: 'ikea', date: '2026-12-05', amount: 300, description: 'איקאה IKEA' }),
      ],
      history: [],
      recurring: [],
    });
    expect(result).toMatchObject({ transactionId: 'ikea', confidence: 'strong' });
  });

  it('treats a differently named recurring rule as a weak match only when amount and day agree', () => {
    const results = matchStatement({
      lines: [
        line({ date: '2026-12-10', description: 'פרטנר', amount: 99 }),
        line({ date: '2026-12-20', description: 'גן', amount: 99 }),
      ],
      transactions: [],
      history: [],
      recurring: [{ id: 'r1', amount: 99, dayOfMonth: 10, description: 'טלפון', startDate: '2026-01-10' }],
    });
    expect(results[0]).toMatchObject({ status: 'covered-by-recurring', confidence: 'weak' });
    expect(results[1].status).toBe('missing');
  });
});

describe('merchantKey', () => {
  it('drops digits and punctuation', () => {
    expect(merchantKey('NETFLIX.COM 866-579')).toBe('netflix com');
  });
});
