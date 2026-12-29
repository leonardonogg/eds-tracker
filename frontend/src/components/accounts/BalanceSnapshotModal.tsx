import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  deleteBalanceSnapshot,
  getAccountBalance,
  listBalanceSnapshots,
  upsertManualBalanceSnapshot,
} from '../../api/accounts';
import { ApiError } from '../../api/client';
import type { AccountResponse } from '../../api/types';
import { formatCurrency, formatDate, parseAmountInput } from '../../lib/format';
import { queryKeys } from '../../lib/queryKeys';
import { Modal } from '../ui/Modal';
import { ACCOUNT_TYPE_LABELS, getTodayIsoDate } from './accountMeta';

export interface BalanceSnapshotModalProps {
  open: boolean;
  account: AccountResponse | null;
  onClose: () => void;
  onSnapshotSaved?: (accountId: number) => void;
}

export function BalanceSnapshotModal({
  open,
  account,
  onClose,
  onSnapshotSaved,
}: BalanceSnapshotModalProps) {
  const [isBusy, setIsBusy] = useState(false);

  return (
    <Modal
      open={open && account !== null}
      onClose={onClose}
      closeDisabled={isBusy}
      title={
        account
          ? `Balance Details — ${account.name} (${ACCOUNT_TYPE_LABELS[account.type]})`
          : 'Balance Details'
      }
      description="Inspect how your current balance is calculated, record a manual snapshot, or manage existing snapshots."
    >
      {account && (
        <BalanceSnapshotContent
          key={account.id}
          account={account}
          onBusyChange={setIsBusy}
          onSnapshotSaved={onSnapshotSaved}
        />
      )}
    </Modal>
  );
}

interface BalanceSnapshotContentProps {
  account: AccountResponse;
  onBusyChange: (busy: boolean) => void;
  onSnapshotSaved?: (accountId: number) => void;
}

function BalanceSnapshotContent({
  account,
  onBusyChange,
  onSnapshotSaved,
}: BalanceSnapshotContentProps) {
  const queryClient = useQueryClient();

  const [balanceInput, setBalanceInput] = useState('');
  const [asOfDate, setAsOfDate] = useState(getTodayIsoDate);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const balanceQuery = useQuery({
    queryKey: queryKeys.balances.byAccount(account.id),
    queryFn: () => getAccountBalance(account.id),
  });

  const snapshotsQuery = useQuery({
    queryKey: queryKeys.snapshots.byAccount(account.id),
    queryFn: () => listBalanceSnapshots(account.id),
  });

  async function invalidateBalanceQueries() {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: queryKeys.snapshots.byAccount(account.id),
      }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.balances.byAccount(account.id),
      }),
    ]);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});

    const nextFieldErrors: Record<string, string> = {};
    const parsedBalance = parseAmountInput(balanceInput, {
      allowNegative: true,
      allowZero: true,
    });
    if (parsedBalance === null) {
      nextFieldErrors.balance =
        'Enter a valid signed amount (e.g., 1250,00 or -320,50).';
    }
    if (!asOfDate) {
      nextFieldErrors.asOfDate = 'Date is required.';
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      return;
    }

    setIsSubmitting(true);
    try {
      await upsertManualBalanceSnapshot(account.id, {
        balance: parsedBalance as number,
        asOfDate,
      });
      await invalidateBalanceQueries();
      setBalanceInput('');
      onSnapshotSaved?.(account.id);
    } catch (error) {
      if (error instanceof ApiError) {
        setFormError(error.detail);
        if (error.fieldErrors) {
          setFieldErrors(error.fieldErrors);
        }
      } else {
        setFormError(
          error instanceof Error ? error.message : 'Unable to save snapshot.',
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleDeleteSnapshot(snapshotId: number) {
    setFormError(null);
    setDeletingId(snapshotId);
    try {
      await deleteBalanceSnapshot(account.id, snapshotId);
      setConfirmDeleteId(null);
      await invalidateBalanceQueries();
    } catch (error) {
      if (error instanceof ApiError) {
        setFormError(error.detail);
      } else {
        setFormError(
          error instanceof Error ? error.message : 'Unable to delete snapshot.',
        );
      }
    } finally {
      setDeletingId(null);
    }
  }

  const balance = balanceQuery.data;
  const latestSnapshot = balance?.latestSnapshot ?? null;
  const snapshots = snapshotsQuery.data ?? [];
  const busy = isSubmitting || deletingId !== null;

  useEffect(() => {
    onBusyChange(busy);
  }, [busy, onBusyChange]);

  useEffect(() => {
    return () => {
      onBusyChange(false);
    };
  }, [onBusyChange]);

  return (
    <div className="max-h-[75vh] space-y-6 overflow-y-auto pr-1">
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

      <section
        aria-label="Balance breakdown"
        className="space-y-3 rounded-xl border border-border-subtle bg-surface-elevated/60 p-4"
      >
        <h3 className="text-xs font-medium uppercase tracking-wide text-text-secondary">
          Balance Breakdown
        </h3>

        {balanceQuery.isPending ? (
          <div
            aria-label="Loading balance breakdown"
            className="h-28 animate-pulse rounded-lg bg-canvas/50"
          />
        ) : balanceQuery.isError ? (
          <p role="alert" className="text-sm text-outflow">
            Failed to load balance breakdown:{' '}
            {balanceQuery.error instanceof Error
              ? balanceQuery.error.message
              : 'Unexpected error'}
          </p>
        ) : balance ? (
          <dl className="space-y-2.5 text-sm">
            <div className="flex items-center justify-between gap-4 border-b border-border-subtle pb-2.5">
              <dt className="font-medium text-text-primary">
                Estimated Current Balance
              </dt>
              <dd
                className={`text-base font-semibold tabular-nums ${
                  balance.estimatedCurrentBalance < 0
                    ? 'text-outflow'
                    : 'text-accent-cyan'
                }`}
              >
                {formatCurrency(balance.estimatedCurrentBalance)}
              </dd>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-text-secondary">Latest Snapshot</dt>
              <dd className="flex flex-wrap items-center gap-2 text-right tabular-nums text-text-primary">
                {latestSnapshot ? (
                  <>
                    <span
                      className={`rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${
                        latestSnapshot.source === 'STATEMENT'
                          ? 'border-refund/40 bg-refund/10 text-refund'
                          : 'border-accent-cyan/40 bg-accent-cyan/10 text-accent-cyan'
                      }`}
                    >
                      {latestSnapshot.source === 'STATEMENT'
                        ? 'Statement'
                        : 'Manual'}
                    </span>
                    <span className="text-xs text-text-muted">
                      {formatDate(latestSnapshot.asOfDate)}
                    </span>
                    <span>{formatCurrency(latestSnapshot.balance)}</span>
                  </>
                ) : (
                  <span className="text-text-muted">None recorded</span>
                )}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-4">
              <dt className="text-text-secondary">
                Tracked Transactions up to Snapshot
              </dt>
              <dd className="tabular-nums text-text-primary">
                {balance.trackedTotalUpToSnapshot !== null
                  ? formatCurrency(balance.trackedTotalUpToSnapshot)
                  : '—'}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-4">
              <dt className="text-text-secondary">
                Opening / Untracked Difference
              </dt>
              <dd className="tabular-nums text-text-primary">
                {balance.untrackedDifference !== null
                  ? formatCurrency(balance.untrackedDifference)
                  : '—'}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-4">
              <dt className="text-text-secondary">Delta Since Snapshot</dt>
              <dd className="tabular-nums text-text-primary">
                {balance.trackedDeltaAfterSnapshot !== null
                  ? `${balance.trackedDeltaAfterSnapshot > 0 ? '+' : ''}${formatCurrency(
                      balance.trackedDeltaAfterSnapshot,
                    )}`
                  : '—'}
              </dd>
            </div>
          </dl>
        ) : null}
      </section>

      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-xl border border-border-subtle bg-surface-elevated/60 p-4"
        noValidate
      >
        <p className="text-xs font-medium uppercase tracking-wide text-text-secondary">
          Record Manual Balance
        </p>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="snapshot-balance"
              className="block text-sm font-medium text-text-primary"
            >
              Balance
            </label>
            <input
              id="snapshot-balance"
              type="text"
              inputMode="decimal"
              value={balanceInput}
              onChange={(event) => setBalanceInput(event.target.value)}
              placeholder="e.g., 2500,00 or -480,00"
              disabled={isSubmitting}
              className="mt-1.5 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm tabular-nums text-text-primary placeholder:text-text-muted focus:border-accent-cyan focus:outline-none disabled:opacity-60"
            />
            {fieldErrors.balance && (
              <p className="mt-1 text-xs text-outflow">{fieldErrors.balance}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="snapshot-date"
              className="block text-sm font-medium text-text-primary"
            >
              As of Date
            </label>
            <input
              id="snapshot-date"
              type="date"
              value={asOfDate}
              onChange={(event) => setAsOfDate(event.target.value)}
              disabled={isSubmitting}
              className="mt-1.5 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm text-text-primary focus:border-accent-cyan focus:outline-none disabled:opacity-60"
            />
            {fieldErrors.asOfDate && (
              <p className="mt-1 text-xs text-outflow">
                {fieldErrors.asOfDate}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-text-muted">
            Saving a manual snapshot for an existing date updates it.
          </p>
          <button
            type="submit"
            disabled={isSubmitting}
            className="shrink-0 rounded-xl border border-accent-cyan/50 bg-accent-cyan/20 px-4 py-2 text-sm font-semibold text-accent-cyan transition-colors hover:bg-accent-cyan/30 disabled:opacity-50"
          >
            {isSubmitting ? 'Saving...' : 'Save Snapshot'}
          </button>
        </div>
      </form>

      <div className="space-y-3">
        <h3 className="text-xs font-medium uppercase tracking-wide text-text-secondary">
          Recorded Snapshots
        </h3>

        {snapshotsQuery.isPending ? (
          <div
            aria-label="Loading snapshots"
            className="h-20 animate-pulse rounded-xl bg-surface-elevated"
          />
        ) : snapshotsQuery.isError ? (
          <p role="alert" className="text-sm text-outflow">
            Failed to load snapshots:{' '}
            {snapshotsQuery.error instanceof Error
              ? snapshotsQuery.error.message
              : 'Unexpected error'}
          </p>
        ) : snapshots.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border-subtle px-4 py-6 text-center text-sm text-text-muted">
            No balance snapshots recorded yet.
          </p>
        ) : (
          <ul className="max-h-64 space-y-2 overflow-y-auto pr-1">
            {snapshots.map((snapshot) => {
              const isConfirming = confirmDeleteId === snapshot.id;
              const isDeletingThis = deletingId === snapshot.id;

              return (
                <li
                  key={snapshot.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-subtle bg-surface-elevated/50 px-4 py-3"
                >
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-sm font-medium text-text-primary tabular-nums">
                      {formatDate(snapshot.asOfDate)}
                    </span>
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                        snapshot.source === 'STATEMENT'
                          ? 'border-refund/40 bg-refund/10 text-refund'
                          : 'border-accent-cyan/40 bg-accent-cyan/10 text-accent-cyan'
                      }`}
                    >
                      {snapshot.source === 'STATEMENT' ? 'Statement' : 'Manual'}
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    <span
                      className={`text-sm font-semibold tabular-nums ${
                        snapshot.balance < 0
                          ? 'text-outflow'
                          : 'text-text-primary'
                      }`}
                    >
                      {formatCurrency(snapshot.balance)}
                    </span>

                    {!isConfirming ? (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(snapshot.id)}
                        disabled={deletingId !== null}
                        aria-label={`Delete snapshot on ${formatDate(snapshot.asOfDate)}`}
                        className="rounded-lg border border-transparent p-1.5 text-text-muted transition-colors hover:border-outflow/40 hover:bg-outflow/10 hover:text-outflow disabled:opacity-50"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDeleteSnapshot(snapshot.id)}
                          disabled={isDeletingThis}
                          className="rounded-lg border border-outflow/60 bg-outflow/20 px-2.5 py-1 text-xs font-semibold text-outflow transition-colors hover:bg-outflow/30 disabled:opacity-50"
                        >
                          {isDeletingThis ? 'Deleting...' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          disabled={isDeletingThis}
                          className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1 text-xs font-medium text-text-secondary transition-colors hover:text-text-primary disabled:opacity-50"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
