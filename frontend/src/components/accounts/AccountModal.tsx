import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  createAccount,
  deleteAccount,
  updateAccount,
  upsertManualBalanceSnapshot,
} from '../../api/accounts';
import { ApiError } from '../../api/client';
import type { AccountResponse, AccountType } from '../../api/types';
import { parseAmountInput } from '../../lib/format';
import { queryKeys } from '../../lib/queryKeys';
import { Modal } from '../ui/Modal';
import { ACCOUNT_TYPE_OPTIONS, getTodayIsoDate } from './accountMeta';

export interface AccountModalProps {
  open: boolean;
  account: AccountResponse | null;
  initialConfirmDelete?: boolean;
  isFirstAccount?: boolean;
  onClose: () => void;
  onAccountCreated: (account: AccountResponse, snapshotWarning?: string) => void;
  onAccountUpdated: (account: AccountResponse) => void;
  onAccountDeleted: (accountId: number) => void;
}

export function AccountModal({
  open,
  account,
  initialConfirmDelete = false,
  isFirstAccount = false,
  onClose,
  onAccountCreated,
  onAccountUpdated,
  onAccountDeleted,
}: AccountModalProps) {
  const [isBusy, setIsBusy] = useState(false);

  const isEditing = account !== null;
  const title = isEditing
    ? 'Edit Account'
    : isFirstAccount
      ? 'Create First Account'
      : 'Add Account';
  const description = isEditing
    ? 'Update account details or delete this account.'
    : 'Register a checking, savings, or credit card account.';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      closeDisabled={isBusy}
    >
      <AccountModalForm
        key={account?.id ?? 'new'}
        account={account}
        initialConfirmDelete={initialConfirmDelete}
        onBusyChange={setIsBusy}
        onClose={onClose}
        onAccountCreated={onAccountCreated}
        onAccountUpdated={onAccountUpdated}
        onAccountDeleted={onAccountDeleted}
      />
    </Modal>
  );
}

interface AccountModalFormProps {
  account: AccountResponse | null;
  initialConfirmDelete: boolean;
  onBusyChange: (busy: boolean) => void;
  onClose: () => void;
  onAccountCreated: (account: AccountResponse, snapshotWarning?: string) => void;
  onAccountUpdated: (account: AccountResponse) => void;
  onAccountDeleted: (accountId: number) => void;
}

function AccountModalForm({
  account,
  initialConfirmDelete,
  onBusyChange,
  onClose,
  onAccountCreated,
  onAccountUpdated,
  onAccountDeleted,
}: AccountModalFormProps) {
  const queryClient = useQueryClient();
  const isEditing = account !== null;

  const [name, setName] = useState(account?.name ?? '');
  const [institution, setInstitution] = useState(account?.institution ?? '');
  const [type, setType] = useState<AccountType>(account?.type ?? 'CHECKING');
  const [initialBalance, setInitialBalance] = useState('');
  const [asOfDate, setAsOfDate] = useState(getTodayIsoDate);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(initialConfirmDelete);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});

    const trimmedName = name.trim();
    const trimmedInstitution = institution.trim();
    const nextFieldErrors: Record<string, string> = {};

    if (!trimmedName) {
      nextFieldErrors.name = 'Account name is required.';
    } else if (trimmedName.length > 100) {
      nextFieldErrors.name = 'Must be at most 100 characters.';
    }

    if (!trimmedInstitution) {
      nextFieldErrors.institution = 'Institution is required.';
    } else if (trimmedInstitution.length > 50) {
      nextFieldErrors.institution = 'Must be at most 50 characters.';
    }

    let parsedInitialBalance: number | null = null;
    if (!isEditing && initialBalance.trim().length > 0) {
      parsedInitialBalance = parseAmountInput(initialBalance, {
        allowNegative: true,
        allowZero: true,
      });
      if (parsedInitialBalance === null) {
        nextFieldErrors.balance =
          'Enter a valid amount (e.g., 1234,56 or -250.00).';
      }
      if (!asOfDate) {
        nextFieldErrors.asOfDate = 'Balance date is required.';
      }
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      return;
    }

    setIsSubmitting(true);
    try {
      if (isEditing && account) {
        const updated = await updateAccount(account.id, {
          name: trimmedName,
          institution: trimmedInstitution,
          type,
        });
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: queryKeys.accounts.all }),
          queryClient.invalidateQueries({
            queryKey: queryKeys.accounts.detail(account.id),
          }),
        ]);
        onAccountUpdated(updated);
        onClose();
        return;
      }

      const created = await createAccount({
        name: trimmedName,
        institution: trimmedInstitution,
        type,
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.accounts.all });

      if (parsedInitialBalance !== null) {
        try {
          await upsertManualBalanceSnapshot(created.id, {
            balance: parsedInitialBalance,
            asOfDate,
          });
          await Promise.all([
            queryClient.invalidateQueries({
              queryKey: queryKeys.balances.byAccount(created.id),
            }),
            queryClient.invalidateQueries({
              queryKey: queryKeys.snapshots.byAccount(created.id),
            }),
          ]);
          onAccountCreated(created);
        } catch (snapshotError) {
          const reason =
            snapshotError instanceof Error
              ? snapshotError.message
              : 'Unknown error';
          onAccountCreated(
            created,
            `Account created, but the starting balance could not be saved (${reason}). Use Set Balance to try again.`,
          );
        }
      } else {
        onAccountCreated(created);
      }

      onClose();
    } catch (error) {
      if (error instanceof ApiError) {
        setFormError(error.detail);
        if (error.fieldErrors) {
          setFieldErrors(error.fieldErrors);
        }
      } else {
        setFormError(
          error instanceof Error ? error.message : 'Unable to save account.',
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleConfirmDelete() {
    if (!account) {
      return;
    }

    setFormError(null);
    setFieldErrors({});
    setIsDeleting(true);
    try {
      await deleteAccount(account.id);
      queryClient.removeQueries({
        queryKey: queryKeys.balances.byAccount(account.id),
      });
      queryClient.removeQueries({
        queryKey: queryKeys.snapshots.byAccount(account.id),
      });
      queryClient.removeQueries({
        queryKey: queryKeys.accounts.detail(account.id),
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.accounts.all });
      onAccountDeleted(account.id);
      onClose();
    } catch (error) {
      if (error instanceof ApiError) {
        setFormError(error.detail);
      } else {
        setFormError(
          error instanceof Error ? error.message : 'Unable to delete account.',
        );
      }
    } finally {
      setIsDeleting(false);
    }
  }

  const busy = isSubmitting || isDeleting;

  useEffect(() => {
    onBusyChange(busy);
  }, [busy, onBusyChange]);

  useEffect(() => {
    return () => {
      onBusyChange(false);
    };
  }, [onBusyChange]);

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
          <label
            htmlFor="account-name"
            className="block text-sm font-medium text-text-primary"
          >
            Account Name
          </label>
          <input
            id="account-name"
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={100}
            placeholder="e.g., Main Checking"
            disabled={busy}
            className="mt-1.5 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-cyan focus:outline-none disabled:opacity-60"
          />
          {fieldErrors.name && (
            <p className="mt-1 text-xs text-outflow">{fieldErrors.name}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="account-institution"
            className="block text-sm font-medium text-text-primary"
          >
            Institution
          </label>
          <input
            id="account-institution"
            type="text"
            value={institution}
            onChange={(event) => setInstitution(event.target.value)}
            maxLength={50}
            placeholder="e.g., Nubank, Mercado Pago"
            disabled={busy}
            className="mt-1.5 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-cyan focus:outline-none disabled:opacity-60"
          />
          {fieldErrors.institution && (
            <p className="mt-1 text-xs text-outflow">
              {fieldErrors.institution}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="account-type"
            className="block text-sm font-medium text-text-primary"
          >
            Account Type
          </label>
          <select
            id="account-type"
            value={type}
            onChange={(event) => setType(event.target.value as AccountType)}
            disabled={busy}
            className="mt-1.5 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm text-text-primary focus:border-accent-cyan focus:outline-none disabled:opacity-60"
          >
            {ACCOUNT_TYPE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          {fieldErrors.type && (
            <p className="mt-1 text-xs text-outflow">{fieldErrors.type}</p>
          )}
        </div>

        {!isEditing && (
          <div className="space-y-3 rounded-xl border border-border-subtle bg-surface-elevated/60 p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-text-secondary">
              Optional Starting Balance
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="account-initial-balance"
                  className="block text-sm font-medium text-text-primary"
                >
                  Initial Balance
                </label>
                <input
                  id="account-initial-balance"
                  type="text"
                  inputMode="decimal"
                  value={initialBalance}
                  onChange={(event) => setInitialBalance(event.target.value)}
                  placeholder="e.g., 1250,00 or -320,50"
                  disabled={busy}
                  className="mt-1.5 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm tabular-nums text-text-primary placeholder:text-text-muted focus:border-accent-cyan focus:outline-none disabled:opacity-60"
                />
                {fieldErrors.balance && (
                  <p className="mt-1 text-xs text-outflow">
                    {fieldErrors.balance}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="account-initial-date"
                  className="block text-sm font-medium text-text-primary"
                >
                  As of Date
                </label>
                <input
                  id="account-initial-date"
                  type="date"
                  value={asOfDate}
                  onChange={(event) => setAsOfDate(event.target.value)}
                  disabled={busy}
                  className="mt-1.5 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm text-text-primary focus:border-accent-cyan focus:outline-none disabled:opacity-60"
                />
                {fieldErrors.asOfDate && (
                  <p className="mt-1 text-xs text-outflow">
                    {fieldErrors.asOfDate}
                  </p>
                )}
              </div>
            </div>
            <p className="text-xs text-text-muted">
              Negative balances are allowed (for example, credit card debt or
              overdrafts).
            </p>
          </div>
        )}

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
                : 'Create Account'}
          </button>
        </div>
      </form>

      {isEditing && account && (
        <div className="border-t border-border-subtle pt-4">
          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-outflow/30 bg-outflow/10 px-3 py-2 text-sm font-medium text-outflow transition-colors hover:bg-outflow/20 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>Delete Account</span>
            </button>
          ) : (
            <div className="space-y-3 rounded-xl border border-outflow/40 bg-outflow/10 p-4">
              <p className="text-sm text-text-primary">
                Delete <span className="font-semibold">{account.name}</span>?
                Accounts with existing transactions cannot be deleted.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleConfirmDelete}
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
                  Keep Account
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
