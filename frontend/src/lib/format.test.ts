import { describe, expect, it } from 'vitest';
import {
  formatCurrency,
  formatDate,
  formatSignedCurrency,
  parseAmountInput,
} from './format';

const NBSP = '\u00A0';

describe('formatCurrency', () => {
  it('formats positive, zero, negative-zero, and negative BRL values', () => {
    expect(formatCurrency(1234.56)).toBe(`R$${NBSP}1.234,56`);
    expect(formatCurrency(0)).toBe(`R$${NBSP}0,00`);
    expect(formatCurrency(-0)).toBe(`R$${NBSP}0,00`);
    expect(formatCurrency(-1234.56)).toBe(`-R$${NBSP}1.234,56`);
  });
});

describe('formatSignedCurrency', () => {
  it('prefixes INFLOW with +, OUTFLOW with -, and leaves zero unsigned', () => {
    expect(formatSignedCurrency(250.5, 'INFLOW')).toBe(`+R$${NBSP}250,50`);
    expect(formatSignedCurrency(250.5, 'OUTFLOW')).toBe(`-R$${NBSP}250,50`);
    expect(formatSignedCurrency(-250.5, 'OUTFLOW')).toBe(`-R$${NBSP}250,50`);
    expect(formatSignedCurrency(0, 'INFLOW')).toBe(`R$${NBSP}0,00`);
    expect(formatSignedCurrency(0, 'OUTFLOW')).toBe(`R$${NBSP}0,00`);
  });
});

describe('formatDate', () => {
  it('formats ISO YYYY-MM-DD strings without timezone drift', () => {
    expect(formatDate('2026-12-01')).toBe('01/12/2026');
    expect(formatDate('2024-02-29')).toBe('29/02/2024');
  });

  it('returns invalid calendar dates or malformed strings unchanged', () => {
    expect(formatDate('2025-02-29')).toBe('2025-02-29');
    expect(formatDate('2026-13-01')).toBe('2026-13-01');
    expect(formatDate('not-a-date')).toBe('not-a-date');
  });
});

describe('parseAmountInput', () => {
  it('parses Brazilian and US scale-2 formats', () => {
    expect(parseAmountInput('1.234,56')).toBe(1234.56);
    expect(parseAmountInput('50,00')).toBe(50);
    expect(parseAmountInput('1234,5')).toBe(1234.5);
    expect(parseAmountInput('R$ 1.234,56')).toBe(1234.56);
    expect(parseAmountInput('1234.56')).toBe(1234.56);
    expect(parseAmountInput('1,234.56')).toBe(1234.56);
    expect(parseAmountInput('50')).toBe(50);
    expect(parseAmountInput('50.5')).toBe(50.5);
    expect(parseAmountInput('  +10,25  ')).toBe(10.25);
  });

  it('rejects zero and negative values by default and supports opt-in options', () => {
    expect(parseAmountInput('0')).toBeNull();
    expect(parseAmountInput('0,00')).toBeNull();
    expect(parseAmountInput('-10,00')).toBeNull();
    expect(parseAmountInput('-R$ 10,00')).toBeNull();

    expect(parseAmountInput('0', { allowZero: true })).toBe(0);
    expect(parseAmountInput('-0,00', { allowZero: true })).toBe(0);
    expect(parseAmountInput('-10,00', { allowNegative: true })).toBe(-10);
    expect(parseAmountInput('-R$ 10,00', { allowNegative: true })).toBe(-10);
    expect(parseAmountInput('R$ -10,00', { allowNegative: true })).toBe(-10);
  });

  it('rejects empty, malformed, and ambiguous 3-decimal inputs', () => {
    expect(parseAmountInput('')).toBeNull();
    expect(parseAmountInput('   ')).toBeNull();
    expect(parseAmountInput('R$')).toBeNull();
    expect(parseAmountInput('abc')).toBeNull();
    expect(parseAmountInput('1.234')).toBeNull();
    expect(parseAmountInput('1,234')).toBeNull();
    expect(parseAmountInput('1.23,45')).toBeNull();
    expect(parseAmountInput('-R$ -10,00', { allowNegative: true })).toBeNull();
    expect(parseAmountInput('10,123')).toBeNull();
    expect(parseAmountInput('10.123')).toBeNull();
  });
});
