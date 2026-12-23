import { useQueries, useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  CreditCard,
  Landmark,
  Pencil,
  Scale,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { getAccountBalance } from '../../api/accounts';
import type { AccountResponse } from '../../api/types';
import { formatCurrency, formatDate } from '../../lib/format';
import { queryKeys } from '../../lib/queryKeys';
import { ACCOUNT_TYPE_LABELS, sumAmountsInCents } from './accountMeta';

export interface BalanceHeaderProps {
  accounts: AccountResponse[];
  selectedAccount: AccountResponse | null;
  onOpenSnapshots: (account: AccountResponse) => void;
  onEditAccount: (account: AccountResponse) => void;
  onDeleteAccount: (account: AccountResponse) => void;
  snapshotWarning?: string | null;
  onDismissSnapshotWarning?: () => void;
}

export function BalanceHeader({
  accounts,
  selectedAccount,
  onOpenSnapshots,
  onEditAccount,
  onDeleteAccount,
  snapshotWarning,
  onDismissSnapshotWarning,
}: BalanceHeaderProps) {
  if (selectedAccount === null) {
    return <AllAccountsBalanceHeader accounts={accounts} />;
  }

  return (
    <SingleAccountBalanceHeader
      account={selectedAccount}
      onOpenSnapshots={onOpenSnapshots}
      onEditAccount={onEditAccount}
      onDeleteAccount={onDeleteAccount}
      snapshotWarning={snapshotWarning}
      onDismissSnapshotWarning={onDismissSnapshotWarning}
    />
  );
}

interface AllAccountsBalanceHeaderProps {
  accounts: AccountResponse[];
}

function AllAccountsBalanceHeader({ accounts }: AllAccountsBalanceHeaderProps) {
  const balanceQueries = useQueries({
    queries: accounts.map((account) => ({
      queryKey: queryKeys.balances.byAccount(account.id),
      queryFn: () => getAccountBalance(account.id),
    })),
  });

  const isLoading = balanceQueries.some((query) => query.isPending);
  const failedCount = balanceQueries.filter((query) => query.isError).length;
  const allFailed = accounts.length > 0 && failedCount === accounts.length;

  const cashValues: number[] = [];
  const creditCardValues: number[] = [];

  balanceQueries.forEach((query, index) => {
    const account = accounts[index];
    const estimated = query.data?.estimatedCurrentBalance;
    if (!account || estimated === undefined) {
      return;
    }

    if (account.type === 'CREDIT_CARD') {
      creditCardValues.push(estimated);
    } else {
      cashValues.push(estimated);
    }
  });

  const cashTotal = sumAmountsInCents(cashValues);
  const creditCardTotal = sumAmountsInCents(creditCardValues);
  const netTotal = sumAmountsInCents([cashTotal, creditCardTotal]);

  return (
    <section aria-label="All accounts balance summary" className="space-y-3">
      {failedCount > 0 && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-outflow/40 bg-outflow/10 px-4 py-2.5 text-sm text-outflow"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            {allFailed
              ? 'Unable to load account balances. Please try again.'
              : `Unable to load balances for ${failedCount} ${
                  failedCount === 1 ? 'account' : 'accounts'
                }. Showing available totals.`}
          </span>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <SummaryCard
          label="Cash (Checking & Savings)"
          value={cashTotal}
          isLoading={isLoading}
          unavailable={allFailed}
          icon={<Landmark className="h-4 w-4 text-inflow" aria-hidden="true" />}
          accentClassName="text-text-primary"
        />
        <SummaryCard
          label="Credit Cards"
          value={creditCardTotal}
          isLoading={isLoading}
          unavailable={allFailed}
          icon={
            <CreditCard className="h-4 w-4 text-outflow" aria-hidden="true" />
          }
          accentClassName={
            creditCardTotal < 0 ? 'text-outflow' : 'text-text-primary'
          }
        />
        <SummaryCard
          label="Net"
          value={netTotal}
          isLoading={isLoading}
          unavailable={allFailed}
          icon={
            <Scale className="h-4 w-4 text-accent-cyan" aria-hidden="true" />
          }
          accentClassName={
            netTotal < 0 ? 'text-outflow' : 'text-accent-cyan'
          }
        />
      </div>
    </section>
  );
}

interface SummaryCardProps {
  label: string;
  value: number;
  isLoading: boolean;
  unavailable: boolean;
  icon: React.ReactNode;
  accentClassName: string;
}

function SummaryCard({
  label,
  value,
  isLoading,
  unavailable,
  icon,
  accentClassName,
}: SummaryCardProps) {
  return (
    <article className="rounded-2xl border border-border-subtle bg-surface p-5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium uppercase tracking-wide text-text-secondary">
          {label}
        </span>
        <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-border-subtle bg-surface-elevated">
          {icon}
        </span>
      </div>
      <div className="mt-3">
        {isLoading ? (
          <div
            aria-label={`Loading ${label}`}
            className="h-8 w-36 animate-pulse rounded-lg bg-surface-elevated"
          />
        ) : unavailable ? (
          <p
            aria-label={`${label} unavailable`}
            className="text-2xl font-semibold tracking-tight text-text-muted"
          >
            —
          </p>
        ) : (
          <p
            className={`text-2xl font-semibold tracking-tight tabular-nums ${accentClassName}`}
          >
            {formatCurrency(value)}
          </p>
        )}
      </div>
    </article>
  );
}

interface SingleAccountBalanceHeaderProps {
  account: AccountResponse;
  onOpenSnapshots: (account: AccountResponse) => void;
  onEditAccount: (account: AccountResponse) => void;
  onDeleteAccount: (account: AccountResponse) => void;
  snapshotWarning?: string | null;
  onDismissSnapshotWarning?: () => void;
}

function SingleAccountBalanceHeader({
  account,
  onOpenSnapshots,
  onEditAccount,
  onDeleteAccount,
  snapshotWarning,
  onDismissSnapshotWarning,
}: SingleAccountBalanceHeaderProps) {
  const balanceQuery = useQuery({
    queryKey: queryKeys.balances.byAccount(account.id),
    queryFn: () => getAccountBalance(account.id),
  });

  const balance = balanceQuery.data;
  const latestSnapshot = balance?.latestSnapshot ?? null;
  const untrackedDifference = balance?.untrackedDifference ?? null;
  const trackedDeltaAfterSnapshot = balance?.trackedDeltaAfterSnapshot ?? null;
  const hasUntrackedDifference =
    untrackedDifference !== null && untrackedDifference !== 0;

  return (
    <section
      aria-label={`${account.name} balance`}
      className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold text-text-primary">
              {account.name}
            </h2>
            <span className="text-sm text-text-muted">
              {account.institution}
            </span>
            <span className="rounded-md border border-border-subtle bg-surface-elevated px-2 py-0.5 text-xs font-medium text-text-secondary">
              {ACCOUNT_TYPE_LABELS[account.type]}
            </span>
          </div>

          <p className="mt-3 text-xs font-medium uppercase tracking-wide text-text-secondary">
            Estimated Current Balance
          </p>

          {balanceQuery.isPending ? (
            <div
              aria-label="Loading account balance"
              className="mt-2 h-9 w-44 animate-pulse rounded-lg bg-surface-elevated"
            />
          ) : balanceQuery.isError ? (
            <p role="alert" className="mt-2 text-sm text-outflow">
              Failed to load balance:{' '}
              {balanceQuery.error instanceof Error
                ? balanceQuery.error.message
                : 'Unexpected error'}
            </p>
          ) : (
            <p
              className={`mt-1 text-3xl font-semibold tracking-tight tabular-nums ${
                (balance?.estimatedCurrentBalance ?? 0) < 0
                  ? 'text-outflow'
                  : 'text-text-primary'
              }`}
            >
              {formatCurrency(balance?.estimatedCurrentBalance ?? 0)}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenSnapshots(account)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-accent-cyan/40 bg-accent-cyan/15 px-3 py-2 text-sm font-medium text-accent-cyan transition-colors hover:bg-accent-cyan/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-cyan"
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            <span>Set Balance</span>
          </button>

          <button
            type="button"
            onClick={() => onEditAccount(account)}
            aria-label={`Edit ${account.name}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-elevated px-3 py-2 text-sm font-medium text-text-secondary transition-colors hover:border-accent-cyan/40 hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-cyan"
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
            <span>Edit</span>
          </button>

          <button
            type="button"
            onClick={() => onDeleteAccount(account)}
            aria-label={`Delete ${account.name}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-elevated px-3 py-2 text-sm font-medium text-text-secondary transition-colors hover:border-outflow/50 hover:text-outflow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-outflow"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>Delete</span>
          </button>
        </div>
      </div>

      {!balanceQuery.isPending && !balanceQuery.isError && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border-subtle pt-4 text-xs text-text-secondary">
          {latestSnapshot ? (
            <>
              <span
                className={`inline-flex items-center rounded-md border px-2 py-0.5 font-medium ${
                  latestSnapshot.source === 'STATEMENT'
                    ? 'border-refund/40 bg-refund/10 text-refund'
                    : 'border-accent-cyan/40 bg-accent-cyan/10 text-accent-cyan'
                }`}
              >
                {latestSnapshot.source === 'STATEMENT' ? 'Statement' : 'Manual'}{' '}
                snapshot · {formatDate(latestSnapshot.asOfDate)}
              </span>
              <span className="tabular-nums text-text-primary">
                {formatCurrency(latestSnapshot.balance)}
              </span>
              {trackedDeltaAfterSnapshot !== null &&
                trackedDeltaAfterSnapshot !== 0 && (
                  <span className="tabular-nums text-text-muted">
                    Delta since snapshot:{' '}
                    {trackedDeltaAfterSnapshot > 0 ? '+' : ''}
                    {formatCurrency(trackedDeltaAfterSnapshot)}
                  </span>
                )}
            </>
          ) : (
            <span className="text-text-muted">No balance snapshot yet</span>
          )}
        </div>
      )}

      {hasUntrackedDifference && (
        <div
          role="status"
          className="flex flex-wrap items-start gap-2.5 rounded-xl border border-saving/40 bg-saving/10 px-4 py-3 text-sm text-saving"
        >
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <p className="leading-relaxed">
            <span className="font-medium">Reconciliation difference: </span>
            <span className="font-semibold tabular-nums">
              {formatCurrency(untrackedDifference)}
            </span>
            <span className="text-text-secondary">
              {' '}
              gap between your recorded snapshot and tracked transactions up to{' '}
              {latestSnapshot ? formatDate(latestSnapshot.asOfDate) : 'snapshot date'}
              {balance?.trackedTotalUpToSnapshot !== null &&
                balance?.trackedTotalUpToSnapshot !== undefined && (
                  <>
                    {' '}
                    (tracked total:{' '}
                    <span className="tabular-nums">
                      {formatCurrency(balance.trackedTotalUpToSnapshot)}
                    </span>
                    )
                  </>
                )}
              .
            </span>
          </p>
        </div>
      )}

      {snapshotWarning && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-outflow/40 bg-outflow/10 px-4 py-3 text-sm text-outflow"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <span>{snapshotWarning}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenSnapshots(account)}
              className="rounded-lg border border-outflow/50 bg-canvas/40 px-2.5 py-1 text-xs font-medium text-text-primary transition-colors hover:bg-canvas/70"
            >
              Set Balance
            </button>
            {onDismissSnapshotWarning && (
              <button
                type="button"
                onClick={onDismissSnapshotWarning}
                aria-label="Dismiss balance warning"
                className="rounded-lg p-1 text-outflow/80 transition-colors hover:bg-canvas/40 hover:text-outflow"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
