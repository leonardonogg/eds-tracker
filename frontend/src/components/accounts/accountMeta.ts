import type { AccountResponse, AccountType } from '../../api/types';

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

const ACCOUNT_TYPE_ORDER: Record<AccountType, number> = {
  CHECKING: 0,
  SAVINGS: 1,
  CREDIT_CARD: 2,
};

export interface AccountGroup {
  key: string;
  displayName: string;
  accounts: AccountResponse[];
}

export type AccountSelection =
  | { mode: 'all' }
  | { mode: 'group'; groupKey: string }
  | { mode: 'account'; accountId: number };

export interface AccountSnapshotWarning {
  accountId: number;
  accountName: string;
  accountType: AccountType;
  message: string;
}

export function normalizeAccountGroupKey(name: string): string {
  return name.trim().toLowerCase();
}

export function groupAccountsByName(
  accounts: readonly AccountResponse[],
): AccountGroup[] {
  const groups = new Map<string, AccountGroup>();

  for (const account of accounts) {
    const displayName = account.name.trim();
    const key = normalizeAccountGroupKey(displayName);
    const existing = groups.get(key);
    if (existing) {
      existing.accounts.push(account);
    } else {
      groups.set(key, { key, displayName, accounts: [account] });
    }
  }

  for (const group of groups.values()) {
    group.accounts.sort((a, b) => {
      const orderDiff = ACCOUNT_TYPE_ORDER[a.type] - ACCOUNT_TYPE_ORDER[b.type];
      return orderDiff !== 0 ? orderDiff : a.id - b.id;
    });
  }

  return Array.from(groups.values());
}

export function getRemainingAccountTypes(
  accounts: readonly AccountResponse[],
): AccountType[] {
  const usedTypes = new Set(accounts.map((account) => account.type));
  return ACCOUNT_TYPE_OPTIONS.map((option) => option.value).filter(
    (type) => !usedTypes.has(type),
  );
}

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
