export type AccountType = 'CHECKING' | 'CREDIT_CARD' | 'SAVINGS';

export type BalanceSnapshotSource = 'STATEMENT' | 'MANUAL';

export type TransactionType =
  | 'INCOME'
  | 'EXPENSE'
  | 'REFUND'
  | 'TRANSFER'
  | 'SAVING';

export type TransactionDirection = 'INFLOW' | 'OUTFLOW';

export type StatementFormat =
  | 'NUBANK_CHECKING'
  | 'NUBANK_CREDIT_CARD'
  | 'MERCADO_PAGO_CHECKING';

export interface PageResponse<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  first: boolean;
  last: boolean;
}

export interface ProblemDetail {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  instance?: string;
  errors?: Record<string, string>;
}

export interface AccountRequest {
  name: string;
  institution?: string | null;
  type: AccountType;
}

export interface AccountResponse {
  id: number;
  name: string;
  institution: string | null;
  type: AccountType;
  createdAt: string;
  updatedAt: string;
}

export type AccountListParams = {
  institution?: string;
  type?: AccountType;
};

export interface BalanceSnapshotResponse {
  id: number;
  accountId: number;
  balance: number;
  asOfDate: string;
  source: BalanceSnapshotSource;
  createdAt: string;
  updatedAt: string;
}

export interface CreateBalanceSnapshotRequest {
  balance: number;
  asOfDate: string;
  source?: BalanceSnapshotSource;
}

export interface AccountBalanceResponse {
  accountId: number;
  latestSnapshot: BalanceSnapshotResponse | null;
  trackedTotalUpToSnapshot: number | null;
  untrackedDifference: number | null;
  trackedDeltaAfterSnapshot: number | null;
  estimatedCurrentBalance: number;
}

export interface CategoryRequest {
  name: string;
}

export interface CategoryResponse {
  id: number;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface TransactionRequest {
  accountId: number;
  categoryId: number | null;
  transactionDate: string;
  description: string;
  amount: number;
  type: TransactionType;
  direction: TransactionDirection;
}

export interface TransactionResponse {
  id: number;
  accountId: number;
  accountName: string;
  accountInstitution: string | null;
  accountType: AccountType;
  categoryId: number | null;
  categoryName: string | null;
  transactionDate: string;
  description: string;
  amount: number;
  type: TransactionType;
  direction: TransactionDirection;
  externalId: string | null;
  createdAt: string;
  updatedAt: string;
}

export type TransactionSummaryParams = {
  accountId?: number;
  accountIds?: number[];
  categoryId?: number;
  uncategorized?: boolean;
  type?: TransactionType;
  direction?: TransactionDirection;
  startDate?: string;
  endDate?: string;
  search?: string;
};

export type TransactionFilterParams = TransactionSummaryParams & {
  page?: number;
  size?: number;
  sort?: string | string[];
};

export interface TransactionSummaryResponse {
  totalIncome: number;
  totalExpenses: number;
  totalRefunds: number;
  netSpending: number;
  netCashFlow: number;
  transactionCount: number;
}

export interface DetectedBalanceSnapshot {
  balance: number;
  asOfDate: string;
}

export interface ImportResponse {
  accountId: number;
  detectedFormat: StatementFormat;
  totalRows: number;
  importedCount: number;
  skippedDuplicatesCount: number;
  balanceSnapshotUpdated: boolean;
  detectedBalanceSnapshot: DetectedBalanceSnapshot | null;
}

export interface BulkUpdateCategoryRequest {
  ids: number[];
  categoryId: number | null;
}

export interface BulkDeleteTransactionsRequest {
  ids: number[];
}

export interface BulkOperationResponse {
  affectedCount: number;
}
