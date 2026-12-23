import type {
  AccountListParams,
  TransactionFilterParams,
  TransactionSummaryParams,
} from '../api/types';

export const queryKeys = {
  accounts: {
    all: ['accounts'] as const,
    list: (params?: AccountListParams) =>
      ['accounts', 'list', params ?? {}] as const,
    detail: (id: number) => ['accounts', 'detail', id] as const,
  },
  balances: {
    all: ['balances'] as const,
    byAccount: (accountId: number) => ['balances', accountId] as const,
  },
  snapshots: {
    all: ['snapshots'] as const,
    byAccount: (accountId: number) => ['snapshots', accountId] as const,
  },
  categories: {
    all: ['categories'] as const,
  },
  transactions: {
    all: ['transactions'] as const,
    list: (params?: TransactionFilterParams) =>
      ['transactions', 'list', params ?? {}] as const,
    summary: (params?: TransactionSummaryParams) =>
      ['transactions', 'summary', params ?? {}] as const,
    detail: (id: number) => ['transactions', 'detail', id] as const,
  },
} as const;
