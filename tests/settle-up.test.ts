import { describe, expect, it } from 'vitest';
import { computeNetBalances, computeShareRatios, suggestTransfers } from '@/lib/settle-up';

const roy = 'roy';
const noa = 'noa';

describe('computeShareRatios', () => {
  it('splits equally when nobody pledged', () => {
    const r = computeShareRatios([{ userId: roy, monthlyAmount: 0 }, { userId: noa, monthlyAmount: 0 }]);
    expect(r.get(roy)).toBe(0.5);
    expect(r.get(noa)).toBe(0.5);
  });

  it('follows contribution plans', () => {
    const r = computeShareRatios([{ userId: roy, monthlyAmount: 6000 }, { userId: noa, monthlyAmount: 4000 }]);
    expect(r.get(roy)).toBeCloseTo(0.6);
    expect(r.get(noa)).toBeCloseTo(0.4);
  });
});

describe('computeNetBalances', () => {
  const equal = [{ userId: roy, monthlyAmount: 0 }, { userId: noa, monthlyAmount: 0 }];

  it('the payer is owed the other half on an equal split', () => {
    const net = computeNetBalances(equal, [{ amount: 200, paidByUserId: roy }]);
    expect(net.get(roy)).toBe(100);
    expect(net.get(noa)).toBe(-100);
  });

  it('nets out expenses paid by both', () => {
    const net = computeNetBalances(equal, [
      { amount: 200, paidByUserId: roy },
      { amount: 120, paidByUserId: noa },
    ]);
    expect(net.get(roy)).toBe(40);
    expect(net.get(noa)).toBe(-40);
  });

  it('uses plan ratios for fair share', () => {
    const net = computeNetBalances(
      [{ userId: roy, monthlyAmount: 6000 }, { userId: noa, monthlyAmount: 4000 }],
      [{ amount: 1000, paidByUserId: noa }]
    );
    expect(net.get(noa)).toBe(600);
    expect(net.get(roy)).toBe(-600);
  });

  it('ignores expenses without a known payer', () => {
    const net = computeNetBalances(equal, [
      { amount: 500, paidByUserId: null },
      { amount: 80, paidByUserId: 'someone-who-left' },
    ]);
    expect(net.get(roy)).toBe(0);
    expect(net.get(noa)).toBe(0);
  });

  it('a settle-up payment clears the balance', () => {
    const net = computeNetBalances(equal, [{ amount: 200, paidByUserId: roy }], [
      { fromUserId: noa, toUserId: roy, amount: 100 },
    ]);
    expect(net.get(roy)).toBe(0);
    expect(net.get(noa)).toBe(0);
  });

  it('sums to zero (no money created or lost)', () => {
    const members = [
      { userId: 'a', monthlyAmount: 1 },
      { userId: 'b', monthlyAmount: 2 },
      { userId: 'c', monthlyAmount: 3 },
    ];
    const net = computeNetBalances(members, [
      { amount: 99.99, paidByUserId: 'a' },
      { amount: 13.37, paidByUserId: 'c' },
    ]);
    const total = Array.from(net.values()).reduce((s, v) => s + v, 0);
    expect(Math.abs(total)).toBeLessThan(0.02);
  });
});

describe('suggestTransfers', () => {
  it('one transfer for a couple', () => {
    expect(suggestTransfers(new Map([[roy, 40], [noa, -40]]))).toEqual([
      { fromUserId: noa, toUserId: roy, amount: 40 },
    ]);
  });

  it('nothing when settled', () => {
    expect(suggestTransfers(new Map([[roy, 0], [noa, 0.001]]))).toEqual([]);
  });

  it('handles three people', () => {
    const t = suggestTransfers(new Map([['a', 60], ['b', -20], ['c', -40]]));
    expect(t).toEqual([
      { fromUserId: 'c', toUserId: 'a', amount: 40 },
      { fromUserId: 'b', toUserId: 'a', amount: 20 },
    ]);
  });
});
