import { useQuery } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { useState } from 'react';
import { listAccounts } from './api/accounts';
import type { AccountResponse } from './api/types';
import { AccountModal } from './components/accounts/AccountModal';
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
}

const CLOSED_ACCOUNT_MODAL: AccountModalState = {
  open: false,
  account: null,
  initialConfirmDelete: false,
  isFirstAccount: false,
};

export function App() {
  const accountsQuery = useQuery({
    queryKey: queryKeys.accounts.list(),
    queryFn: () => listAccounts(),
  });

  const [selectedAccountId, setSelectedAccountId] = useState<number | null>(
    null,
  );
  const [accountModalState, setAccountModalState] =
    useState<AccountModalState>(CLOSED_ACCOUNT_MODAL);
  const [snapshotModalAccountId, setSnapshotModalAccountId] = useState<
    number | null
  >(null);
  const [snapshotWarning, setSnapshotWarning] = useState<{
    accountId: number;
    message: string;
  } | null>(null);

  const accounts = accountsQuery.data ?? [];
  const selectedAccount =
    selectedAccountId !== null
      ? (accounts.find((account) => account.id === selectedAccountId) ?? null)
      : null;
  const effectiveSelectedAccountId = selectedAccount?.id ?? null;
  const snapshotModalAccount =
    snapshotModalAccountId !== null
      ? (accounts.find((account) => account.id === snapshotModalAccountId) ??
        null)
      : null;
  const activeSnapshotWarning =
    snapshotWarning &&
    selectedAccount &&
    snapshotWarning.accountId === selectedAccount.id
      ? snapshotWarning.message
      : null;

  function openCreateAccountModal(isFirstAccount: boolean) {
    setAccountModalState({
      open: true,
      account: null,
      initialConfirmDelete: false,
      isFirstAccount,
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
    });
  }

  function handleAccountCreated(
    created: AccountResponse,
    warningMessage?: string,
  ) {
    setSelectedAccountId(created.id);
    if (warningMessage) {
      setSnapshotWarning({ accountId: created.id, message: warningMessage });
    } else {
      setSnapshotWarning(null);
    }
  }

  function handleAccountDeleted(accountId: number) {
    if (selectedAccountId === accountId) {
      setSelectedAccountId(null);
    }
    if (snapshotModalAccountId === accountId) {
      setSnapshotModalAccountId(null);
    }
    if (snapshotWarning?.accountId === accountId) {
      setSnapshotWarning(null);
    }
  }

  return (
    <div className="min-h-screen bg-canvas text-text-primary">
      <WorkspaceHeader
        hasAccounts={accounts.length > 0}
        onAddAccount={() => openCreateAccountModal(accounts.length === 0)}
      />

      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
        {accountsQuery.isPending ? (
          <div
            aria-label="Loading accounts"
            className="space-y-4"
          >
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
              selectedAccountId={effectiveSelectedAccountId}
              onSelectAccount={setSelectedAccountId}
            />

            <BalanceHeader
              accounts={accounts}
              selectedAccount={selectedAccount}
              onOpenSnapshots={(account) =>
                setSnapshotModalAccountId(account.id)
              }
              onEditAccount={(account) => openEditAccountModal(account, false)}
              onDeleteAccount={(account) => openEditAccountModal(account, true)}
              snapshotWarning={activeSnapshotWarning}
              onDismissSnapshotWarning={() => setSnapshotWarning(null)}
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
        onClose={() => setAccountModalState(CLOSED_ACCOUNT_MODAL)}
        onAccountCreated={handleAccountCreated}
        onAccountUpdated={() => undefined}
        onAccountDeleted={handleAccountDeleted}
      />

      <BalanceSnapshotModal
        open={snapshotModalAccount !== null}
        account={snapshotModalAccount}
        onClose={() => setSnapshotModalAccountId(null)}
        onSnapshotSaved={(accountId) => {
          if (snapshotWarning?.accountId === accountId) {
            setSnapshotWarning(null);
          }
        }}
      />
    </div>
  );
}
