import { describe, expect, it } from 'vitest';
import {
  formatMonthLabel,
  getAdjacentMonths,
  getMonthRange,
  shiftMonth,
  toYearMonth,
} from './months';

describe('toYearMonth', () => {
  it('formats a local Date as YYYY-MM', () => {
    expect(toYearMonth(new Date(2026, 0, 15))).toBe('2026-01');
    expect(toYearMonth(new Date(2026, 11, 31))).toBe('2026-12');
  });
});

describe('shiftMonth', () => {
  it('handles year rollovers and multi-year shifts', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-03', 14)).toBe('2027-05');
    expect(shiftMonth('2026-03', -14)).toBe('2025-01');
    expect(shiftMonth('2026-06', 0)).toBe('2026-06');
  });
});

describe('getMonthRange', () => {
  it('returns correct startDate and endDate including leap-year February', () => {
    expect(getMonthRange('2024-02')).toEqual({
      startDate: '2024-02-01',
      endDate: '2024-02-29',
    });
    expect(getMonthRange('2025-02')).toEqual({
      startDate: '2025-02-01',
      endDate: '2025-02-28',
    });
    expect(getMonthRange('2026-04')).toEqual({
      startDate: '2026-04-01',
      endDate: '2026-04-30',
    });
    expect(getMonthRange('2026-12')).toEqual({
      startDate: '2026-12-01',
      endDate: '2026-12-31',
    });
  });

  it('throws on invalid year-month strings', () => {
    expect(() => getMonthRange('2026-00')).toThrow(RangeError);
    expect(() => getMonthRange('2026-13')).toThrow(RangeError);
    expect(() => getMonthRange('2026/12')).toThrow(RangeError);
  });
});

describe('getAdjacentMonths', () => {
  it('returns 5 ordered months by default across year boundaries', () => {
    expect(getAdjacentMonths('2026-01')).toEqual([
      '2025-11',
      '2025-12',
      '2026-01',
      '2026-02',
      '2026-03',
    ]);
  });

  it('supports custom radius', () => {
    expect(getAdjacentMonths('2026-12', 1)).toEqual([
      '2026-11',
      '2026-12',
      '2027-01',
    ]);
  });
});

describe('formatMonthLabel', () => {
  it('formats YYYY-MM into short English month and year label', () => {
    expect(formatMonthLabel('2026-12')).toBe('Dec 2026');
    expect(formatMonthLabel('2026-01')).toBe('Jan 2026');
  });
});
