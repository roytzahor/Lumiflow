import { describe, expect, it } from 'vitest';
import { parseAmountToken, parseExpenseUtterance } from '@/lib/expense-parser';

describe('parseAmountToken', () => {
  it('reads plain, decimal-comma and thousands-comma amounts', () => {
    expect(parseAmountToken('240')).toBe(240);
    expect(parseAmountToken('12,5')).toBe(12.5);
    expect(parseAmountToken('12.50')).toBe(12.5);
    expect(parseAmountToken('1,200')).toBe(1200);
    expect(parseAmountToken('12,000.5')).toBe(12000.5);
  });

  it('rejects zero and non-numbers', () => {
    expect(parseAmountToken('0')).toBeUndefined();
    expect(parseAmountToken('abc')).toBeUndefined();
  });
});

describe('parseExpenseUtterance', () => {
  it('parses a simple one-time expense', () => {
    expect(parseExpenseUtterance('קפה 18')).toEqual({ amount: 18, description: 'קפה' });
  });

  it('strips currency words and signs', () => {
    expect(parseExpenseUtterance('סופר 240 ש״ח').amount).toBe(240);
    expect(parseExpenseUtterance('₪240 סופר')).toMatchObject({ amount: 240, description: 'סופר' });
    expect(parseExpenseUtterance('דלק 300 שקל')).toMatchObject({ amount: 300, description: 'דלק' });
  });

  it('detects shared and private scope', () => {
    expect(parseExpenseUtterance('סופר 240 משותף')).toMatchObject({ amount: 240, scope: 'shared', description: 'סופר' });
    expect(parseExpenseUtterance('ארוחה ביחד 300').scope).toBe('shared');
    expect(parseExpenseUtterance('בגדים 150 פרטי')).toMatchObject({ scope: 'private', description: 'בגדים' });
  });

  it('detects monthly expenses', () => {
    expect(parseExpenseUtterance('נטפליקס 50 כל חודש')).toMatchObject({
      amount: 50,
      frequency: 'monthly',
      description: 'נטפליקס',
    });
    expect(parseExpenseUtterance('שכר דירה 5200 קבוע משותף')).toMatchObject({
      amount: 5200,
      frequency: 'monthly',
      scope: 'shared',
      description: 'שכר דירה',
    });
    expect(parseExpenseUtterance('gym 200 monthly').frequency).toBe('monthly');
  });

  it('reads installments without mistaking the count for the amount', () => {
    expect(parseExpenseUtterance('מקרר 4800 ב-12 תשלומים')).toMatchObject({
      amount: 4800,
      frequency: 'installments',
      installments: 12,
      description: 'מקרר',
    });
    expect(parseExpenseUtterance('ב-3 תשלומים ספה 3000')).toMatchObject({ amount: 3000, installments: 3 });
    expect(parseExpenseUtterance('טלוויזיה 2400 בשלושה תשלומים')).toMatchObject({ installments: 3, amount: 2400 });
  });

  it('detects the partner as payer and marks it shared', () => {
    const r = parseExpenseUtterance('פיצה 90 נועה שילמה', { partnerNames: ['נועה כהן'] });
    expect(r).toMatchObject({ amount: 90, scope: 'shared', paidBy: { partnerName: 'נועה כהן' }, description: 'פיצה' });

    const r2 = parseExpenseUtterance('שילמה נועה 120 על סופר', { partnerNames: ['נועה'] });
    expect(r2).toMatchObject({ amount: 120, paidBy: { partnerName: 'נועה' }, description: 'סופר' });
  });

  it('understands generic "she paid" only when there is exactly one partner', () => {
    expect(parseExpenseUtterance('מונית 60 היא שילמה', { partnerNames: ['נועה'] }).paidBy).toEqual({ partnerName: 'נועה' });
    expect(parseExpenseUtterance('מונית 60 היא שילמה', { partnerNames: ['נועה', 'דנה'] }).paidBy).toBeUndefined();
  });

  it('detects "I paid"', () => {
    expect(parseExpenseUtterance('אני שילמתי 80 מסעדה')).toMatchObject({ paidBy: 'me', amount: 80, description: 'מסעדה' });
  });

  it('leaves unknown fields undefined', () => {
    const r = parseExpenseUtterance('משהו');
    expect(r.amount).toBeUndefined();
    expect(r.scope).toBeUndefined();
    expect(r.frequency).toBeUndefined();
    expect(r.description).toBe('משהו');
  });
});
