import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Check, Lock, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent, type KeyboardEvent } from 'react';
import { createCategory } from '../../api/categories';
import { ApiError } from '../../api/client';
import {
  createTransaction,
  deleteTransaction,
  updateTransaction,
} from '../../api/transactions';
import type {
  AccountResponse,
  CategoryResponse,
  TransactionDirection,
  TransactionResponse,
  TransactionType,
} from '../../api/types';
import { parseAmountInput } from '../../lib/format';
import { queryKeys } from '../../lib/queryKeys';
import {
  ACCOUNT_TYPE_LABELS,
  getTodayIsoDate,
  groupAccountsByName,
  normalizeAccountGroupKey,
} from '../accounts/accountMeta';
import { Modal } from '../ui/Modal';
import {
  TRANSACTION_DIRECTION_LABELS,
  TRANSACTION_DIRECTION_OPTIONS,
  TRANSACTION_TYPE_LABELS,
  TRANSACTION_TYPE_OPTIONS,
  getLockedDirection,
  mergeAndSortCategories,
  resolveDirectionForType,
} from './transactionMeta';

export interface TransactionModalProps {
  open: boolean;
  transaction: TransactionResponse | null;
  initialConfirmDelete?: boolean;
  accounts: readonly AccountResponse[];
  categories: readonly CategoryResponse[];
  defaultAccountId: number | null;
  defaultGroupKey?: string | null;
  onClose: () => void;
}

export function TransactionModal({
  open,
  transaction,
  initialConfirmDelete = false,
  accounts,
  categories,
  defaultAccountId,
  defaultGroupKey = null,
  onClose,
}: TransactionModalProps) {
  const [isBusy, setIsBusy] = useState(false);

  const isEditing = transaction !== null;
  const title = isEditing ? 'Edit Transaction' : 'Add Transaction';
  const description = isEditing
    ? 'Update transaction details or remove this entry.'
    : 'Record a new transaction manually.';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      closeDisabled={isBusy}
    >
      <TransactionModalForm
        key={`${transaction?.id ?? 'new'}-${initialConfirmDelete ? 'delete' : 'edit'}-${defaultAccountId ?? 'none'}-${defaultGroupKey ?? 'none'}`}
        transaction={transaction}
        initialConfirmDelete={initialConfirmDelete}
        accounts={accounts}
        categories={categories}
        defaultAccountId={defaultAccountId}
        defaultGroupKey={defaultGroupKey}
        onBusyChange={setIsBusy}
        onClose={onClose}
      />
    </Modal>
  );
}

interface TransactionModalFormProps {
  transaction: TransactionResponse | null;
  initialConfirmDelete: boolean;
  accounts: readonly AccountResponse[];
  categories: readonly CategoryResponse[];
  defaultAccountId: number | null;
  defaultGroupKey: string | null;
  onBusyChange: (busy: boolean) => void;
  onClose: () => void;
}

function getAccountTypeOptionLabel(
  account: AccountResponse,
  groupAccounts: readonly AccountResponse[],
): string {
  const baseLabel = ACCOUNT_TYPE_LABELS[account.type];
  const hasDuplicateType = groupAccounts.some(
    (other) => other.id !== account.id && other.type === account.type,
  );
  if (hasDuplicateType && account.institution) {
    return `${baseLabel} — ${account.institution}`;
  }
  return baseLabel;
}

function TransactionModalForm({
  transaction,
  initialConfirmDelete,
  accounts,
  categories,
  defaultAccountId,
  defaultGroupKey,
  onBusyChange,
  onClose,
}: TransactionModalFormProps) {
  const queryClient = useQueryClient();
  const isEditing = transaction !== null;
  const isAccountLocked = isEditing && transaction.externalId !== null;
  const accountGroups = groupAccountsByName(accounts);

  const [accountId, setAccountId] = useState<string>(() => {
    if (transaction) {
      return String(transaction.accountId);
    }
    if (defaultAccountId !== null) {
      return String(defaultAccountId);
    }
    if (defaultGroupKey) {
      const matchedGroup = accountGroups.find(
        (group) => group.key === defaultGroupKey,
      );
      if (matchedGroup?.accounts[0]) {
        return String(matchedGroup.accounts[0].id);
      }
    }
    return accountGroups[0]?.accounts[0]
      ? String(accountGroups[0].accounts[0].id)
      : '';
  });
  const [transactionDate, setTransactionDate] = useState<string>(
    () => transaction?.transactionDate ?? getTodayIsoDate(),
  );
  const [description, setDescription] = useState<string>(
    () => transaction?.description ?? '',
  );
  const [amountInput, setAmountInput] = useState<string>(() =>
    transaction ? transaction.amount.toFixed(2).replace('.', ',') : '',
  );
  const [type, setType] = useState<TransactionType>(
    () => transaction?.type ?? 'EXPENSE',
  );
  const [direction, setDirection] = useState<TransactionDirection>(() =>
    transaction
      ? resolveDirectionForType(transaction.type, transaction.direction)
      : 'OUTFLOW',
  );
  const [categoryId, setCategoryId] = useState<string>(() =>
    transaction?.categoryId !== null && transaction?.categoryId !== undefined
      ? String(transaction.categoryId)
      : '',
  );
  const [sessionCategories, setSessionCategories] = useState<
    CategoryResponse[]
  >([]);

  const [showNewCategory, setShowNewCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [isCreatingCategory, setIsCreatingCategory] = useState(false);
  const [newCategoryError, setNewCategoryError] = useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(initialConfirmDelete);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const allCategories = mergeAndSortCategories(categories, sessionCategories);
  const selectedAccount =
    accounts.find((account) => String(account.id) === accountId) ?? null;
  const selectedGroupKey = selectedAccount
    ? normalizeAccountGroupKey(selectedAccount.name)
    : (accountGroups[0]?.key ?? '');
  const selectedGroup =
    accountGroups.find((group) => group.key === selectedGroupKey) ??
    accountGroups[0] ??
    null;
  const groupAccounts = selectedGroup?.accounts ?? [];
  const lockedDirection = getLockedDirection(type);
  const effectiveDirection = lockedDirection ?? direction;
  const busy = isSubmitting || isDeleting || isCreatingCategory;

  function handleAccountGroupChange(nextGroupKey: string) {
    const nextGroup = accountGroups.find((group) => group.key === nextGroupKey);
    if (!nextGroup || nextGroup.accounts.length === 0) {
      setAccountId('');
      return;
    }

    const matchingTypeAccount = selectedAccount
      ? nextGroup.accounts.find(
          (account) => account.type === selectedAccount.type,
        )
      : undefined;
    setAccountId(
      String((matchingTypeAccount ?? nextGroup.accounts[0]).id),
    );
  }

  useEffect(() => {
    onBusyChange(busy);
  }, [busy, onBusyChange]);

  useEffect(() => {
    return () => {
      onBusyChange(false);
    };
  }, [onBusyChange]);

  function handleTypeChange(nextType: TransactionType) {
    setType(nextType);
    setDirection((prev) => resolveDirectionForType(nextType, prev));
  }

  async function handleCreateCategory() {
    setNewCategoryError(null);
    const trimmed = newCategoryName.trim();
    if (!trimmed) {
      setNewCategoryError('Category name is required.');
      return;
    }
    if (trimmed.length > 100) {
      setNewCategoryError('Must be at most 100 characters.');
      return;
    }

    setIsCreatingCategory(true);
    try {
      const created = await createCategory({ name: trimmed });
      setSessionCategories((prev) => [...prev, created]);
      setCategoryId(String(created.id));
      setNewCategoryName('');
      setShowNewCategory(false);
      await queryClient.invalidateQueries({
        queryKey: queryKeys.categories.all,
      });
    } catch (error) {
      if (error instanceof ApiError) {
        setNewCategoryError(error.detail);
      } else {
        setNewCategoryError(
          error instanceof Error
            ? error.message
            : 'Unable to create category.',
        );
      }
    } finally {
      setIsCreatingCategory(false);
    }
  }

  function handleNewCategoryKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault();
      void handleCreateCategory();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setShowNewCategory(false);
      setNewCategoryName('');
      setNewCategoryError(null);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});

    const nextFieldErrors: Record<string, string> = {};
    const parsedAccountId = Number(accountId);
    if (!accountId || !Number.isInteger(parsedAccountId) || parsedAccountId <= 0) {
      nextFieldErrors.accountId = 'Select an account.';
    }

    if (!transactionDate) {
      nextFieldErrors.transactionDate = 'Date is required.';
    }

    const trimmedDescription = description.trim();
    if (!trimmedDescription) {
      nextFieldErrors.description = 'Description is required.';
    } else if (trimmedDescription.length > 500) {
      nextFieldErrors.description = 'Must be at most 500 characters.';
    }

    const parsedAmount = parseAmountInput(amountInput, {
      allowNegative: false,
      allowZero: false,
    });
    if (parsedAmount === null) {
      nextFieldErrors.amount = 'Enter a positive amount (e.g., 89,50).';
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      return;
    }

    const parsedCategoryId =
      categoryId === '' ? null : Number(categoryId);

    const payload = {
      accountId: parsedAccountId,
      categoryId: parsedCategoryId,
      transactionDate,
      description: trimmedDescription,
      amount: parsedAmount!,
      type,
      direction: effectiveDirection,
    };

    setIsSubmitting(true);
    try {
      if (isEditing && transaction) {
        await updateTransaction(transaction.id, payload);
      } else {
        await createTransaction(payload);
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.transactions.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.balances.all }),
      ]);
      onClose();
    } catch (error) {
      if (error instanceof ApiError) {
        setFormError(error.detail);
        if (error.fieldErrors) {
          setFieldErrors(error.fieldErrors);
        }
      } else {
        setFormError(
          error instanceof Error
            ? error.message
            : 'Unable to save transaction.',
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleConfirmDelete() {
    if (!transaction) {
      return;
    }

    setFormError(null);
    setFieldErrors({});
    setIsDeleting(true);
    try {
      await deleteTransaction(transaction.id);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.transactions.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.balances.all }),
      ]);
      onClose();
    } catch (error) {
      if (error instanceof ApiError) {
        setFormError(error.detail);
      } else {
        setFormError(
          error instanceof Error
            ? error.message
            : 'Unable to delete transaction.',
        );
      }
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      {formError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-outflow/40 bg-outflow/10 px-4 py-3 text-sm text-outflow"
        >
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <span>{formError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="transaction-account-group"
                className="block text-sm font-medium text-text-primary"
              >
                Account
              </label>
              <select
                id="transaction-account-group"
                value={selectedGroupKey}
                onChange={(event) =>
                  handleAccountGroupChange(event.target.value)
                }
                disabled={busy || isAccountLocked}
                className="mt-1.5 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm text-text-primary focus:border-accent-cyan focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
              >
                {accountGroups.map((group) => (
                  <option key={group.key} value={group.key}>
                    {group.displayName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="transaction-account-type"
                className="block text-sm font-medium text-text-primary"
              >
                Account Type
              </label>
              <select
                id="transaction-account-type"
                value={accountId}
                onChange={(event) => setAccountId(event.target.value)}
                disabled={busy || isAccountLocked || groupAccounts.length <= 1}
                className="mt-1.5 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm text-text-primary focus:border-accent-cyan focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
              >
                {groupAccounts.map((account) => (
                  <option key={account.id} value={String(account.id)}>
                    {getAccountTypeOptionLabel(account, groupAccounts)}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {isAccountLocked && (
            <p className="mt-1 flex items-center gap-1 text-xs text-text-muted">
              <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Account cannot be changed for imported transactions.</span>
            </p>
          )}
          {fieldErrors.accountId && (
            <p className="mt-1 text-xs text-outflow">{fieldErrors.accountId}</p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="transaction-date"
              className="block text-sm font-medium text-text-primary"
            >
              Date
            </label>
            <input
              id="transaction-date"
              type="date"
              value={transactionDate}
              onChange={(event) => setTransactionDate(event.target.value)}
              disabled={busy}
              className="mt-1.5 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm text-text-primary focus:border-accent-cyan focus:outline-none disabled:opacity-60"
            />
            {fieldErrors.transactionDate && (
              <p className="mt-1 text-xs text-outflow">
                {fieldErrors.transactionDate}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="transaction-amount"
              className="block text-sm font-medium text-text-primary"
            >
              Amount
            </label>
            <input
              id="transaction-amount"
              type="text"
              inputMode="decimal"
              value={amountInput}
              onChange={(event) => setAmountInput(event.target.value)}
              placeholder="e.g., 89,50"
              disabled={busy}
              className="mt-1.5 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm tabular-nums text-text-primary placeholder:text-text-muted focus:border-accent-cyan focus:outline-none disabled:opacity-60"
            />
            {fieldErrors.amount && (
              <p className="mt-1 text-xs text-outflow">{fieldErrors.amount}</p>
            )}
          </div>
        </div>

        <div>
          <label
            htmlFor="transaction-description"
            className="block text-sm font-medium text-text-primary"
          >
            Description
          </label>
          <input
            id="transaction-description"
            type="text"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={500}
            placeholder="e.g., Supermarket, Salary, Rent"
            disabled={busy}
            className="mt-1.5 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-cyan focus:outline-none disabled:opacity-60"
          />
          {fieldErrors.description && (
            <p className="mt-1 text-xs text-outflow">
              {fieldErrors.description}
            </p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="transaction-type"
              className="block text-sm font-medium text-text-primary"
            >
              Type
            </label>
            <select
              id="transaction-type"
              value={type}
              onChange={(event) =>
                handleTypeChange(event.target.value as TransactionType)
              }
              disabled={busy}
              className="mt-1.5 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm text-text-primary focus:border-accent-cyan focus:outline-none disabled:opacity-60"
            >
              {TRANSACTION_TYPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            {fieldErrors.type && (
              <p className="mt-1 text-xs text-outflow">{fieldErrors.type}</p>
            )}
          </div>

          <div>
            <span className="block text-sm font-medium text-text-primary">
              Direction
            </span>
            {lockedDirection !== null ? (
              <div
                aria-label="Direction"
                className="mt-1.5 flex items-center gap-2 rounded-xl border border-border-subtle bg-surface-elevated/60 px-3.5 py-2.5 text-sm text-text-secondary"
              >
                <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="font-medium text-text-primary">
                  {TRANSACTION_DIRECTION_LABELS[lockedDirection]}
                </span>
                <span className="text-xs text-text-muted">
                  (Locked for {TRANSACTION_TYPE_LABELS[type]})
                </span>
              </div>
            ) : (
              <div
                role="group"
                aria-label="Direction"
                className="mt-1.5 grid grid-cols-2 gap-2"
              >
                {TRANSACTION_DIRECTION_OPTIONS.map((option) => {
                  const active = effectiveDirection === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={active}
                      disabled={busy}
                      onClick={() => setDirection(option.value)}
                      className={`rounded-xl border px-3 py-2 text-sm font-medium transition-colors disabled:opacity-60 ${
                        active
                          ? 'border-accent-cyan/60 bg-accent-cyan/15 text-accent-cyan'
                          : 'border-border-subtle bg-canvas text-text-secondary hover:text-text-primary'
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            )}
            {fieldErrors.direction && (
              <p className="mt-1 text-xs text-outflow">
                {fieldErrors.direction}
              </p>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="transaction-category"
              className="block text-sm font-medium text-text-primary"
            >
              Category
            </label>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setShowNewCategory((prev) => !prev);
                setNewCategoryError(null);
              }}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-medium text-accent-cyan transition-colors hover:bg-accent-cyan/10 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>New category</span>
            </button>
          </div>

          <select
            id="transaction-category"
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
            disabled={busy}
            className="w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm text-text-primary focus:border-accent-cyan focus:outline-none disabled:opacity-60"
          >
            <option value="">Uncategorized</option>
            {allCategories.map((category) => (
              <option key={category.id} value={String(category.id)}>
                {category.name}
              </option>
            ))}
          </select>

          {showNewCategory && (
            <div className="space-y-2 rounded-xl border border-border-subtle bg-surface-elevated/70 p-3">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  aria-label="New category name"
                  value={newCategoryName}
                  onChange={(event) => setNewCategoryName(event.target.value)}
                  onKeyDown={handleNewCategoryKeyDown}
                  maxLength={100}
                  placeholder="Category name"
                  disabled={isCreatingCategory}
                  autoFocus
                  className="min-w-0 flex-1 rounded-lg border border-border-subtle bg-canvas px-3 py-1.5 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-cyan focus:outline-none disabled:opacity-60"
                />
                <button
                  type="button"
                  disabled={isCreatingCategory}
                  onClick={() => void handleCreateCategory()}
                  className="inline-flex items-center gap-1 rounded-lg border border-accent-cyan/50 bg-accent-cyan/20 px-3 py-1.5 text-xs font-semibold text-accent-cyan transition-colors hover:bg-accent-cyan/30 disabled:opacity-50"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isCreatingCategory ? 'Adding...' : 'Add'}</span>
                </button>
                <button
                  type="button"
                  disabled={isCreatingCategory}
                  onClick={() => {
                    setShowNewCategory(false);
                    setNewCategoryName('');
                    setNewCategoryError(null);
                  }}
                  className="rounded-lg border border-border-subtle bg-canvas px-2.5 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:text-text-primary disabled:opacity-50"
                >
                  Cancel
                </button>
              </div>
              {newCategoryError && (
                <p className="text-xs text-outflow">{newCategoryError}</p>
              )}
            </div>
          )}

          {fieldErrors.categoryId && (
            <p className="mt-1 text-xs text-outflow">
              {fieldErrors.categoryId}
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-xl border border-border-subtle bg-surface-elevated px-4 py-2 text-sm font-medium text-text-secondary transition-colors hover:text-text-primary disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl border border-accent-cyan/50 bg-accent-cyan/20 px-4 py-2 text-sm font-semibold text-accent-cyan transition-colors hover:bg-accent-cyan/30 disabled:opacity-50"
          >
            {isSubmitting
              ? 'Saving...'
              : isEditing
                ? 'Save Changes'
                : 'Create Transaction'}
          </button>
        </div>
      </form>

      {isEditing && transaction && (
        <div className="border-t border-border-subtle pt-4">
          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-outflow/30 bg-outflow/10 px-3 py-2 text-sm font-medium text-outflow transition-colors hover:bg-outflow/20 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>Delete Transaction</span>
            </button>
          ) : (
            <div className="space-y-3 rounded-xl border border-outflow/40 bg-outflow/10 p-4">
              <p className="text-sm text-text-primary">
                Delete{' '}
                <span className="font-semibold">{transaction.description}</span>
                ? This action cannot be undone.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleConfirmDelete()}
                  disabled={busy}
                  className="rounded-lg border border-outflow/60 bg-outflow/25 px-3 py-1.5 text-sm font-semibold text-outflow transition-colors hover:bg-outflow/35 disabled:opacity-50"
                >
                  {isDeleting ? 'Deleting...' : 'Confirm Delete'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  disabled={busy}
                  className="rounded-lg border border-border-subtle bg-surface-elevated px-3 py-1.5 text-sm font-medium text-text-secondary transition-colors hover:text-text-primary disabled:opacity-50"
                >
                  Keep Transaction
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
