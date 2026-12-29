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
import {
  ACCOUNT_TYPE_LABELS,
  sumAmountsInCents,
  type AccountSnapshotWarning,
} from './accountMeta';

export interface BalanceHeaderProps {
  accounts: AccountResponse[];
  selectedAccount: AccountResponse | null;
  summaryLabel: string;
  onOpenSnapshots: (account: AccountResponse) => void;
  onEditAccount: (account: AccountResponse) => void;
  onDeleteAccount: (account: AccountResponse) => void;
  snapshotWarnings: AccountSnapshotWarning[];
  onDismissSnapshotWarning: (accountId: number) => void;
}

export function BalanceHeader({
  accounts,
  selectedAccount,
  summaryLabel,
  onOpenSnapshots,
  onEditAccount,
  onDeleteAccount,
  snapshotWarnings,
  onDismissSnapshotWarning,
}: BalanceHeaderProps) {
  if (selectedAccount === null) {
    return (
      <SummaryBalanceHeader
        accounts={accounts}
        summaryLabel={summaryLabel}
        snapshotWarnings={snapshotWarnings}
        onOpenSnapshots={onOpenSnapshots}
        onDismissSnapshotWarning={onDismissSnapshotWarning}
      />
    );
  }

  const warning =
    snapshotWarnings.find((item) => item.accountId === selectedAccount.id) ??
    null;

  return (
    <SingleAccountBalanceHeader
      account={selectedAccount}
      onOpenSnapshots={onOpenSnapshots}
      onEditAccount={onEditAccount}
      onDeleteAccount={onDeleteAccount}
      snapshotWarning={warning}
      onDismissSnapshotWarning={() =>
        onDismissSnapshotWarning(selectedAccount.id)
      }
    />
  );
}

interface SummaryBalanceHeaderProps {
  accounts: AccountResponse[];
  summaryLabel: string;
  snapshotWarnings: AccountSnapshotWarning[];
  onOpenSnapshots: (account: AccountResponse) => void;
  onDismissSnapshotWarning: (accountId: number) => void;
}

function SummaryBalanceHeader({
  accounts,
  summaryLabel,
  snapshotWarnings,
  onOpenSnapshots,
  onDismissSnapshotWarning,
}: SummaryBalanceHeaderProps) {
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
  // Credit card debt is stored as a negative balance, so adding gives net balance.
  const netTotal = sumAmountsInCents([cashTotal, creditCardTotal]);

  const accountsById = new Map(accounts.map((account) => [account.id, account]));
  const scopedWarnings = snapshotWarnings.filter((warning) =>
    accountsById.has(warning.accountId),
  );

  return (
    <section aria-label={summaryLabel} className="space-y-3">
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
          subtitle="After credit card balance"
          value={netTotal}
          isLoading={isLoading}
          unavailable={allFailed}
          icon={
            <Scale className="h-4 w-4 text-accent-cyan" aria-hidden="true" />
          }
          accentClassName={netTotal < 0 ? 'text-outflow' : 'text-accent-cyan'}
        />
      </div>

      {scopedWarnings.map((warning) => {
        const targetAccount = accountsById.get(warning.accountId);
        if (!targetAccount) {
          return null;
        }
        return (
          <SnapshotWarningBanner
            key={warning.accountId}
            warning={warning}
            showAccountPrefix
            onOpenDetails={() => onOpenSnapshots(targetAccount)}
            onDismiss={() => onDismissSnapshotWarning(warning.accountId)}
          />
        );
      })}
    </section>
  );
}

interface SummaryCardProps {
  label: string;
  subtitle?: string;
  value: number;
  isLoading: boolean;
  unavailable: boolean;
  icon: React.ReactNode;
  accentClassName: string;
}

function SummaryCard({
  label,
  subtitle,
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
        {subtitle && (
          <p className="mt-1 text-xs text-text-muted">{subtitle}</p>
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
  snapshotWarning: AccountSnapshotWarning | null;
  onDismissSnapshotWarning: () => void;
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
  const trackedDeltaAfterSnapshot = balance?.trackedDeltaAfterSnapshot ?? null;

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
            <button
              type="button"
              onClick={() => onOpenSnapshots(account)}
              className={`mt-1 block rounded-lg text-left text-3xl font-semibold tracking-tight tabular-nums transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-cyan ${
                (balance?.estimatedCurrentBalance ?? 0) < 0
                  ? 'text-outflow'
                  : 'text-text-primary'
              }`}
            >
              {formatCurrency(balance?.estimatedCurrentBalance ?? 0)}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenSnapshots(account)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-accent-cyan/40 bg-accent-cyan/15 px-3 py-2 text-sm font-medium text-accent-cyan transition-colors hover:bg-accent-cyan/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-cyan"
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            <span>Balance Details</span>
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
              <button
                type="button"
                onClick={() => onOpenSnapshots(account)}
                className={`inline-flex items-center rounded-md border px-2 py-0.5 font-medium transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-cyan ${
                  latestSnapshot.source === 'STATEMENT'
                    ? 'border-refund/40 bg-refund/10 text-refund'
                    : 'border-accent-cyan/40 bg-accent-cyan/10 text-accent-cyan'
                }`}
              >
                {latestSnapshot.source === 'STATEMENT' ? 'Statement' : 'Manual'}{' '}
                snapshot · {formatDate(latestSnapshot.asOfDate)}
              </button>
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
            <button
              type="button"
              onClick={() => onOpenSnapshots(account)}
              className="text-text-muted transition-colors hover:text-accent-cyan focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-cyan"
            >
              No balance snapshot yet
            </button>
          )}
        </div>
      )}

      {snapshotWarning && (
        <SnapshotWarningBanner
          warning={snapshotWarning}
          showAccountPrefix={false}
          onOpenDetails={() => onOpenSnapshots(account)}
          onDismiss={onDismissSnapshotWarning}
        />
      )}
    </section>
  );
}

interface SnapshotWarningBannerProps {
  warning: AccountSnapshotWarning;
  showAccountPrefix: boolean;
  onOpenDetails: () => void;
  onDismiss: () => void;
}

function SnapshotWarningBanner({
  warning,
  showAccountPrefix,
  onOpenDetails,
  onDismiss,
}: SnapshotWarningBannerProps) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-outflow/40 bg-outflow/10 px-4 py-3 text-sm text-outflow"
    >
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          {showAccountPrefix && (
            <span className="font-semibold">
              {warning.accountName} ({ACCOUNT_TYPE_LABELS[warning.accountType]}
              ):{' '}
            </span>
          )}
          {warning.message}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onOpenDetails}
          className="rounded-lg border border-outflow/50 bg-canvas/40 px-2.5 py-1 text-xs font-medium text-text-primary transition-colors hover:bg-canvas/70"
        >
          Balance Details
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss balance warning"
          className="rounded-lg p-1 text-outflow/80 transition-colors hover:bg-canvas/40 hover:text-outflow"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
