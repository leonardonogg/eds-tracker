import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Info } from 'lucide-react';
import { getTransactionSummary } from '../../api/transactions';
import type { TransactionSummaryParams } from '../../api/types';
import { formatCurrency } from '../../lib/format';
import { queryKeys } from '../../lib/queryKeys';

export interface TransactionSummaryBarProps {
  summaryParams: TransactionSummaryParams;
  periodLabel: string;
  isFiltered: boolean;
}

export function TransactionSummaryBar({
  summaryParams,
  periodLabel,
  isFiltered,
}: TransactionSummaryBarProps) {
  const summaryQuery = useQuery({
    queryKey: queryKeys.transactions.summary(summaryParams),
    queryFn: () => getTransactionSummary(summaryParams),
  });

  const summary = summaryQuery.data;

  const spentClassName =
    summary === undefined
      ? 'text-text-primary'
      : summary.netSpending > 0
        ? 'text-outflow'
        : summary.netSpending < 0
          ? 'text-inflow'
          : 'text-text-primary';

  const incomeClassName =
    summary !== undefined && summary.totalIncome > 0
      ? 'text-inflow'
      : 'text-text-primary';

  const netClassName =
    summary === undefined
      ? 'text-text-primary'
      : summary.netCashFlow > 0
        ? 'text-inflow'
        : summary.netCashFlow < 0
          ? 'text-outflow'
          : 'text-text-primary';

  return (
    <section
      aria-label="Transaction summary"
      className="rounded-2xl border border-border-subtle bg-surface px-5 py-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-text-secondary">
            {periodLabel}
          </span>
          {isFiltered && (
            <span className="rounded-md border border-accent-cyan/40 bg-accent-cyan/10 px-2 py-0.5 text-[11px] font-medium text-accent-cyan">
              Filtered
            </span>
          )}
        </div>

        <span
          title="Spent = Expenses − Refunds; Net = Income − Spent. Transfers and savings are excluded."
          className="inline-flex items-center gap-1 text-xs text-text-muted"
        >
          <Info className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Excludes transfers &amp; savings</span>
        </span>
      </div>

      {summaryQuery.isError ? (
        <div
          role="alert"
          className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-outflow/40 bg-outflow/10 px-3 py-2 text-xs text-outflow"
        >
          <span className="inline-flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              Unable to load summary:{' '}
              {summaryQuery.error instanceof Error
                ? summaryQuery.error.message
                : 'Unexpected error'}
            </span>
          </span>
          <button
            type="button"
            onClick={() => void summaryQuery.refetch()}
            className="rounded-lg border border-outflow/50 bg-canvas/40 px-2.5 py-1 text-xs font-medium text-text-primary transition-colors hover:bg-canvas/70"
          >
            Retry
          </button>
        </div>
      ) : summaryQuery.isPending || !summary ? (
        <div
          aria-label="Loading transaction summary"
          className="mt-3 grid gap-4 sm:grid-cols-3"
        >
          <div className="h-12 animate-pulse rounded-lg bg-surface-elevated" />
          <div className="h-12 animate-pulse rounded-lg bg-surface-elevated" />
          <div className="h-12 animate-pulse rounded-lg bg-surface-elevated" />
        </div>
      ) : (
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          <SummaryMetric
            label="Spent"
            value={summary.netSpending}
            accentClassName={spentClassName}
          />
          <SummaryMetric
            label="Income"
            value={summary.totalIncome}
            accentClassName={incomeClassName}
          />
          <SummaryMetric
            label="Net"
            value={summary.netCashFlow}
            accentClassName={netClassName}
          />
        </div>
      )}
    </section>
  );
}

interface SummaryMetricProps {
  label: string;
  value: number;
  accentClassName: string;
}

function SummaryMetric({ label, value, accentClassName }: SummaryMetricProps) {
  return (
    <div>
      <p className="text-xs font-medium text-text-secondary">{label}</p>
      <p
        className={`mt-0.5 text-lg font-semibold tracking-tight tabular-nums ${accentClassName}`}
      >
        {formatCurrency(value)}
      </p>
    </div>
  );
}
