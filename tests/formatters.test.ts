import { describe, expect, it } from 'vitest';
import {
  formatIlsAmount,
  formatUtcDateLabel,
  getCalendarDateKeyInTimeZone,
  getHourInTimezone,
  getUtcDateKey,
} from '@/lib/formatters';

// Intl output for he-IL can use different space/separator code points across ICU versions,
// so assertions strip everything except digits where the exact separator does not matter.
const digitsOnly = (value: string) => value.replace(/[^\d-]/g, '');

describe('formatIlsAmount', () => {
  it('groups thousands and keeps whole shekels', () => {
    expect(digitsOnly(formatIlsAmount(9500))).toBe('9500');
    expect(formatIlsAmount(9500)).toMatch(/^9.500$/);
  });

  it('rounds to whole shekels (money is integer ILS)', () => {
    expect(formatIlsAmount(12.5)).toBe('13');
    expect(formatIlsAmount(12.4)).toBe('12');
  });

  it('formats zero and negatives', () => {
    expect(formatIlsAmount(0)).toBe('0');
    expect(digitsOnly(formatIlsAmount(-1200))).toBe('-1200');
  });

  it('never adds a currency symbol (callers render ₪ via <Money />)', () => {
    expect(formatIlsAmount(100)).not.toContain('₪');
  });
});

describe('getUtcDateKey', () => {
  it('uses the UTC calendar day, not the local one', () => {
    expect(getUtcDateKey('2026-03-31T23:30:00.000Z')).toBe('2026-03-31');
    expect(getUtcDateKey(new Date(Date.UTC(2026, 0, 5)))).toBe('2026-01-05');
  });
});

describe('getCalendarDateKeyInTimeZone', () => {
  it('rolls over to the next day in Jerusalem before UTC midnight', () => {
    // 22:30 UTC on 31 Mar is 01:30 on 1 Apr in Israel (UTC+3 in summer time).
    expect(getCalendarDateKeyInTimeZone('2026-03-31T22:30:00.000Z', 'Asia/Jerusalem')).toBe('2026-04-01');
    expect(getCalendarDateKeyInTimeZone('2026-03-31T22:30:00.000Z', 'UTC')).toBe('2026-03-31');
  });
});

describe('getHourInTimezone', () => {
  it('returns the hour in the given timezone', () => {
    expect(getHourInTimezone('2026-01-10T10:00:00.000Z', 'UTC')).toBe(10);
    // Israel is UTC+2 in winter.
    expect(getHourInTimezone('2026-01-10T10:00:00.000Z', 'Asia/Jerusalem')).toBe(12);
  });

  it('reports midnight as 0, not 24', () => {
    expect(getHourInTimezone('2026-01-10T00:00:00.000Z', 'UTC')).toBe(0);
  });
});

describe('formatUtcDateLabel', () => {
  it('renders a Hebrew weekday and month for the UTC date key', () => {
    const label = formatUtcDateLabel('2026-12-18');
    expect(label).toContain('18');
    expect(label).toContain('דצמבר');
    expect(label).toContain('שישי');
  });
});
