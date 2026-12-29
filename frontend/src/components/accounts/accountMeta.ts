import type { AccountType } from '../../api/types';

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  CHECKING: 'Checking',
  CREDIT_CARD: 'Credit Card',
  SAVINGS: 'Savings',
};

export const ACCOUNT_TYPE_OPTIONS: ReadonlyArray<{
  value: AccountType;
  label: string;
}> = [
  { value: 'CHECKING', label: 'Checking' },
  { value: 'SAVINGS', label: 'Savings' },
  { value: 'CREDIT_CARD', label: 'Credit Card' },
];

export function getTodayIsoDate(now: Date = new Date()): string {
  const year = String(now.getFullYear()).padStart(4, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function sumAmountsInCents(values: readonly number[]): number {
  let totalCents = 0;
  for (const value of values) {
    totalCents += Math.round(value * 100);
  }
  return totalCents === 0 ? 0 : totalCents / 100;
}
