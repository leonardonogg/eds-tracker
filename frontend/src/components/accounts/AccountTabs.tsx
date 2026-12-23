import { Layers } from 'lucide-react';
import type { AccountResponse } from '../../api/types';
import { ACCOUNT_TYPE_LABELS } from './accountMeta';

export interface AccountTabsProps {
  accounts: AccountResponse[];
  selectedAccountId: number | null;
  onSelectAccount: (accountId: number | null) => void;
}

export function AccountTabs({
  accounts,
  selectedAccountId,
  onSelectAccount,
}: AccountTabsProps) {
  const isAllSelected = selectedAccountId === null;

  return (
    <div
      role="tablist"
      aria-label="Accounts"
      className="flex flex-wrap items-center gap-2 border-b border-border-subtle pb-3"
    >
      <button
        type="button"
        role="tab"
        aria-selected={isAllSelected}
        onClick={() => onSelectAccount(null)}
        className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-cyan ${
          isAllSelected
            ? 'border-accent-cyan/60 bg-accent-cyan/15 text-accent-cyan'
            : 'border-border-subtle bg-surface text-text-secondary hover:border-border-subtle hover:bg-surface-elevated hover:text-text-primary'
        }`}
      >
        <Layers className="h-4 w-4" aria-hidden="true" />
        <span>All Accounts</span>
        <span className="rounded-md bg-canvas/60 px-1.5 py-0.5 text-xs tabular-nums text-text-secondary">
          {accounts.length}
        </span>
      </button>

      {accounts.map((account) => {
        const isSelected = selectedAccountId === account.id;
        return (
          <button
            key={account.id}
            type="button"
            role="tab"
            aria-selected={isSelected}
            onClick={() => onSelectAccount(account.id)}
            className={`inline-flex flex-wrap items-center gap-2 rounded-xl border px-3.5 py-2 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-cyan ${
              isSelected
                ? 'border-accent-cyan/60 bg-accent-cyan/15 text-text-primary'
                : 'border-border-subtle bg-surface text-text-secondary hover:bg-surface-elevated hover:text-text-primary'
            }`}
          >
            <span className="font-medium">{account.name}</span>
            <span className="text-xs text-text-muted">
              {account.institution}
            </span>
            <span className="rounded-md border border-border-subtle bg-canvas/60 px-1.5 py-0.5 text-[11px] font-medium text-text-secondary">
              {ACCOUNT_TYPE_LABELS[account.type]}
            </span>
          </button>
        );
      })}
    </div>
  );
}
