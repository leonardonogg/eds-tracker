import type {
  CategoryResponse,
  TransactionDirection,
  TransactionType,
} from '../../api/types';

export const TRANSACTION_TYPE_LABELS: Record<TransactionType, string> = {
  INCOME: 'Income',
  EXPENSE: 'Expense',
  REFUND: 'Refund',
  TRANSFER: 'Transfer',
  SAVING: 'Saving',
};

export const TRANSACTION_TYPE_OPTIONS: ReadonlyArray<{
  value: TransactionType;
  label: string;
}> = [
  { value: 'INCOME', label: 'Income' },
  { value: 'EXPENSE', label: 'Expense' },
  { value: 'REFUND', label: 'Refund' },
  { value: 'TRANSFER', label: 'Transfer' },
  { value: 'SAVING', label: 'Saving' },
];

export const TRANSACTION_DIRECTION_LABELS: Record<
  TransactionDirection,
  string
> = {
  INFLOW: 'Inflow',
  OUTFLOW: 'Outflow',
};

export const TRANSACTION_DIRECTION_OPTIONS: ReadonlyArray<{
  value: TransactionDirection;
  label: string;
}> = [
  { value: 'OUTFLOW', label: 'Outflow' },
  { value: 'INFLOW', label: 'Inflow' },
];

export type CategoryFilterValue = '' | 'uncategorized' | string;

export function getLockedDirection(
  type: TransactionType,
): TransactionDirection | null {
  switch (type) {
    case 'INCOME':
    case 'REFUND':
      return 'INFLOW';
    case 'EXPENSE':
      return 'OUTFLOW';
    case 'TRANSFER':
    case 'SAVING':
      return null;
  }
}

export function resolveDirectionForType(
  type: TransactionType,
  currentDirection: TransactionDirection,
): TransactionDirection {
  return getLockedDirection(type) ?? currentDirection;
}

export function sortCategoriesByName(
  categories: readonly CategoryResponse[],
): CategoryResponse[] {
  return [...categories].sort((a, b) => {
    const byName = a.name.localeCompare(b.name, undefined, {
      sensitivity: 'base',
    });
    return byName !== 0 ? byName : a.id - b.id;
  });
}

export function mergeAndSortCategories(
  categories: readonly CategoryResponse[],
  extra: readonly CategoryResponse[],
): CategoryResponse[] {
  const byId = new Map<number, CategoryResponse>();
  for (const category of extra) {
    byId.set(category.id, category);
  }
  for (const category of categories) {
    byId.set(category.id, category);
  }
  return sortCategoriesByName(Array.from(byId.values()));
}
