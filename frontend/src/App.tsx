import { useQuery } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { useState } from 'react';
import { listAccounts } from './api/accounts';
import type { AccountResponse, AccountType } from './api/types';
import { AccountModal } from './components/accounts/AccountModal';
import {
  groupAccountsByName,
  normalizeAccountGroupKey,
  type AccountGroup,
  type AccountSelection,
  type AccountSnapshotWarning,
} from './components/accounts/accountMeta';
import { AccountTabs } from './components/accounts/AccountTabs';
import { BalanceHeader } from './components/accounts/BalanceHeader';
import { BalanceSnapshotModal } from './components/accounts/BalanceSnapshotModal';
import { OnboardingEmptyState } from './components/layout/OnboardingEmptyState';
import { WorkspaceHeader } from './components/layout/WorkspaceHeader';
import { queryKeys } from './lib/queryKeys';

interface AccountModalState {
  open: boolean;
  account: AccountResponse | null;
  initialConfirmDelete: boolean;
  isFirstAccount: boolean;
  prefilledGroupName: string | null;
  existingGroupTypes: AccountType[];
}

const CLOSED_ACCOUNT_MODAL: AccountModalState = {
  open: false,
  account: null,
  initialConfirmDelete: false,
  isFirstAccount: false,
  prefilledGroupName: null,
  existingGroupTypes: [],
};

export function App() {
  const accountsQuery = useQuery({
    queryKey: queryKeys.accounts.list(),
    queryFn: () => listAccounts(),
  });

  const [selection, setSelection] = useState<AccountSelection>({ mode: 'all' });
  const [accountModalState, setAccountModalState] =
    useState<AccountModalState>(CLOSED_ACCOUNT_MODAL);
  const [snapshotModalAccountId, setSnapshotModalAccountId] = useState<
    number | null
  >(null);
  const [snapshotWarnings, setSnapshotWarnings] = useState<
    AccountSnapshotWarning[]
  >([]);

  const accounts = accountsQuery.data ?? [];
  const accountGroups = groupAccountsByName(accounts);

  let effectiveSelection: AccountSelection = { mode: 'all' };
  let activeGroup: AccountGroup | null = null;
  let selectedAccount: AccountResponse | null = null;

  if (selection.mode === 'account') {
    const matchedAccount =
      accounts.find((account) => account.id === selection.accountId) ?? null;
    if (matchedAccount) {
      effectiveSelection = selection;
      selectedAccount = matchedAccount;
      activeGroup =
        accountGroups.find((group) =>
          group.accounts.some((item) => item.id === matchedAccount.id),
        ) ?? null;
    }
  } else if (selection.mode === 'group') {
    const matchedGroup =
      accountGroups.find((group) => group.key === selection.groupKey) ?? null;
    if (matchedGroup) {
      if (matchedGroup.accounts.length === 1) {
        effectiveSelection = {
          mode: 'account',
          accountId: matchedGroup.accounts[0].id,
        };
        selectedAccount = matchedGroup.accounts[0];
        activeGroup = matchedGroup;
      } else {
        effectiveSelection = selection;
        activeGroup = matchedGroup;
      }
    }
  }

  const summaryAccounts =
    effectiveSelection.mode === 'group' && activeGroup
      ? activeGroup.accounts
      : accounts;
  const summaryLabel =
    effectiveSelection.mode === 'group' && activeGroup
      ? `${activeGroup.displayName} balance summary`
      : 'All accounts balance summary';

  const snapshotModalAccount =
    snapshotModalAccountId !== null
      ? (accounts.find((account) => account.id === snapshotModalAccountId) ??
        null)
      : null;

  function openCreateAccountModal(isFirstAccount: boolean) {
    setAccountModalState({
      open: true,
      account: null,
      initialConfirmDelete: false,
      isFirstAccount,
      prefilledGroupName: null,
      existingGroupTypes: [],
    });
  }

  function openAddTypeModal(group: AccountGroup) {
    setAccountModalState({
      open: true,
      account: null,
      initialConfirmDelete: false,
      isFirstAccount: false,
      prefilledGroupName: group.displayName,
      existingGroupTypes: group.accounts.map((account) => account.type),
    });
  }

  function openEditAccountModal(
    account: AccountResponse,
    initialConfirmDelete = false,
  ) {
    setAccountModalState({
      open: true,
      account,
      initialConfirmDelete,
      isFirstAccount: false,
      prefilledGroupName: null,
      existingGroupTypes: [],
    });
  }

  function handleAccountsCreated(
    createdAccounts: AccountResponse[],
    warnings: AccountSnapshotWarning[],
  ) {
    if (createdAccounts.length === 1) {
      setSelection({ mode: 'account', accountId: createdAccounts[0].id });
    } else if (createdAccounts.length >= 2) {
      setSelection({
        mode: 'group',
        groupKey: normalizeAccountGroupKey(createdAccounts[0].name),
      });
    }

    if (warnings.length > 0) {
      setSnapshotWarnings((prev) => {
        const incomingIds = new Set(warnings.map((item) => item.accountId));
        return [
          ...prev.filter((item) => !incomingIds.has(item.accountId)),
          ...warnings,
        ];
      });
    }
  }

  function handleAccountDeleted(accountId: number) {
    setSelection((prev) =>
      prev.mode === 'account' && prev.accountId === accountId
        ? { mode: 'all' }
        : prev,
    );
    if (snapshotModalAccountId === accountId) {
      setSnapshotModalAccountId(null);
    }
    setSnapshotWarnings((prev) =>
      prev.filter((warning) => warning.accountId !== accountId),
    );
  }

  function dismissSnapshotWarning(accountId: number) {
    setSnapshotWarnings((prev) =>
      prev.filter((warning) => warning.accountId !== accountId),
    );
  }

  return (
    <div className="min-h-screen bg-canvas text-text-primary">
      <WorkspaceHeader />

      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
        {accountsQuery.isPending ? (
          <div aria-label="Loading accounts" className="space-y-4">
            <div className="h-11 w-full animate-pulse rounded-xl bg-surface" />
            <div className="grid gap-4 md:grid-cols-3">
              <div className="h-28 animate-pulse rounded-2xl bg-surface" />
              <div className="h-28 animate-pulse rounded-2xl bg-surface" />
              <div className="h-28 animate-pulse rounded-2xl bg-surface" />
            </div>
          </div>
        ) : accountsQuery.isError ? (
          <div
            role="alert"
            className="mx-auto mt-10 max-w-xl rounded-2xl border border-outflow/40 bg-outflow/10 p-6 text-center"
          >
            <AlertTriangle
              className="mx-auto h-6 w-6 text-outflow"
              aria-hidden="true"
            />
            <h2 className="mt-3 text-lg font-semibold text-text-primary">
              Unable to load accounts
            </h2>
            <p className="mt-1 text-sm text-text-secondary">
              {accountsQuery.error instanceof Error
                ? accountsQuery.error.message
                : 'Check that the backend API is running and try again.'}
            </p>
            <button
              type="button"
              onClick={() => void accountsQuery.refetch()}
              className="mt-4 rounded-lg border border-outflow/50 bg-canvas/40 px-4 py-2 text-sm font-medium text-text-primary transition-colors hover:bg-canvas/70"
            >
              Retry
            </button>
          </div>
        ) : accounts.length === 0 ? (
          <OnboardingEmptyState
            onCreateFirstAccount={() => openCreateAccountModal(true)}
          />
        ) : (
          <>
            <AccountTabs
              accounts={accounts}
              groups={accountGroups}
              selection={effectiveSelection}
              onSelectAll={() => setSelection({ mode: 'all' })}
              onSelectGroup={(groupKey) =>
                setSelection({ mode: 'group', groupKey })
              }
              onSelectAccount={(accountId) =>
                setSelection({ mode: 'account', accountId })
              }
              onAddAccount={() => openCreateAccountModal(false)}
              onAddType={openAddTypeModal}
            />

            <BalanceHeader
              accounts={summaryAccounts}
              selectedAccount={selectedAccount}
              summaryLabel={summaryLabel}
              onOpenSnapshots={(account) =>
                setSnapshotModalAccountId(account.id)
              }
              onEditAccount={(account) => openEditAccountModal(account, false)}
              onDeleteAccount={(account) => openEditAccountModal(account, true)}
              snapshotWarnings={snapshotWarnings}
              onDismissSnapshotWarning={dismissSnapshotWarning}
            />

            <section
              aria-label="Transactions workspace"
              className="rounded-2xl border border-dashed border-border-subtle bg-surface/50 px-6 py-10 text-center"
            >
              <h2 className="text-sm font-medium text-text-secondary">
                Transactions
              </h2>
              <p className="mt-1 text-xs text-text-muted">
                Month carousel, filters, summary bar, and transactions table
                will appear here in the next step.
              </p>
            </section>
          </>
        )}
      </main>

      <AccountModal
        open={accountModalState.open}
        account={accountModalState.account}
        initialConfirmDelete={accountModalState.initialConfirmDelete}
        isFirstAccount={accountModalState.isFirstAccount}
        prefilledGroupName={accountModalState.prefilledGroupName}
        existingGroupTypes={accountModalState.existingGroupTypes}
        onClose={() => setAccountModalState(CLOSED_ACCOUNT_MODAL)}
        onAccountsCreated={handleAccountsCreated}
        onAccountUpdated={() => undefined}
        onAccountDeleted={handleAccountDeleted}
      />

      <BalanceSnapshotModal
        open={snapshotModalAccount !== null}
        account={snapshotModalAccount}
        onClose={() => setSnapshotModalAccountId(null)}
        onSnapshotSaved={dismissSnapshotWarning}
      />
    </div>
  );
}
