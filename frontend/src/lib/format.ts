import type { TransactionDirection } from '../api/types';

const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_INTEGER_DIGITS = 17;

export interface ParseAmountOptions {
  allowNegative?: boolean;
  allowZero?: boolean;
}

export function formatCurrency(value: number): string {
  const normalized = Object.is(value, -0) || value === 0 ? 0 : value;
  return brlFormatter.format(normalized);
}

export function formatSignedCurrency(
  amount: number,
  direction: TransactionDirection,
): string {
  const abs = Math.abs(amount);
  if (abs === 0) {
    return formatCurrency(0);
  }
  const sign = direction === 'INFLOW' ? '+' : '-';
  return `${sign}${formatCurrency(abs)}`;
}

export function formatDate(isoDate: string): string {
  const match = ISO_DATE_PATTERN.exec(isoDate);
  if (!match) {
    return isoDate;
  }

  const [, yearStr, monthStr, dayStr] = match;
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  if (month < 1 || month > 12) {
    return isoDate;
  }

  const maxDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day < 1 || day > maxDay) {
    return isoDate;
  }

  return `${dayStr}/${monthStr}/${yearStr}`;
}

function extractLeadingSign(input: string): { rest: string; sign: -1 | 1; hasSign: boolean } {
  if (input.startsWith('-')) {
    return { rest: input.slice(1).trim(), sign: -1, hasSign: true };
  }
  if (input.startsWith('+')) {
    return { rest: input.slice(1).trim(), sign: 1, hasSign: true };
  }
  return { rest: input, sign: 1, hasSign: false };
}

function parseUnsignedParts(
  numericText: string,
): { intDigits: string; fracDigits: string } | null {
  if (/^\d+$/.test(numericText)) {
    return { intDigits: numericText, fracDigits: '' };
  }

  const hasDot = numericText.includes('.');
  const hasComma = numericText.includes(',');

  if (hasDot && hasComma) {
    const lastDot = numericText.lastIndexOf('.');
    const lastComma = numericText.lastIndexOf(',');
    const decimalSeparator = lastComma > lastDot ? ',' : '.';
    const integerPattern =
      decimalSeparator === ',' ? /^\d{1,3}(\.\d{3})*$/ : /^\d{1,3}(,\d{3})*$/;

    const parts = numericText.split(decimalSeparator);
    if (parts.length !== 2) {
      return null;
    }

    const [rawInt, rawFrac] = parts;
    if (!integerPattern.test(rawInt) || !/^\d{1,2}$/.test(rawFrac)) {
      return null;
    }

    return {
      intDigits: rawInt.replace(/[.,]/g, ''),
      fracDigits: rawFrac,
    };
  }

  if (hasComma) {
    const match = /^(\d+),(\d{1,2})$/.exec(numericText);
    if (!match) {
      return null;
    }
    return { intDigits: match[1], fracDigits: match[2] };
  }

  if (hasDot) {
    const match = /^(\d+)\.(\d{1,2})$/.exec(numericText);
    if (!match) {
      return null;
    }
    return { intDigits: match[1], fracDigits: match[2] };
  }

  return null;
}

export function parseAmountInput(
  raw: string,
  options: ParseAmountOptions = {},
): number | null {
  const { allowNegative = false, allowZero = false } = options;

  let working = raw.trim();
  if (working.length === 0) {
    return null;
  }

  const { rest, hasSign, sign: initialSign } = extractLeadingSign(working);
  let sign = initialSign;
  working = rest;

  if (/^R\$/i.test(working)) {
    working = working.slice(2).trim();
    if (!hasSign) {
      const afterCurrency = extractLeadingSign(working);
      working = afterCurrency.rest;
      sign = afterCurrency.sign;
    }
  }

  if (working.length === 0) {
    return null;
  }

  const parts = parseUnsignedParts(working);
  if (!parts) {
    return null;
  }

  const trimmedInt = parts.intDigits.replace(/^0+/, '') || '0';
  if (trimmedInt.length > MAX_INTEGER_DIGITS) {
    return null;
  }

  const cents =
    Number(trimmedInt) * 100 + Number(parts.fracDigits.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) {
    return null;
  }

  const value = cents === 0 ? 0 : (sign * cents) / 100;
  if (!Number.isFinite(value)) {
    return null;
  }

  if (!allowNegative && value < 0) {
    return null;
  }

  if (!allowZero && value === 0) {
    return null;
  }

  return value;
}
