import { Layers, Plus } from 'lucide-react';
import type { AccountResponse } from '../../api/types';
import {
  ACCOUNT_TYPE_LABELS,
  getRemainingAccountTypes,
  groupAccountsByName,
  type AccountGroup,
  type AccountSelection,
} from './accountMeta';

export interface AccountTabsProps {
  accounts: AccountResponse[];
  groups?: AccountGroup[];
  selection: AccountSelection;
  onSelectAll: () => void;
  onSelectGroup: (groupKey: string) => void;
  onSelectAccount: (accountId: number) => void;
  onAddAccount: () => void;
  onAddType: (group: AccountGroup) => void;
}

export function AccountTabs({
  accounts,
  groups,
  selection,
  onSelectAll,
  onSelectGroup,
  onSelectAccount,
  onAddAccount,
  onAddType,
}: AccountTabsProps) {
  const resolvedGroups = groups ?? groupAccountsByName(accounts);
  const isAllSelected = selection.mode === 'all';

  const activeGroup =
    selection.mode === 'group'
      ? (resolvedGroups.find((group) => group.key === selection.groupKey) ??
        null)
      : selection.mode === 'account'
        ? (resolvedGroups.find((group) =>
            group.accounts.some(
              (account) => account.id === selection.accountId,
            ),
          ) ?? null)
        : null;

  const remainingTypes = activeGroup
    ? getRemainingAccountTypes(activeGroup.accounts)
    : [];

  const duplicateTypesInGroup = new Set<string>();
  if (activeGroup) {
    const seen = new Set<string>();
    for (const account of activeGroup.accounts) {
      if (seen.has(account.type)) {
        duplicateTypesInGroup.add(account.type);
      } else {
        seen.add(account.type);
      }
    }
  }

  return (
    <div className="space-y-2.5 border-b border-border-subtle pb-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Accounts"
          className="flex flex-wrap items-center gap-2"
        >
          <button
            type="button"
            role="tab"
            aria-selected={isAllSelected}
            onClick={onSelectAll}
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-cyan ${
              isAllSelected
                ? 'border-accent-cyan/60 bg-accent-cyan/15 text-accent-cyan'
                : 'border-border-subtle bg-surface text-text-secondary hover:bg-surface-elevated hover:text-text-primary'
            }`}
          >
            <Layers className="h-4 w-4" aria-hidden="true" />
            <span>All Accounts</span>
            <span className="rounded-md bg-canvas/60 px-1.5 py-0.5 text-xs tabular-nums text-text-secondary">
              {accounts.length}
            </span>
          </button>

          {resolvedGroups.map((group) => {
            const isSelected = activeGroup?.key === group.key;
            return (
              <button
                key={group.key}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => {
                  if (group.accounts.length === 1) {
                    onSelectAccount(group.accounts[0].id);
                  } else {
                    onSelectGroup(group.key);
                  }
                }}
                className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-left text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-cyan ${
                  isSelected
                    ? 'border-accent-cyan/60 bg-accent-cyan/15 text-text-primary'
                    : 'border-border-subtle bg-surface text-text-secondary hover:bg-surface-elevated hover:text-text-primary'
                }`}
              >
                <span>{group.displayName}</span>
                {group.accounts.length > 1 && (
                  <span className="rounded-md bg-canvas/60 px-1.5 py-0.5 text-xs tabular-nums text-text-secondary">
                    {group.accounts.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onAddAccount}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-accent-cyan/40 bg-accent-cyan/15 px-3 py-2 text-sm font-medium text-accent-cyan transition-colors hover:bg-accent-cyan/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-cyan"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Account</span>
        </button>
      </div>

      {activeGroup && (
        <div className="flex flex-wrap items-center gap-2 pl-1">
          <div
            role="tablist"
            aria-label={`${activeGroup.displayName} account types`}
            className="flex flex-wrap items-center gap-1.5"
          >
            {activeGroup.accounts.length >= 2 && (
              <button
                type="button"
                role="tab"
                aria-selected={selection.mode === 'group'}
                onClick={() => onSelectGroup(activeGroup.key)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-cyan ${
                  selection.mode === 'group'
                    ? 'border-accent-cyan/50 bg-accent-cyan/15 text-accent-cyan'
                    : 'border-border-subtle bg-surface-elevated/60 text-text-secondary hover:text-text-primary'
                }`}
              >
                <span>All</span>
              </button>
            )}

            {activeGroup.accounts.map((account) => {
              const isSelected =
                selection.mode === 'account' &&
                selection.accountId === account.id;
              const showInstitutionDisambiguator =
                duplicateTypesInGroup.has(account.type) &&
                Boolean(account.institution);

              return (
                <button
                  key={account.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => onSelectAccount(account.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-cyan ${
                    isSelected
                      ? 'border-accent-cyan/50 bg-accent-cyan/15 text-text-primary'
                      : 'border-border-subtle bg-surface-elevated/60 text-text-secondary hover:text-text-primary'
                  }`}
                >
                  <span>{ACCOUNT_TYPE_LABELS[account.type]}</span>
                  {showInstitutionDisambiguator && (
                    <span className="text-[11px] font-normal text-text-muted">
                      {account.institution}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {remainingTypes.length > 0 && (
            <button
              type="button"
              onClick={() => onAddType(activeGroup)}
              title={`Add another account type to ${activeGroup.displayName}`}
              className="inline-flex items-center gap-1 rounded-lg border border-dashed border-border-subtle px-2.5 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:border-accent-cyan/50 hover:text-accent-cyan focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-cyan"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Type</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
