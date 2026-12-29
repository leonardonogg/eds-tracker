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
import {
  ACCOUNT_TYPE_OPTIONS,
  getTodayIsoDate,
  normalizeAccountGroupKey,
  type AccountSnapshotWarning,
} from './accountMeta';

export interface AccountModalProps {
  open: boolean;
  account: AccountResponse | null;
  initialConfirmDelete?: boolean;
  isFirstAccount?: boolean;
  prefilledGroupName?: string | null;
  existingGroupTypes?: readonly AccountType[];
  onClose: () => void;
  onAccountsCreated: (
    accounts: AccountResponse[],
    snapshotWarnings: AccountSnapshotWarning[],
  ) => void;
  onAccountUpdated: (account: AccountResponse) => void;
  onAccountDeleted: (accountId: number) => void;
}

export function AccountModal({
  open,
  account,
  initialConfirmDelete = false,
  isFirstAccount = false,
  prefilledGroupName = null,
  existingGroupTypes = [],
  onClose,
  onAccountsCreated,
  onAccountUpdated,
  onAccountDeleted,
}: AccountModalProps) {
  const [isBusy, setIsBusy] = useState(false);

  const isEditing = account !== null;
  const title = isEditing
    ? 'Edit Account'
    : prefilledGroupName
      ? 'Add Account Type'
      : isFirstAccount
        ? 'Create First Account'
        : 'Add Account';
  const description = isEditing
    ? 'Update account details or delete this account.'
    : prefilledGroupName
      ? `Add one or more account types under ${prefilledGroupName}.`
      : 'Register one or more account types under the same name.';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      closeDisabled={isBusy}
    >
      <AccountModalForm
        key={`${account?.id ?? 'new'}-${prefilledGroupName ?? ''}`}
        account={account}
        initialConfirmDelete={initialConfirmDelete}
        prefilledGroupName={prefilledGroupName}
        existingGroupTypes={existingGroupTypes}
        onBusyChange={setIsBusy}
        onClose={onClose}
        onAccountsCreated={onAccountsCreated}
        onAccountUpdated={onAccountUpdated}
        onAccountDeleted={onAccountDeleted}
      />
    </Modal>
  );
}

interface AccountModalFormProps {
  account: AccountResponse | null;
  initialConfirmDelete: boolean;
  prefilledGroupName: string | null;
  existingGroupTypes: readonly AccountType[];
  onBusyChange: (busy: boolean) => void;
  onClose: () => void;
  onAccountsCreated: (
    accounts: AccountResponse[],
    snapshotWarnings: AccountSnapshotWarning[],
  ) => void;
  onAccountUpdated: (account: AccountResponse) => void;
  onAccountDeleted: (accountId: number) => void;
}

function AccountModalForm({
  account,
  initialConfirmDelete,
  prefilledGroupName,
  existingGroupTypes,
  onBusyChange,
  onClose,
  onAccountsCreated,
  onAccountUpdated,
  onAccountDeleted,
}: AccountModalFormProps) {
  const queryClient = useQueryClient();
  const isEditing = account !== null;

  const [name, setName] = useState(account?.name ?? prefilledGroupName ?? '');
  const [editType, setEditType] = useState<AccountType>(
    account?.type ?? 'CHECKING',
  );
  const [selectedTypes, setSelectedTypes] = useState<AccountType[]>(() =>
    prefilledGroupName ? [] : ['CHECKING'],
  );
  const [initialBalances, setInitialBalances] = useState<
    Record<AccountType, string>
  >({
    CHECKING: '',
    SAVINGS: '',
    CREDIT_CARD: '',
  });
  const [asOfDate, setAsOfDate] = useState(getTodayIsoDate);
  const [createdTypesInSession, setCreatedTypesInSession] = useState<string[]>(
    [],
  );

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(initialConfirmDelete);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const currentGroupKey = normalizeAccountGroupKey(name);
  const matchesPrefilledGroup =
    prefilledGroupName !== null &&
    currentGroupKey === normalizeAccountGroupKey(prefilledGroupName);

  function getSessionTypeKey(groupKey: string, type: AccountType): string {
    return `${groupKey}:${type}`;
  }

  function isCreatedInSession(type: AccountType): boolean {
    return createdTypesInSession.includes(
      getSessionTypeKey(currentGroupKey, type),
    );
  }

  function isTypeDisabled(type: AccountType): boolean {
    if (isCreatedInSession(type)) {
      return true;
    }
    return matchesPrefilledGroup && existingGroupTypes.includes(type);
  }

  function toggleType(type: AccountType) {
    if (isTypeDisabled(type)) {
      return;
    }
    setSelectedTypes((prev) =>
      prev.includes(type) ? prev.filter((item) => item !== type) : [...prev, type],
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});

    const trimmedName = name.trim();
    const nextFieldErrors: Record<string, string> = {};

    if (!trimmedName) {
      nextFieldErrors.name = 'Account name is required.';
    } else if (trimmedName.length > 100) {
      nextFieldErrors.name = 'Must be at most 100 characters.';
    }

    if (isEditing && account) {
      if (Object.keys(nextFieldErrors).length > 0) {
        setFieldErrors(nextFieldErrors);
        return;
      }

      setIsSubmitting(true);
      try {
        const updated = await updateAccount(account.id, {
          name: trimmedName,
          institution: account.institution,
          type: editType,
        });
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: queryKeys.accounts.all }),
          queryClient.invalidateQueries({
            queryKey: queryKeys.accounts.detail(account.id),
          }),
        ]);
        onAccountUpdated(updated);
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
      return;
    }

    const typesToCreate = ACCOUNT_TYPE_OPTIONS.map((opt) => opt.value).filter(
      (type) => selectedTypes.includes(type) && !isTypeDisabled(type),
    );

    if (typesToCreate.length === 0) {
      nextFieldErrors.types = 'Select at least one account type.';
    }

    const parsedBalances: Partial<Record<AccountType, number>> = {};
    let hasAnyBalance = false;

    for (const type of typesToCreate) {
      const raw = initialBalances[type].trim();
      if (raw.length === 0) {
        continue;
      }
      hasAnyBalance = true;
      const parsed = parseAmountInput(raw, {
        allowNegative: true,
        allowZero: true,
      });
      if (parsed === null) {
        nextFieldErrors[`balance_${type}`] =
          'Enter a valid amount (e.g., 1234,56 or -250.00).';
      } else {
        parsedBalances[type] = parsed;
      }
    }

    if (hasAnyBalance && !asOfDate) {
      nextFieldErrors.asOfDate = 'Balance date is required.';
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      return;
    }

    setIsSubmitting(true);
    const createdAccounts: AccountResponse[] = [];
    const snapshotWarnings: AccountSnapshotWarning[] = [];
    const failedMessages: string[] = [];

    try {
      for (const type of typesToCreate) {
        const optionLabel =
          ACCOUNT_TYPE_OPTIONS.find((opt) => opt.value === type)?.label ?? type;
        try {
          const created = await createAccount({
            name: trimmedName,
            institution: null,
            type,
          });
          createdAccounts.push(created);

          const initialBalance = parsedBalances[type];
          if (initialBalance !== undefined) {
            try {
              await upsertManualBalanceSnapshot(created.id, {
                balance: initialBalance,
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
            } catch (snapshotError) {
              const reason =
                snapshotError instanceof Error
                  ? snapshotError.message
                  : 'Unknown error';
              snapshotWarnings.push({
                accountId: created.id,
                accountName: created.name,
                accountType: created.type,
                message: `Account created, but the starting balance could not be saved (${reason}). Use Balance Details to try again.`,
              });
            }
          }
        } catch (error) {
          if (error instanceof ApiError) {
            failedMessages.push(`${optionLabel}: ${error.detail}`);
            if (error.fieldErrors && typesToCreate.length === 1) {
              setFieldErrors(error.fieldErrors);
            }
          } else {
            const reason =
              error instanceof Error
                ? error.message
                : 'Unable to create account.';
            failedMessages.push(`${optionLabel}: ${reason}`);
          }
        }
      }

      if (createdAccounts.length > 0) {
        await queryClient.invalidateQueries({
          queryKey: queryKeys.accounts.all,
        });
        onAccountsCreated(createdAccounts, snapshotWarnings);
      }

      if (failedMessages.length === 0) {
        onClose();
        return;
      }

      const newlyCreatedTypes = createdAccounts.map((item) => item.type);
      if (newlyCreatedTypes.length > 0) {
        const newlyCreatedKeys = createdAccounts.map((item) =>
          getSessionTypeKey(normalizeAccountGroupKey(item.name), item.type),
        );
        setCreatedTypesInSession((prev) => [
          ...new Set([...prev, ...newlyCreatedKeys]),
        ]);
        setSelectedTypes((prev) =>
          prev.filter((type) => !newlyCreatedTypes.includes(type)),
        );
      }

      const summaryPrefix =
        createdAccounts.length > 0
          ? `Created ${createdAccounts.length} ${
              createdAccounts.length === 1 ? 'account' : 'accounts'
            }, but failed for: `
          : '';
      setFormError(`${summaryPrefix}${failedMessages.join(' | ')}`);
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
  const activeSelectedTypes = ACCOUNT_TYPE_OPTIONS.map(
    (opt) => opt.value,
  ).filter((type) => selectedTypes.includes(type) && !isTypeDisabled(type));

  useEffect(() => {
    onBusyChange(busy);
  }, [busy, onBusyChange]);

  useEffect(() => {
    return () => {
      onBusyChange(false);
    };
  }, [onBusyChange]);

  const submitLabel = isSubmitting
    ? 'Saving...'
    : isEditing
      ? 'Save Changes'
      : activeSelectedTypes.length > 1
        ? `Create ${activeSelectedTypes.length} Accounts`
        : 'Create Account';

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
            placeholder="e.g., Nubank, Mercado Pago, Wallet"
            disabled={busy}
            className="mt-1.5 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-cyan focus:outline-none disabled:opacity-60"
          />
          {fieldErrors.name && (
            <p className="mt-1 text-xs text-outflow">{fieldErrors.name}</p>
          )}
        </div>

        {isEditing ? (
          <div>
            <label
              htmlFor="account-type"
              className="block text-sm font-medium text-text-primary"
            >
              Account Type
            </label>
            <select
              id="account-type"
              value={editType}
              onChange={(event) =>
                setEditType(event.target.value as AccountType)
              }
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
        ) : (
          <div className="space-y-4">
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-text-primary">
                Account Types
              </legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {ACCOUNT_TYPE_OPTIONS.map((option) => {
                  const createdHere = isCreatedInSession(option.value);
                  const alreadyExists =
                    matchesPrefilledGroup &&
                    existingGroupTypes.includes(option.value);
                  const disabled = createdHere || alreadyExists || busy;
                  const checked =
                    selectedTypes.includes(option.value) &&
                    !createdHere &&
                    !alreadyExists;

                  return (
                    <label
                      key={option.value}
                      className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 text-sm transition-colors ${
                        checked
                          ? 'border-accent-cyan/60 bg-accent-cyan/15 text-text-primary'
                          : 'border-border-subtle bg-canvas text-text-secondary hover:border-border-subtle hover:text-text-primary'
                      } ${disabled ? 'cursor-not-allowed opacity-55' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={disabled}
                        onChange={() => toggleType(option.value)}
                        className="h-4 w-4 accent-accent-cyan"
                      />
                      <span className="truncate font-medium">
                        {option.label}
                      </span>
                      {(createdHere || alreadyExists) && (
                        <span className="ml-auto rounded bg-surface-elevated px-1.5 py-0.5 text-[10px] font-medium text-text-muted">
                          {createdHere ? 'Created' : 'Added'}
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
              {fieldErrors.types && (
                <p className="text-xs text-outflow">{fieldErrors.types}</p>
              )}
            </fieldset>

            {activeSelectedTypes.length > 0 && (
              <div className="space-y-3 rounded-xl border border-border-subtle bg-surface-elevated/60 p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-text-secondary">
                  Optional Starting Balances
                </p>

                <div className="space-y-3">
                  {activeSelectedTypes.map((type) => {
                    const optionLabel =
                      ACCOUNT_TYPE_OPTIONS.find((opt) => opt.value === type)
                        ?.label ?? type;
                    const inputId = `account-initial-balance-${type.toLowerCase()}`;
                    const errorKey = `balance_${type}`;

                    return (
                      <div key={type}>
                        <label
                          htmlFor={inputId}
                          className="block text-sm font-medium text-text-primary"
                        >
                          {optionLabel} Initial Balance
                        </label>
                        <input
                          id={inputId}
                          type="text"
                          inputMode="decimal"
                          value={initialBalances[type]}
                          onChange={(event) =>
                            setInitialBalances((prev) => ({
                              ...prev,
                              [type]: event.target.value,
                            }))
                          }
                          placeholder={
                            type === 'CREDIT_CARD'
                              ? 'e.g., -320,50'
                              : 'e.g., 1250,00'
                          }
                          disabled={busy}
                          className="mt-1.5 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm tabular-nums text-text-primary placeholder:text-text-muted focus:border-accent-cyan focus:outline-none disabled:opacity-60"
                        />
                        {fieldErrors[errorKey] && (
                          <p className="mt-1 text-xs text-outflow">
                            {fieldErrors[errorKey]}
                          </p>
                        )}
                      </div>
                    );
                  })}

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
                  Negative balances are allowed (for example, credit card debt
                  or overdrafts).
                </p>
              </div>
            )}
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
            {submitLabel}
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
