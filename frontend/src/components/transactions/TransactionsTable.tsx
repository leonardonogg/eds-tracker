import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  Tags,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/client';
import {
  bulkDeleteTransactions,
  listTransactions,
} from '../../api/transactions';
import type {
  CategoryResponse,
  TransactionFilterParams,
  TransactionResponse,
  TransactionType,
} from '../../api/types';
import { formatDate, formatSignedCurrency } from '../../lib/format';
import { queryKeys } from '../../lib/queryKeys';
import { ACCOUNT_TYPE_LABELS } from '../accounts/accountMeta';
import { Modal } from '../ui/Modal';
import { BulkCategoryModal } from './BulkCategoryModal';
import { InlineCategoryPicker } from './InlineCategoryPicker';
import { TRANSACTION_TYPE_LABELS } from './transactionMeta';

export type TransactionSortField =
  | 'transactionDate'
  | 'description'
  | 'amount'
  | 'type';

export type SortDirection = 'asc' | 'desc';

export interface TransactionSortState {
  field: TransactionSortField;
  direction: SortDirection;
}

export interface TransactionsTableProps {
  filterParams: TransactionFilterParams;
  categories: readonly CategoryResponse[];
  showAccountColumn: boolean;
  hasActiveFilters: boolean;
  sort: TransactionSortState;
  onSortChange: (field: TransactionSortField) => void;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onClearFilters: () => void;
  onCreateTransaction: () => void;
  onImportCsv: () => void;
  onEditTransaction: (transaction: TransactionResponse) => void;
  onDeleteTransaction: (transaction: TransactionResponse) => void;
}

const TYPE_PILL_CLASSES: Record<TransactionType, string> = {
  INCOME: 'border-inflow/40 bg-inflow/10 text-inflow',
  EXPENSE: 'border-outflow/40 bg-outflow/10 text-outflow',
  REFUND: 'border-refund/40 bg-refund/10 text-refund',
  TRANSFER: 'border-transfer/40 bg-transfer/10 text-transfer',
  SAVING: 'border-saving/40 bg-saving/10 text-saving',
};

function getAmountClassName(transaction: TransactionResponse): string {
  if (transaction.type === 'TRANSFER' || transaction.type === 'SAVING') {
    return 'text-text-secondary';
  }
  return transaction.direction === 'INFLOW' ? 'text-inflow' : 'text-outflow';
}

function getAriaSort(
  columnField: TransactionSortField,
  sort: TransactionSortState,
): 'ascending' | 'descending' | 'none' {
  if (sort.field !== columnField) {
    return 'none';
  }
  return sort.direction === 'asc' ? 'ascending' : 'descending';
}

export function TransactionsTable({
  filterParams,
  categories,
  showAccountColumn,
  hasActiveFilters,
  sort,
  onSortChange,
  page,
  pageSize,
  onPageChange,
  onClearFilters,
  onCreateTransaction,
  onImportCsv,
  onEditTransaction,
  onDeleteTransaction,
}: TransactionsTableProps) {
  const queryClient = useQueryClient();
  const selectAllRef = useRef<HTMLInputElement>(null);

  const transactionsQuery = useQuery({
    queryKey: queryKeys.transactions.list(filterParams),
    queryFn: () => listTransactions(filterParams),
  });

  const data = transactionsQuery.data;
  const rows = data?.content ?? [];
  const totalElements = data?.totalElements ?? 0;
  const totalPages = data?.totalPages ?? 0;
  const currentPage = data?.page ?? page;
  const isFirst = data ? data.first : currentPage <= 0;
  const isLast = data ? data.last : currentPage >= totalPages - 1;
  const rangeStart = rows.length === 0 ? 0 : currentPage * pageSize + 1;
  const rangeEnd = rows.length === 0 ? 0 : currentPage * pageSize + rows.length;
  const columnCount = showAccountColumn ? 8 : 7;

  const scopeKey = JSON.stringify(filterParams);
  const [selectionState, setSelectionState] = useState<{
    scopeKey: string;
    ids: number[];
  }>({ scopeKey, ids: [] });
  const [bulkCategoryOpen, setBulkCategoryOpen] = useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);
  const [bulkDeleteError, setBulkDeleteError] = useState<string | null>(null);

  const rowIdSet = new Set(rows.map((row) => row.id));
  const selectedIds =
    selectionState.scopeKey === scopeKey
      ? selectionState.ids.filter((id) => rowIdSet.has(id))
      : [];

  if (selectionState.scopeKey !== scopeKey) {
    setSelectionState({ scopeKey, ids: [] });
    if (bulkCategoryOpen) {
      setBulkCategoryOpen(false);
    }
    if (bulkDeleteOpen) {
      setBulkDeleteOpen(false);
    }
    if (bulkDeleteError !== null) {
      setBulkDeleteError(null);
    }
  } else if (
    (bulkCategoryOpen || bulkDeleteOpen) &&
    selectedIds.length === 0 &&
    !isBulkDeleting
  ) {
    if (bulkCategoryOpen) {
      setBulkCategoryOpen(false);
    }
    if (bulkDeleteOpen) {
      setBulkDeleteOpen(false);
    }
    if (bulkDeleteError !== null) {
      setBulkDeleteError(null);
    }
  }
  const selectedIdSet = new Set(selectedIds);
  const allOnPageSelected =
    rows.length > 0 && selectedIds.length === rows.length;
  const someOnPageSelected =
    selectedIds.length > 0 && selectedIds.length < rows.length;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someOnPageSelected;
    }
  }, [someOnPageSelected]);

  function clearSelection() {
    setSelectionState({ scopeKey, ids: [] });
  }

  function toggleRowSelection(id: number) {
    setSelectionState((prev) => {
      const currentIds =
        prev.scopeKey === scopeKey
          ? prev.ids.filter((item) => rowIdSet.has(item))
          : [];
      const nextIds = currentIds.includes(id)
        ? currentIds.filter((item) => item !== id)
        : [...currentIds, id];
      return { scopeKey, ids: nextIds };
    });
  }

  function toggleSelectAllOnPage() {
    if (allOnPageSelected) {
      clearSelection();
    } else {
      setSelectionState({
        scopeKey,
        ids: rows.map((row) => row.id),
      });
    }
  }

  async function handleConfirmBulkDelete() {
    if (selectedIds.length === 0) {
      return;
    }

    setBulkDeleteError(null);
    setIsBulkDeleting(true);
    const shouldStepBack =
      currentPage > 0 && isLast && selectedIds.length === rows.length;

    try {
      await bulkDeleteTransactions({ ids: selectedIds });
      clearSelection();
      setBulkDeleteOpen(false);
      if (shouldStepBack) {
        onPageChange(currentPage - 1);
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.transactions.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.balances.all }),
      ]);
    } catch (error) {
      if (error instanceof ApiError) {
        setBulkDeleteError(error.detail);
      } else {
        setBulkDeleteError(
          error instanceof Error
            ? error.message
            : 'Unable to delete selected transactions.',
        );
      }
    } finally {
      setIsBulkDeleting(false);
    }
  }

  return (
    <>
      <div className="overflow-hidden rounded-2xl border border-border-subtle bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle px-5 py-3.5">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-text-primary">
              Transactions
            </h2>
            {!transactionsQuery.isError && data && (
              <span className="rounded-md bg-canvas/60 px-2 py-0.5 text-xs tabular-nums text-text-secondary">
                {totalElements}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onCreateTransaction}
              className="inline-flex items-center gap-1.5 rounded-lg border border-accent-cyan/50 bg-accent-cyan/15 px-3 py-1.5 text-xs font-medium text-accent-cyan transition-colors hover:bg-accent-cyan/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-cyan sm:text-sm"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Transaction</span>
            </button>

            <button
              type="button"
              onClick={onImportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-elevated px-3 py-1.5 text-xs font-medium text-text-primary transition-colors hover:border-accent-cyan/50 hover:text-accent-cyan focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-cyan sm:text-sm"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Import CSV</span>
            </button>
          </div>
        </div>

        {selectedIds.length > 0 && (
          <div
            role="region"
            aria-label="Bulk transaction actions"
            className="flex flex-wrap items-center justify-between gap-3 border-b border-accent-cyan/30 bg-accent-cyan/10 px-5 py-2.5 text-sm"
          >
            <span className="font-medium text-accent-cyan tabular-nums">
              {selectedIds.length} selected
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setBulkCategoryOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-accent-cyan/40 bg-canvas/60 px-3 py-1 text-xs font-medium text-text-primary transition-colors hover:border-accent-cyan hover:text-accent-cyan"
              >
                <Tags className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Set Category</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setBulkDeleteError(null);
                  setBulkDeleteOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-outflow/40 bg-outflow/10 px-3 py-1 text-xs font-medium text-outflow transition-colors hover:bg-outflow/20"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Delete</span>
              </button>
              <button
                type="button"
                onClick={clearSelection}
                className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1 text-xs font-medium text-text-secondary transition-colors hover:text-text-primary"
              >
                Clear
              </button>
            </div>
          </div>
        )}

        {transactionsQuery.isError ? (
          <div role="alert" className="px-6 py-10 text-center">
            <AlertTriangle
              className="mx-auto h-6 w-6 text-outflow"
              aria-hidden="true"
            />
            <p className="mt-2 text-sm font-medium text-text-primary">
              Unable to load transactions
            </p>
            <p className="mt-1 text-xs text-text-secondary">
              {transactionsQuery.error instanceof Error
                ? transactionsQuery.error.message
                : 'Please check your connection and try again.'}
            </p>
            <button
              type="button"
              onClick={() => void transactionsQuery.refetch()}
              className="mt-4 rounded-lg border border-outflow/50 bg-outflow/10 px-4 py-1.5 text-sm font-medium text-text-primary transition-colors hover:bg-outflow/20"
            >
              Retry
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border-subtle bg-surface-elevated/60 text-xs font-medium uppercase tracking-wide text-text-secondary">
                  <th scope="col" className="w-10 px-4 py-3">
                    <input
                      ref={selectAllRef}
                      type="checkbox"
                      aria-label="Select all transactions on this page"
                      checked={allOnPageSelected}
                      disabled={rows.length === 0 || transactionsQuery.isPending}
                      onChange={toggleSelectAllOnPage}
                      className="h-4 w-4 cursor-pointer rounded accent-accent-cyan disabled:cursor-not-allowed disabled:opacity-40"
                    />
                  </th>
                  <SortableHeader
                    label="Date"
                    field="transactionDate"
                    sort={sort}
                    onSortChange={onSortChange}
                    className="w-32"
                  />
                  <SortableHeader
                    label="Description"
                    field="description"
                    sort={sort}
                    onSortChange={onSortChange}
                  />
                  {showAccountColumn && (
                    <th scope="col" className="px-4 py-3">
                      Account
                    </th>
                  )}
                  <th scope="col" className="px-4 py-3">
                    Category
                  </th>
                  <SortableHeader
                    label="Type"
                    field="type"
                    sort={sort}
                    onSortChange={onSortChange}
                    className="w-28"
                  />
                  <SortableHeader
                    label="Amount"
                    field="amount"
                    sort={sort}
                    onSortChange={onSortChange}
                    align="right"
                    className="w-36"
                  />
                  <th scope="col" className="w-24 px-4 py-3 text-right">
                    Actions
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-border-subtle">
                {transactionsQuery.isPending ? (
                  <tr aria-label="Loading transactions">
                    <td colSpan={columnCount} className="p-4">
                      <div className="space-y-2.5">
                        <div className="h-9 animate-pulse rounded-lg bg-surface-elevated" />
                        <div className="h-9 animate-pulse rounded-lg bg-surface-elevated" />
                        <div className="h-9 animate-pulse rounded-lg bg-surface-elevated" />
                      </div>
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={columnCount}
                      className="px-6 py-12 text-center text-sm text-text-secondary"
                    >
                      <p>
                        {hasActiveFilters
                          ? 'No transactions match your current filters.'
                          : 'No transactions found for this period.'}
                      </p>
                      {hasActiveFilters && (
                        <button
                          type="button"
                          onClick={onClearFilters}
                          className="mt-3 rounded-lg border border-border-subtle bg-surface-elevated px-3 py-1.5 text-xs font-medium text-text-primary transition-colors hover:border-accent-cyan/40 hover:text-accent-cyan"
                        >
                          Clear filters
                        </button>
                      )}
                    </td>
                  </tr>
                ) : (
                  rows.map((transaction) => {
                    const isSelected = selectedIdSet.has(transaction.id);
                    return (
                      <tr
                        key={transaction.id}
                        className={`transition-colors hover:bg-surface-elevated/40 ${
                          isSelected ? 'bg-accent-cyan/5' : ''
                        }`}
                      >
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            aria-label={`Select ${transaction.description}`}
                            checked={isSelected}
                            onChange={() => toggleRowSelection(transaction.id)}
                            className="h-4 w-4 cursor-pointer rounded accent-accent-cyan"
                          />
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap tabular-nums text-text-secondary">
                          {formatDate(transaction.transactionDate)}
                        </td>
                        <td
                          title={transaction.description}
                          className="max-w-xs truncate px-4 py-3 font-medium text-text-primary"
                        >
                          {transaction.description}
                        </td>
                        {showAccountColumn && (
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="flex flex-col">
                              <span className="text-text-primary">
                                {transaction.accountName}
                              </span>
                              <span className="text-[11px] text-text-muted">
                                {ACCOUNT_TYPE_LABELS[transaction.accountType]}
                              </span>
                            </div>
                          </td>
                        )}
                        <td className="px-4 py-3 whitespace-nowrap">
                          <InlineCategoryPicker
                            transaction={transaction}
                            categories={categories}
                          />
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${TYPE_PILL_CLASSES[transaction.type]}`}
                          >
                            {TRANSACTION_TYPE_LABELS[transaction.type]}
                          </span>
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-medium whitespace-nowrap tabular-nums ${getAmountClassName(transaction)}`}
                        >
                          {formatSignedCurrency(
                            transaction.amount,
                            transaction.direction,
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Edit ${transaction.description}`}
                              onClick={() => onEditTransaction(transaction)}
                              className="rounded-lg p-1.5 text-text-secondary transition-colors hover:bg-surface-elevated hover:text-accent-cyan"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${transaction.description}`}
                              onClick={() => onDeleteTransaction(transaction)}
                              className="rounded-lg p-1.5 text-text-secondary transition-colors hover:bg-outflow/10 hover:text-outflow"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {!transactionsQuery.isError && data && totalElements > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle px-5 py-3 text-xs text-text-secondary">
            <span className="tabular-nums">
              {rows.length === 0
                ? `Showing 0 of ${totalElements} ${totalElements === 1 ? 'transaction' : 'transactions'}`
                : `Showing ${rangeStart}–${rangeEnd} of ${totalElements} ${totalElements === 1 ? 'transaction' : 'transactions'}`}
            </span>

            <div className="flex items-center gap-3">
              <span className="tabular-nums">
                Page {currentPage + 1} of {Math.max(totalPages, 1)}
              </span>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isFirst}
                  onClick={() => onPageChange(Math.max(0, currentPage - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-surface-elevated px-2.5 py-1.5 font-medium text-text-primary transition-colors hover:border-accent-cyan/40 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Previous</span>
                </button>

                <button
                  type="button"
                  disabled={isLast}
                  onClick={() => onPageChange(currentPage + 1)}
                  className="inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-surface-elevated px-2.5 py-1.5 font-medium text-text-primary transition-colors hover:border-accent-cyan/40 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <span>Next</span>
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <BulkCategoryModal
        open={bulkCategoryOpen && selectedIds.length > 0}
        selectedIds={selectedIds}
        categories={categories}
        onClose={() => setBulkCategoryOpen(false)}
        onSuccess={clearSelection}
      />

      <Modal
        open={bulkDeleteOpen && selectedIds.length > 0}
        onClose={() => {
          setBulkDeleteError(null);
          setBulkDeleteOpen(false);
        }}
        title="Delete Selected Transactions"
        description="This action cannot be undone."
        maxWidthClassName="max-w-md"
        closeDisabled={isBulkDeleting}
      >
        <div className="space-y-4">
          {bulkDeleteError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-outflow/40 bg-outflow/10 px-4 py-3 text-sm text-outflow"
            >
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>{bulkDeleteError}</span>
            </div>
          )}

          <p className="text-sm text-text-primary">
            Permanently delete{' '}
            <span className="font-semibold tabular-nums">
              {selectedIds.length}
            </span>{' '}
            selected {selectedIds.length === 1 ? 'transaction' : 'transactions'}
            ?
          </p>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={isBulkDeleting}
              onClick={() => {
                setBulkDeleteError(null);
                setBulkDeleteOpen(false);
              }}
              className="rounded-xl border border-border-subtle bg-surface-elevated px-4 py-2 text-sm font-medium text-text-secondary transition-colors hover:text-text-primary disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isBulkDeleting}
              onClick={() => void handleConfirmBulkDelete()}
              className="rounded-xl border border-outflow/60 bg-outflow/25 px-4 py-2 text-sm font-semibold text-outflow transition-colors hover:bg-outflow/35 disabled:opacity-50"
            >
              {isBulkDeleting ? 'Deleting...' : 'Confirm Delete'}
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}

interface SortableHeaderProps {
  label: string;
  field: TransactionSortField;
  sort: TransactionSortState;
  onSortChange: (field: TransactionSortField) => void;
  align?: 'left' | 'right';
  className?: string;
}

function SortableHeader({
  label,
  field,
  sort,
  onSortChange,
  align = 'left',
  className = '',
}: SortableHeaderProps) {
  const isActive = sort.field === field;
  const Icon = !isActive
    ? ArrowUpDown
    : sort.direction === 'asc'
      ? ArrowUp
      : ArrowDown;

  return (
    <th
      scope="col"
      aria-sort={getAriaSort(field, sort)}
      className={`px-4 py-3 ${align === 'right' ? 'text-right' : ''} ${className}`}
    >
      <button
        type="button"
        onClick={() => onSortChange(field)}
        className={`inline-flex items-center gap-1 uppercase tracking-wide transition-colors hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-cyan ${
          isActive ? 'text-accent-cyan' : ''
        } ${align === 'right' ? 'flex-row-reverse' : ''}`}
      >
        <span>{label}</span>
        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      </button>
    </th>
  );
}
