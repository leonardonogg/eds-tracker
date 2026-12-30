import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Info,
  Upload,
  X,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import { getAccountBalance, upsertBalanceSnapshot } from '../../api/accounts';
import { ApiError } from '../../api/client';
import { importStatement } from '../../api/imports';
import type {
  AccountResponse,
  AccountType,
  ImportResponse,
  StatementFormat,
} from '../../api/types';
import { formatCurrency, formatDate } from '../../lib/format';
import { queryKeys } from '../../lib/queryKeys';
import {
  ACCOUNT_TYPE_LABELS,
  groupAccountsByName,
  normalizeAccountGroupKey,
} from '../accounts/accountMeta';
import { Modal } from '../ui/Modal';

const MAX_CSV_BYTES = 5 * 1024 * 1024;

const STATEMENT_FORMAT_LABELS: Record<StatementFormat, string> = {
  NUBANK_CHECKING: 'Nubank Checking',
  NUBANK_CREDIT_CARD: 'Nubank Credit Card',
  MERCADO_PAGO_CHECKING: 'Mercado Pago Checking',
};

const ACCOUNT_TYPE_FORMAT_GUIDANCE: Record<
  AccountType,
  { tone: 'info' | 'warning'; text: string }
> = {
  CHECKING: {
    tone: 'info',
    text: 'Supported formats: Nubank Checking CSV (,) or Mercado Pago Checking CSV (;, includes closing balance).',
  },
  CREDIT_CARD: {
    tone: 'info',
    text: 'Supported format: Nubank Credit Card CSV (,).',
  },
  SAVINGS: {
    tone: 'warning',
    text: 'No dedicated CSV parser is currently available for savings accounts. Imports will be rejected by the backend.',
  },
};

export interface ImportModalProps {
  open: boolean;
  accounts: readonly AccountResponse[];
  defaultAccountId: number | null;
  defaultGroupKey?: string | null;
  onClose: () => void;
}

export function ImportModal({
  open,
  accounts,
  defaultAccountId,
  defaultGroupKey = null,
  onClose,
}: ImportModalProps) {
  const [isBusy, setIsBusy] = useState(false);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Import CSV Statement"
      description="Upload a bank or credit card statement CSV to import transactions with automatic deduplication."
      closeDisabled={isBusy}
    >
      <ImportModalContent
        key={`${defaultAccountId ?? 'none'}-${defaultGroupKey ?? 'none'}`}
        accounts={accounts}
        defaultAccountId={defaultAccountId}
        defaultGroupKey={defaultGroupKey}
        onBusyChange={setIsBusy}
        onClose={onClose}
      />
    </Modal>
  );
}

interface ImportModalContentProps {
  accounts: readonly AccountResponse[];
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

function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function validateCsvFile(file: File): string | null {
  if (!file.name.toLowerCase().endsWith('.csv')) {
    return 'Only .csv statement files are supported.';
  }
  if (file.size === 0) {
    return 'The selected CSV file is empty.';
  }
  if (file.size > MAX_CSV_BYTES) {
    return 'File exceeds the maximum allowed size of 5 MB.';
  }
  return null;
}

type SnapshotDecision = 'pending' | 'applied' | 'kept';

function ImportModalContent({
  accounts,
  defaultAccountId,
  defaultGroupKey,
  onBusyChange,
  onClose,
}: ImportModalContentProps) {
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const accountGroups = groupAccountsByName(accounts);

  const defaultAccount =
    defaultAccountId !== null
      ? (accounts.find((account) => account.id === defaultAccountId) ?? null)
      : null;
  const matchedDefaultGroup =
    defaultAccount !== null
      ? (accountGroups.find(
          (group) => group.key === normalizeAccountGroupKey(defaultAccount.name),
        ) ?? null)
      : defaultGroupKey !== null
        ? (accountGroups.find((group) => group.key === defaultGroupKey) ?? null)
        : null;

  const [selectedGroupKey, setSelectedGroupKey] = useState<string>(
    () => matchedDefaultGroup?.key ?? '',
  );
  const [accountId, setAccountId] = useState<string>(() => {
    if (defaultAccount) {
      return String(defaultAccount.id);
    }
    if (matchedDefaultGroup && matchedDefaultGroup.accounts.length === 1) {
      return String(matchedDefaultGroup.accounts[0].id);
    }
    return '';
  });

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isApplyingSnapshot, setIsApplyingSnapshot] = useState(false);

  const [accountError, setAccountError] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);

  const [importResult, setImportResult] = useState<ImportResponse | null>(null);
  const [snapshotDecision, setSnapshotDecision] =
    useState<SnapshotDecision>('pending');

  const selectedGroup =
    accountGroups.find((group) => group.key === selectedGroupKey) ?? null;
  const groupAccounts = selectedGroup?.accounts ?? [];
  const selectedAccount =
    accounts.find((account) => String(account.id) === accountId) ?? null;
  const busy = isUploading || isApplyingSnapshot;

  useEffect(() => {
    onBusyChange(busy);
  }, [busy, onBusyChange]);

  useEffect(() => {
    return () => {
      onBusyChange(false);
    };
  }, [onBusyChange]);

  const detectedSnapshot = importResult?.detectedBalanceSnapshot ?? null;
  const balanceQuery = useQuery({
    queryKey: queryKeys.balances.byAccount(importResult?.accountId ?? -1),
    queryFn: () => getAccountBalance(importResult!.accountId),
    enabled: importResult !== null && detectedSnapshot !== null,
  });

  function clearFileInput() {
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  function handleGroupChange(nextGroupKey: string) {
    setSelectedGroupKey(nextGroupKey);
    setAccountError(null);
    setUploadError(null);

    if (!nextGroupKey) {
      setAccountId('');
      return;
    }

    const nextGroup = accountGroups.find((group) => group.key === nextGroupKey);
    if (nextGroup && nextGroup.accounts.length === 1) {
      setAccountId(String(nextGroup.accounts[0].id));
    } else {
      setAccountId('');
    }
  }

  function handleAccountTypeChange(nextAccountId: string) {
    setAccountId(nextAccountId);
    setAccountError(null);
    setUploadError(null);
  }

  function applyCandidateFile(file: File | null) {
    setUploadError(null);
    if (!file) {
      return;
    }

    const validationMessage = validateCsvFile(file);
    if (validationMessage) {
      setSelectedFile(null);
      setFileError(validationMessage);
      clearFileInput();
      return;
    }

    setFileError(null);
    setSelectedFile(file);
  }

  function handleFileInputChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    applyCandidateFile(file);
  }

  function handleClearFile() {
    setSelectedFile(null);
    setFileError(null);
    setUploadError(null);
    clearFileInput();
  }

  function handleDragEnter(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (!busy) {
      setIsDragging(true);
    }
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (!busy) {
      setIsDragging(true);
    }
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
      return;
    }
    setIsDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    if (busy) {
      return;
    }

    const droppedFile = event.dataTransfer.files?.[0] ?? null;
    applyCandidateFile(droppedFile);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setUploadError(null);

    let hasError = false;
    if (!selectedAccount) {
      setAccountError('Select an account and account type.');
      hasError = true;
    } else {
      setAccountError(null);
    }

    if (!selectedFile) {
      setFileError('Select a .csv statement file to import.');
      hasError = true;
    } else {
      const validationMessage = validateCsvFile(selectedFile);
      if (validationMessage) {
        setSelectedFile(null);
        setFileError(validationMessage);
        clearFileInput();
        hasError = true;
      } else {
        setFileError(null);
      }
    }

    if (hasError || !selectedAccount || !selectedFile) {
      return;
    }

    setIsUploading(true);
    try {
      const response = await importStatement(selectedAccount.id, selectedFile, {
        applyBalanceSnapshot: false,
      });
      setImportResult(response);
      setSnapshotDecision('pending');
      setSnapshotError(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.transactions.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.balances.all }),
      ]);
    } catch (error) {
      if (error instanceof ApiError) {
        setUploadError(error.detail);
      } else {
        setUploadError(
          error instanceof Error
            ? error.message
            : 'Unable to import CSV statement.',
        );
      }
    } finally {
      setIsUploading(false);
    }
  }

  async function handleUseStatementBalance() {
    if (!importResult || !detectedSnapshot) {
      return;
    }

    setSnapshotError(null);
    setIsApplyingSnapshot(true);
    try {
      await upsertBalanceSnapshot(importResult.accountId, {
        balance: detectedSnapshot.balance,
        asOfDate: detectedSnapshot.asOfDate,
        source: 'STATEMENT',
      });
      setSnapshotDecision('applied');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.balances.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.snapshots.all }),
      ]);
    } catch (error) {
      if (error instanceof ApiError) {
        setSnapshotError(error.detail);
      } else {
        setSnapshotError(
          error instanceof Error
            ? error.message
            : 'Unable to save statement balance snapshot.',
        );
      }
    } finally {
      setIsApplyingSnapshot(false);
    }
  }

  function handleImportAnother() {
    setImportResult(null);
    setSelectedFile(null);
    setFileError(null);
    setUploadError(null);
    setSnapshotError(null);
    setSnapshotDecision('pending');
    clearFileInput();
  }

  if (importResult) {
    const importedAccount =
      accounts.find((account) => account.id === importResult.accountId) ??
      selectedAccount;
    const balanceStatusText =
      snapshotDecision === 'applied'
        ? 'Statement balance applied'
        : snapshotDecision === 'kept'
          ? 'Current balance kept'
          : detectedSnapshot
            ? 'Pending confirmation'
            : importResult.balanceSnapshotUpdated
              ? 'Updated'
              : 'Not included in statement';

    return (
      <div className="space-y-5">
        <div
          role="status"
          className="flex items-start gap-3 rounded-xl border border-inflow/40 bg-inflow/10 px-4 py-3 text-sm text-inflow"
        >
          <CheckCircle2
            className="mt-0.5 h-5 w-5 shrink-0"
            aria-hidden="true"
          />
          <div>
            <p className="font-semibold">Import completed</p>
            <p className="mt-0.5 text-xs text-text-secondary">
              {importedAccount
                ? `${importedAccount.name} (${ACCOUNT_TYPE_LABELS[importedAccount.type]}) · `
                : ''}
              {STATEMENT_FORMAT_LABELS[importResult.detectedFormat]}
            </p>
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-border-subtle bg-surface-elevated/60 p-3">
            <dt className="text-xs text-text-secondary">Total Rows</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums text-text-primary">
              {importResult.totalRows}
            </dd>
          </div>
          <div className="rounded-xl border border-border-subtle bg-surface-elevated/60 p-3">
            <dt className="text-xs text-text-secondary">Imported</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums text-inflow">
              {importResult.importedCount}
            </dd>
          </div>
          <div className="col-span-2 rounded-xl border border-border-subtle bg-surface-elevated/60 p-3 sm:col-span-1">
            <dt className="text-xs text-text-secondary">Duplicates Skipped</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums text-text-primary">
              {importResult.skippedDuplicatesCount}
            </dd>
          </div>
        </dl>

        <div className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle bg-canvas/50 px-4 py-2.5 text-xs">
          <span className="text-text-secondary">Balance Snapshot</span>
          <span className="font-medium text-text-primary">
            {balanceStatusText}
          </span>
        </div>

        {detectedSnapshot && snapshotDecision === 'pending' && (
          <section
            aria-label="Statement balance confirmation"
            className="space-y-4 rounded-xl border border-accent-cyan/40 bg-accent-cyan/5 p-4"
          >
            <div>
              <h3 className="text-sm font-semibold text-text-primary">
                Statement balance detected
              </h3>
              <p className="mt-1 text-xs text-text-secondary">
                Compare the statement closing balance with your current
                estimated balance before saving it as a Statement snapshot.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-border-subtle bg-surface p-3">
                <p className="text-xs text-text-secondary">Statement Balance</p>
                <p
                  className={`mt-1 text-base font-semibold tabular-nums ${
                    detectedSnapshot.balance < 0
                      ? 'text-outflow'
                      : 'text-accent-cyan'
                  }`}
                >
                  {formatCurrency(detectedSnapshot.balance)}
                </p>
                <p className="mt-0.5 text-[11px] tabular-nums text-text-muted">
                  As of {formatDate(detectedSnapshot.asOfDate)}
                </p>
              </div>

              <div className="rounded-xl border border-border-subtle bg-surface p-3">
                <p className="text-xs text-text-secondary">
                  Current Estimated Balance
                </p>
                {balanceQuery.isPending || balanceQuery.isFetching ? (
                  <div
                    aria-label="Loading current balance"
                    className="mt-1.5 h-6 w-28 animate-pulse rounded bg-surface-elevated"
                  />
                ) : balanceQuery.isError ? (
                  <p className="mt-1 text-xs text-outflow">
                    Unable to load current balance.
                  </p>
                ) : balanceQuery.data ? (
                  <p
                    className={`mt-1 text-base font-semibold tabular-nums ${
                      balanceQuery.data.estimatedCurrentBalance < 0
                        ? 'text-outflow'
                        : 'text-text-primary'
                    }`}
                  >
                    {formatCurrency(balanceQuery.data.estimatedCurrentBalance)}
                  </p>
                ) : null}
              </div>
            </div>

            {snapshotError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-outflow/40 bg-outflow/10 px-3.5 py-2.5 text-xs text-outflow"
              >
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{snapshotError}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={isApplyingSnapshot}
                onClick={() => {
                  setSnapshotError(null);
                  setSnapshotDecision('kept');
                }}
                className="rounded-xl border border-border-subtle bg-surface-elevated px-3.5 py-2 text-xs font-medium text-text-secondary transition-colors hover:text-text-primary disabled:opacity-50 sm:text-sm"
              >
                Keep Current Balance
              </button>
              <button
                type="button"
                disabled={isApplyingSnapshot}
                onClick={() => void handleUseStatementBalance()}
                className="rounded-xl border border-accent-cyan/50 bg-accent-cyan/20 px-3.5 py-2 text-xs font-semibold text-accent-cyan transition-colors hover:bg-accent-cyan/30 disabled:opacity-50 sm:text-sm"
              >
                {isApplyingSnapshot ? 'Saving...' : 'Use Statement Balance'}
              </button>
            </div>
          </section>
        )}

        {detectedSnapshot && snapshotDecision === 'applied' && (
          <p className="rounded-xl border border-inflow/40 bg-inflow/10 px-4 py-2.5 text-xs text-inflow">
            Saved statement balance of{' '}
            <span className="font-semibold tabular-nums">
              {formatCurrency(detectedSnapshot.balance)}
            </span>{' '}
            as of {formatDate(detectedSnapshot.asOfDate)}.
          </p>
        )}

        {detectedSnapshot && snapshotDecision === 'kept' && (
          <p className="rounded-xl border border-border-subtle bg-surface-elevated/60 px-4 py-2.5 text-xs text-text-secondary">
            Current balance kept. No statement snapshot was saved.
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={isApplyingSnapshot}
            onClick={handleImportAnother}
            className="rounded-xl border border-border-subtle bg-surface-elevated px-4 py-2 text-sm font-medium text-text-secondary transition-colors hover:text-text-primary disabled:opacity-50"
          >
            Import Another File
          </button>
          <button
            type="button"
            disabled={isApplyingSnapshot}
            onClick={onClose}
            className="rounded-xl border border-accent-cyan/50 bg-accent-cyan/20 px-4 py-2 text-sm font-semibold text-accent-cyan transition-colors hover:bg-accent-cyan/30 disabled:opacity-50"
          >
            Done
          </button>
        </div>
      </div>
    );
  }

  const guidance = selectedAccount
    ? ACCOUNT_TYPE_FORMAT_GUIDANCE[selectedAccount.type]
    : null;

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {uploadError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-outflow/40 bg-outflow/10 px-4 py-3 text-sm text-outflow"
        >
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <span>{uploadError}</span>
        </div>
      )}

      <div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="import-account-group"
              className="block text-sm font-medium text-text-primary"
            >
              Account
            </label>
            <select
              id="import-account-group"
              value={selectedGroupKey}
              onChange={(event) => handleGroupChange(event.target.value)}
              disabled={busy}
              className="mt-1.5 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm text-text-primary focus:border-accent-cyan focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
            >
              <option value="">Select account...</option>
              {accountGroups.map((group) => (
                <option key={group.key} value={group.key}>
                  {group.displayName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="import-account-type"
              className="block text-sm font-medium text-text-primary"
            >
              Account Type
            </label>
            <select
              id="import-account-type"
              value={accountId}
              onChange={(event) => handleAccountTypeChange(event.target.value)}
              disabled={busy || !selectedGroup || groupAccounts.length <= 1}
              className="mt-1.5 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm text-text-primary focus:border-accent-cyan focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
            >
              {!selectedGroup ? (
                <option value="">Select account first...</option>
              ) : (
                <>
                  {groupAccounts.length > 1 && (
                    <option value="">Select account type...</option>
                  )}
                  {groupAccounts.map((account) => (
                    <option key={account.id} value={String(account.id)}>
                      {getAccountTypeOptionLabel(account, groupAccounts)}
                    </option>
                  ))}
                </>
              )}
            </select>
          </div>
        </div>
        {accountError && (
          <p className="mt-1 text-xs text-outflow">{accountError}</p>
        )}
      </div>

      {guidance ? (
        <div
          className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
            guidance.tone === 'warning'
              ? 'border-saving/40 bg-saving/10 text-saving'
              : 'border-border-subtle bg-surface-elevated/60 text-text-secondary'
          }`}
        >
          {guidance.tone === 'warning' ? (
            <AlertTriangle
              className="mt-0.5 h-3.5 w-3.5 shrink-0"
              aria-hidden="true"
            />
          ) : (
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>{guidance.text}</span>
        </div>
      ) : (
        <div className="flex items-start gap-2 rounded-xl border border-border-subtle bg-surface-elevated/40 px-3.5 py-2.5 text-xs text-text-muted">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Select an account and type to see supported CSV formats.</span>
        </div>
      )}

      <div>
        <span className="block text-sm font-medium text-text-primary">
          CSV Statement File
        </span>

        <div
          data-testid="csv-dropzone"
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`mt-1.5 rounded-xl border border-dashed p-5 text-center transition-colors focus-within:border-accent-cyan focus-within:ring-1 focus-within:ring-accent-cyan/40 ${
            isDragging
              ? 'border-accent-cyan bg-accent-cyan/10'
              : fileError
                ? 'border-outflow/50 bg-outflow/5'
                : 'border-border-subtle bg-canvas/50'
          }`}
        >
          <input
            ref={fileInputRef}
            id="import-csv-file"
            type="file"
            aria-label="CSV Statement File"
            accept=".csv,text/csv"
            disabled={busy}
            onChange={handleFileInputChange}
            className="sr-only"
          />

          {selectedFile ? (
            <div className="flex items-center justify-between gap-3 text-left">
              <div className="flex min-w-0 items-center gap-3">
                <FileSpreadsheet
                  className="h-6 w-6 shrink-0 text-accent-cyan"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-text-primary">
                    {selectedFile.name}
                  </p>
                  <p className="text-xs tabular-nums text-text-muted">
                    {formatFileSize(selectedFile.size)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                aria-label="Remove selected file"
                onClick={handleClearFile}
                className="rounded-lg border border-transparent p-1.5 text-text-muted transition-colors hover:border-border-subtle hover:bg-surface-elevated hover:text-text-primary disabled:opacity-50"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <Upload
                className="mx-auto h-6 w-6 text-text-muted"
                aria-hidden="true"
              />
              <p className="text-sm text-text-secondary">
                Drag and drop a CSV file here, or{' '}
                <label
                  htmlFor="import-csv-file"
                  className="cursor-pointer font-medium text-accent-cyan underline-offset-2 hover:underline"
                >
                  browse files
                </label>
              </p>
              <p className="text-xs text-text-muted">
                .csv only · Maximum size 5 MB
              </p>
            </div>
          )}
        </div>

        {fileError && (
          <p role="alert" className="mt-1 text-xs text-outflow">
            {fileError}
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
          className="inline-flex items-center gap-1.5 rounded-xl border border-accent-cyan/50 bg-accent-cyan/20 px-4 py-2 text-sm font-semibold text-accent-cyan transition-colors hover:bg-accent-cyan/30 disabled:opacity-50"
        >
          <Upload className="h-4 w-4" aria-hidden="true" />
          <span>{isUploading ? 'Importing...' : 'Import Statement'}</span>
        </button>
      </div>
    </form>
  );
}
