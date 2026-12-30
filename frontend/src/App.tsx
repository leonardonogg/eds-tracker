import { useQuery } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { listAccounts } from './api/accounts';
import { listCategories } from './api/categories';
import type {
  AccountResponse,
  AccountType,
  TransactionFilterParams,
  TransactionResponse,
  TransactionSummaryParams,
  TransactionType,
} from './api/types';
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
import { CategoriesModal } from './components/categories/CategoriesModal';
import { ImportModal } from './components/imports/ImportModal';
import { OnboardingEmptyState } from './components/layout/OnboardingEmptyState';
import { WorkspaceHeader } from './components/layout/WorkspaceHeader';
import { MonthCarousel } from './components/transactions/MonthCarousel';
import { TransactionFilters } from './components/transactions/TransactionFilters';
import type { CategoryFilterValue } from './components/transactions/transactionMeta';
import { TransactionModal } from './components/transactions/TransactionModal';
import { TransactionSummaryBar } from './components/transactions/TransactionSummaryBar';
import {
  TransactionsTable,
  type TransactionSortField,
  type TransactionSortState,
} from './components/transactions/TransactionsTable';
import { formatMonthLabel, getMonthRange, toYearMonth } from './lib/months';
import { queryKeys } from './lib/queryKeys';

const PAGE_SIZE = 20;
const DEFAULT_SORT: TransactionSortState = {
  field: 'transactionDate',
  direction: 'desc',
};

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

interface TransactionModalState {
  open: boolean;
  transaction: TransactionResponse | null;
  initialConfirmDelete: boolean;
}

const CLOSED_TRANSACTION_MODAL: TransactionModalState = {
  open: false,
  transaction: null,
  initialConfirmDelete: false,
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
  const [transactionModalState, setTransactionModalState] =
    useState<TransactionModalState>(CLOSED_TRANSACTION_MODAL);
  const [categoriesModalOpen, setCategoriesModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [snapshotWarnings, setSnapshotWarnings] = useState<
    AccountSnapshotWarning[]
  >([]);
  const [activeMonth, setActiveMonth] = useState<string>(() => toYearMonth());
  const [isAllTime, setIsAllTime] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'' | TransactionType>('');
  const [categoryFilter, setCategoryFilter] =
    useState<CategoryFilterValue>('');
  const [sort, setSort] = useState<TransactionSortState>(DEFAULT_SORT);
  const [page, setPage] = useState(0);

  const accounts = accountsQuery.data ?? [];
  const categoriesQuery = useQuery({
    queryKey: queryKeys.categories.all,
    queryFn: () => listCategories(),
    enabled: accounts.length > 0 || categoriesModalOpen,
  });
  const categories = categoriesQuery.data ?? [];

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === debouncedSearch) {
      return;
    }

    const timer = window.setTimeout(() => {
      setDebouncedSearch(trimmed);
      setPage(0);
    }, 250);

    return () => window.clearTimeout(timer);
  }, [searchInput, debouncedSearch]);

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

  const summaryParams: TransactionSummaryParams = {};
  if (effectiveSelection.mode === 'account' && selectedAccount) {
    summaryParams.accountId = selectedAccount.id;
  } else if (effectiveSelection.mode === 'group' && activeGroup) {
    summaryParams.accountIds = activeGroup.accounts.map(
      (account) => account.id,
    );
  }
  if (!isAllTime) {
    const { startDate, endDate } = getMonthRange(activeMonth);
    summaryParams.startDate = startDate;
    summaryParams.endDate = endDate;
  }
  if (debouncedSearch !== '') {
    summaryParams.search = debouncedSearch;
  }
  if (typeFilter !== '') {
    summaryParams.type = typeFilter;
  }
  if (categoryFilter === 'uncategorized') {
    summaryParams.uncategorized = true;
  } else if (categoryFilter !== '') {
    const parsedCategoryId = Number(categoryFilter);
    if (Number.isInteger(parsedCategoryId) && parsedCategoryId > 0) {
      summaryParams.categoryId = parsedCategoryId;
    }
  }

  const transactionFilterParams: TransactionFilterParams = {
    ...summaryParams,
    page,
    size: PAGE_SIZE,
    sort: `${sort.field},${sort.direction}`,
  };

  const hasActiveFilters =
    searchInput.trim() !== '' || typeFilter !== '' || categoryFilter !== '';
  const isSummaryFiltered =
    debouncedSearch !== '' || typeFilter !== '' || categoryFilter !== '';
  const showAccountColumn = effectiveSelection.mode !== 'account';
  const periodLabel = isAllTime ? 'All time' : formatMonthLabel(activeMonth);

  function handleSelectAllAccounts() {
    setSelection({ mode: 'all' });
    setPage(0);
  }

  function handleSelectGroup(groupKey: string) {
    setSelection({ mode: 'group', groupKey });
    setPage(0);
  }

  function handleSelectAccount(accountId: number) {
    setSelection({ mode: 'account', accountId });
    setPage(0);
  }

  function handleSelectMonth(yearMonth: string) {
    setActiveMonth(yearMonth);
    setIsAllTime(false);
    setPage(0);
  }

  function handleToggleAllTime() {
    setIsAllTime((prev) => !prev);
    setPage(0);
  }

  function handleTypeFilterChange(value: '' | TransactionType) {
    setTypeFilter(value);
    setPage(0);
  }

  function handleCategoryFilterChange(value: CategoryFilterValue) {
    setCategoryFilter(value);
    setPage(0);
  }

  function handleClearFilters() {
    setSearchInput('');
    setDebouncedSearch('');
    setTypeFilter('');
    setCategoryFilter('');
    setPage(0);
  }

  function handleSortChange(field: TransactionSortField) {
    setSort((prev) => {
      if (prev.field === field) {
        return { field, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
      }
      const defaultDirection =
        field === 'description' || field === 'type' ? 'asc' : 'desc';
      return { field, direction: defaultDirection };
    });
    setPage(0);
  }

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
      setPage(0);
    } else if (createdAccounts.length >= 2) {
      setSelection({
        mode: 'group',
        groupKey: normalizeAccountGroupKey(createdAccounts[0].name),
      });
      setPage(0);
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
    setPage(0);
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

  function openCreateTransactionModal() {
    setTransactionModalState({
      open: true,
      transaction: null,
      initialConfirmDelete: false,
    });
  }

  function openEditTransactionModal(transaction: TransactionResponse) {
    setTransactionModalState({
      open: true,
      transaction,
      initialConfirmDelete: false,
    });
  }

  function openDeleteTransactionModal(transaction: TransactionResponse) {
    setTransactionModalState({
      open: true,
      transaction,
      initialConfirmDelete: true,
    });
  }

  function handleCategoryDeleted(deletedCategoryId: number) {
    if (categoryFilter === String(deletedCategoryId)) {
      setCategoryFilter('');
      setPage(0);
    }
  }

  return (
    <div className="min-h-screen bg-canvas text-text-primary">
      <WorkspaceHeader onManageCategories={() => setCategoriesModalOpen(true)} />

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
              onSelectAll={handleSelectAllAccounts}
              onSelectGroup={handleSelectGroup}
              onSelectAccount={handleSelectAccount}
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
              className="space-y-4"
            >
              <MonthCarousel
                activeMonth={activeMonth}
                isAllTime={isAllTime}
                onSelectMonth={handleSelectMonth}
                onToggleAllTime={handleToggleAllTime}
              />

              <TransactionFilters
                searchInput={searchInput}
                onSearchInputChange={setSearchInput}
                type={typeFilter}
                onTypeChange={handleTypeFilterChange}
                categoryFilter={categoryFilter}
                onCategoryFilterChange={handleCategoryFilterChange}
                categories={categories}
                hasActiveFilters={hasActiveFilters}
                onClearFilters={handleClearFilters}
              />

              <TransactionSummaryBar
                summaryParams={summaryParams}
                periodLabel={periodLabel}
                isFiltered={isSummaryFiltered}
              />

              <TransactionsTable
                filterParams={transactionFilterParams}
                categories={categories}
                showAccountColumn={showAccountColumn}
                hasActiveFilters={hasActiveFilters}
                sort={sort}
                onSortChange={handleSortChange}
                page={page}
                pageSize={PAGE_SIZE}
                onPageChange={setPage}
                onClearFilters={handleClearFilters}
                onCreateTransaction={openCreateTransactionModal}
                onImportCsv={() => setImportModalOpen(true)}
                onEditTransaction={openEditTransactionModal}
                onDeleteTransaction={openDeleteTransactionModal}
              />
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

      <TransactionModal
        open={transactionModalState.open}
        transaction={transactionModalState.transaction}
        initialConfirmDelete={transactionModalState.initialConfirmDelete}
        accounts={accounts}
        categories={categories}
        defaultAccountId={selectedAccount?.id ?? null}
        defaultGroupKey={activeGroup?.key ?? null}
        onClose={() => setTransactionModalState(CLOSED_TRANSACTION_MODAL)}
      />

      <CategoriesModal
        open={categoriesModalOpen}
        categories={categories}
        onClose={() => setCategoriesModalOpen(false)}
        onCategoryDeleted={handleCategoryDeleted}
      />

      <ImportModal
        open={importModalOpen}
        accounts={accounts}
        defaultAccountId={selectedAccount?.id ?? null}
        defaultGroupKey={activeGroup?.key ?? null}
        onClose={() => setImportModalOpen(false)}
      />
    </div>
  );
}
