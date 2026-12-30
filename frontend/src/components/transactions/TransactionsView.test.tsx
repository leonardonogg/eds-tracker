import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as accountsApi from '../../api/accounts';
import * as categoriesApi from '../../api/categories';
import { ApiError } from '../../api/client';
import * as transactionsApi from '../../api/transactions';
import type {
  AccountBalanceResponse,
  AccountResponse,
  CategoryResponse,
  PageResponse,
  TransactionResponse,
  TransactionSummaryResponse,
} from '../../api/types';
import { App } from '../../App';
import {
  formatMonthLabel,
  getMonthRange,
  shiftMonth,
  toYearMonth,
} from '../../lib/months';

vi.mock('../../api/accounts');
vi.mock('../../api/categories');
vi.mock('../../api/transactions');

const nubankChecking: AccountResponse = {
  id: 1,
  name: 'Nubank',
  institution: null,
  type: 'CHECKING',
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
};

const nubankCreditCard: AccountResponse = {
  id: 2,
  name: 'nubank',
  institution: null,
  type: 'CREDIT_CARD',
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
};

const mercadoPagoSavings: AccountResponse = {
  id: 3,
  name: 'Mercado Pago',
  institution: 'Mercado Pago',
  type: 'SAVINGS',
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
};

const foodCategory: CategoryResponse = {
  id: 10,
  name: 'Food',
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
};

const salaryCategory: CategoryResponse = {
  id: 11,
  name: 'Salary',
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
};

const sampleTransactions: TransactionResponse[] = [
  {
    id: 101,
    accountId: 1,
    accountName: 'Nubank',
    accountInstitution: null,
    accountType: 'CHECKING',
    categoryId: 11,
    categoryName: 'Salary',
    transactionDate: '2026-12-05',
    description: 'Acme Corp Salary',
    amount: 5000.0,
    type: 'INCOME',
    direction: 'INFLOW',
    externalId: null,
    createdAt: '2026-12-05T10:00:00Z',
    updatedAt: '2026-12-05T10:00:00Z',
  },
  {
    id: 102,
    accountId: 2,
    accountName: 'nubank',
    accountInstitution: null,
    accountType: 'CREDIT_CARD',
    categoryId: 10,
    categoryName: 'Food',
    transactionDate: '2026-12-10',
    description: 'Cyber Ramen',
    amount: 89.5,
    type: 'EXPENSE',
    direction: 'OUTFLOW',
    externalId: 'ext-102',
    createdAt: '2026-12-10T10:00:00Z',
    updatedAt: '2026-12-10T10:00:00Z',
  },
  {
    id: 103,
    accountId: 1,
    accountName: 'Nubank',
    accountInstitution: null,
    accountType: 'CHECKING',
    categoryId: null,
    categoryName: null,
    transactionDate: '2026-12-12',
    description: 'Internal Transfer',
    amount: 400.0,
    type: 'TRANSFER',
    direction: 'OUTFLOW',
    externalId: null,
    createdAt: '2026-12-12T10:00:00Z',
    updatedAt: '2026-12-12T10:00:00Z',
  },
  {
    id: 104,
    accountId: 3,
    accountName: 'Mercado Pago',
    accountInstitution: 'Mercado Pago',
    accountType: 'SAVINGS',
    categoryId: null,
    categoryName: null,
    transactionDate: '2026-12-14',
    description: 'Reserve Deposit',
    amount: 300.0,
    type: 'SAVING',
    direction: 'INFLOW',
    externalId: null,
    createdAt: '2026-12-14T10:00:00Z',
    updatedAt: '2026-12-14T10:00:00Z',
  },
];

const emptyPage: PageResponse<TransactionResponse> = {
  content: [],
  page: 0,
  size: 20,
  totalElements: 0,
  totalPages: 0,
  first: true,
  last: true,
};

const defaultSummary: TransactionSummaryResponse = {
  totalIncome: 5000.0,
  totalExpenses: 89.5,
  totalRefunds: 0,
  netSpending: 89.5,
  netCashFlow: 4910.5,
  transactionCount: 4,
};

function makeBalance(accountId: number): AccountBalanceResponse {
  return {
    accountId,
    latestSnapshot: null,
    trackedTotalUpToSnapshot: null,
    untrackedDifference: null,
    trackedDeltaAfterSnapshot: null,
    estimatedCurrentBalance: 1000,
  };
}

function renderApp() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>,
  );
}

describe('TransactionsView', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(accountsApi.listAccounts).mockResolvedValue([
      nubankChecking,
      nubankCreditCard,
      mercadoPagoSavings,
    ]);
    vi.mocked(accountsApi.getAccountBalance).mockImplementation(async (id) =>
      makeBalance(id),
    );
    vi.mocked(categoriesApi.listCategories).mockResolvedValue([
      foodCategory,
      salaryCategory,
    ]);
    vi.mocked(transactionsApi.listTransactions).mockResolvedValue({
      content: sampleTransactions,
      page: 0,
      size: 20,
      totalElements: sampleTransactions.length,
      totalPages: 1,
      first: true,
      last: true,
    });
    vi.mocked(transactionsApi.getTransactionSummary).mockResolvedValue(
      defaultSummary,
    );
  });

  it('renders 5 fading months, steps with arrows/clicks, and toggles All time date bounds', async () => {
    const user = userEvent.setup();
    const currentMonth = toYearMonth();
    const prevMonth = shiftMonth(currentMonth, -1);
    const nextMonth = shiftMonth(currentMonth, 1);
    const currentRange = getMonthRange(currentMonth);
    const prevRange = getMonthRange(prevMonth);
    const nextRange = getMonthRange(nextMonth);

    renderApp();

    const nav = await screen.findByRole('navigation', {
      name: /Month selector/i,
    });
    const monthButtons = within(nav)
      .getAllByRole('button')
      .filter((button) => button.hasAttribute('data-distance'));
    expect(monthButtons).toHaveLength(5);
    expect(monthButtons[0]).toHaveClass('opacity-35');
    expect(monthButtons[1]).toHaveClass('opacity-70');
    expect(monthButtons[2]).toHaveClass('opacity-100');
    expect(monthButtons[3]).toHaveClass('opacity-70');
    expect(monthButtons[4]).toHaveClass('opacity-35');

    await waitFor(() => {
      expect(transactionsApi.listTransactions).toHaveBeenLastCalledWith(
        expect.objectContaining({
          startDate: currentRange.startDate,
          endDate: currentRange.endDate,
          page: 0,
          size: 20,
          sort: 'transactionDate,desc',
        }),
      );
      expect(transactionsApi.getTransactionSummary).toHaveBeenLastCalledWith(
        expect.objectContaining({
          startDate: currentRange.startDate,
          endDate: currentRange.endDate,
        }),
      );
    });

    // Click adjacent previous month button
    await user.click(
      within(nav).getByRole('button', { name: formatMonthLabel(prevMonth) }),
    );
    await waitFor(() => {
      expect(transactionsApi.listTransactions).toHaveBeenLastCalledWith(
        expect.objectContaining({
          startDate: prevRange.startDate,
          endDate: prevRange.endDate,
          page: 0,
        }),
      );
      expect(transactionsApi.getTransactionSummary).toHaveBeenLastCalledWith(
        expect.objectContaining({
          startDate: prevRange.startDate,
          endDate: prevRange.endDate,
        }),
      );
    });

    // Step forward twice with > arrow to reach nextMonth
    await user.click(within(nav).getByRole('button', { name: /Next month/i }));
    await user.click(within(nav).getByRole('button', { name: /Next month/i }));
    await waitFor(() => {
      expect(transactionsApi.listTransactions).toHaveBeenLastCalledWith(
        expect.objectContaining({
          startDate: nextRange.startDate,
          endDate: nextRange.endDate,
          page: 0,
        }),
      );
    });

    // Toggle All time -> omits startDate & endDate
    await user.click(within(nav).getByRole('button', { name: /^All$/i }));
    await waitFor(() => {
      const lastListArg = vi
        .mocked(transactionsApi.listTransactions)
        .mock.calls.at(-1)?.[0];
      expect(lastListArg?.startDate).toBeUndefined();
      expect(lastListArg?.endDate).toBeUndefined();
      const lastSummaryArg = vi
        .mocked(transactionsApi.getTransactionSummary)
        .mock.calls.at(-1)?.[0];
      expect(lastSummaryArg?.startDate).toBeUndefined();
      expect(lastSummaryArg?.endDate).toBeUndefined();
    });
    expect(
      screen.getByRole('region', { name: /Transaction summary/i }),
    ).toHaveTextContent(/All time/i);

    // Toggle All off -> restores date bounds
    await user.click(within(nav).getByRole('button', { name: /^All$/i }));
    await waitFor(() => {
      expect(transactionsApi.listTransactions).toHaveBeenLastCalledWith(
        expect.objectContaining({
          startDate: nextRange.startDate,
          endDate: nextRange.endDate,
        }),
      );
    });
  });

  it('debounces search, filters by type/category/uncategorized without conflicting params, and resets page to 0', async () => {
    const user = userEvent.setup();

    vi.mocked(transactionsApi.listTransactions).mockImplementation(
      async (params) => ({
        content: sampleTransactions,
        page: params?.page ?? 0,
        size: 20,
        totalElements: 40,
        totalPages: 2,
        first: (params?.page ?? 0) === 0,
        last: (params?.page ?? 0) >= 1,
      }),
    );

    renderApp();

    // Wait for initial load and move to page 2 (index 1)
    await screen.findByText('Cyber Ramen');
    await user.click(screen.getByRole('button', { name: /^Next$/i }));
    await waitFor(() => {
      expect(transactionsApi.listTransactions).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 1 }),
      );
    });

    // Type search term -> debounced call resets page to 0
    const searchInput = screen.getByRole('searchbox', {
      name: /Search transactions/i,
    });
    await user.type(searchInput, 'Ramen');
    await waitFor(() => {
      expect(transactionsApi.listTransactions).toHaveBeenLastCalledWith(
        expect.objectContaining({ search: 'Ramen', page: 0 }),
      );
      expect(transactionsApi.getTransactionSummary).toHaveBeenLastCalledWith(
        expect.objectContaining({ search: 'Ramen' }),
      );
    });

    // Summary bar shows Filtered badge
    expect(
      within(
        screen.getByRole('region', { name: /Transaction summary/i }),
      ).getByText('Filtered'),
    ).toBeInTheDocument();

    // Filter by type
    await user.selectOptions(
      screen.getByRole('combobox', { name: /Filter by type/i }),
      'EXPENSE',
    );
    await waitFor(() => {
      expect(transactionsApi.listTransactions).toHaveBeenLastCalledWith(
        expect.objectContaining({ type: 'EXPENSE', search: 'Ramen', page: 0 }),
      );
    });

    // Filter by Uncategorized -> uncategorized=true and no categoryId
    await user.selectOptions(
      screen.getByRole('combobox', { name: /Filter by category/i }),
      'uncategorized',
    );
    await waitFor(() => {
      const lastCall = vi
        .mocked(transactionsApi.listTransactions)
        .mock.calls.at(-1)?.[0];
      expect(lastCall?.uncategorized).toBe(true);
      expect(lastCall?.categoryId).toBeUndefined();
      expect(lastCall?.page).toBe(0);
    });

    // Filter by concrete category -> categoryId=10 and no uncategorized
    await user.selectOptions(
      screen.getByRole('combobox', { name: /Filter by category/i }),
      '10',
    );
    await waitFor(() => {
      const lastCall = vi
        .mocked(transactionsApi.listTransactions)
        .mock.calls.at(-1)?.[0];
      expect(lastCall?.categoryId).toBe(10);
      expect(lastCall?.uncategorized).toBeUndefined();
      expect(lastCall?.page).toBe(0);
    });

    // Clear filters resets all filter fields and page
    await user.click(screen.getByRole('button', { name: /Clear filters/i }));
    await waitFor(() => {
      const lastCall = vi
        .mocked(transactionsApi.listTransactions)
        .mock.calls.at(-1)?.[0];
      expect(lastCall?.search).toBeUndefined();
      expect(lastCall?.type).toBeUndefined();
      expect(lastCall?.categoryId).toBeUndefined();
      expect(lastCall?.uncategorized).toBeUndefined();
      expect(lastCall?.page).toBe(0);
    });
  });

  it('displays BRL summary metrics including negative netSpending and handles summary error with Retry', async () => {
    const user = userEvent.setup();
    vi.mocked(transactionsApi.getTransactionSummary).mockResolvedValueOnce({
      totalIncome: 2500.0,
      totalExpenses: 100.0,
      totalRefunds: 250.5,
      netSpending: -150.5,
      netCashFlow: 2650.5,
      transactionCount: 3,
    });

    renderApp();

    const summarySection = await screen.findByRole('region', {
      name: /Transaction summary/i,
    });
    const spentValue = await within(summarySection).findByText(/-R\$\s*150,50/);
    expect(spentValue).toHaveClass('tabular-nums', 'text-inflow');
    expect(within(summarySection).getByText(/R\$\s*2\.500,00/)).toHaveClass(
      'tabular-nums',
      'text-inflow',
    );
    expect(within(summarySection).getByText(/R\$\s*2\.650,50/)).toHaveClass(
      'tabular-nums',
      'text-inflow',
    );

    // Trigger summary failure via month change, verify table stays visible
    vi.mocked(transactionsApi.getTransactionSummary).mockRejectedValueOnce(
      new ApiError({
        status: 500,
        title: 'Internal Server Error',
        detail: 'Summary unavailable',
      }),
    );
    await user.click(screen.getByRole('button', { name: /Previous month/i }));

    expect(
      await within(summarySection).findByRole('alert'),
    ).toHaveTextContent(/Summary unavailable/i);
    expect(screen.getByText('Acme Corp Salary')).toBeInTheDocument();

    // Retry succeeds
    vi.mocked(transactionsApi.getTransactionSummary).mockResolvedValueOnce(
      defaultSummary,
    );
    await user.click(
      within(summarySection).getByRole('button', { name: /Retry/i }),
    );
    expect(
      await within(summarySection).findByText(/R\$\s*89,50/),
    ).toBeInTheDocument();
  });

  it('toggles Account column and passes accountIds on group All vs accountId on single account', async () => {
    const user = userEvent.setup();
    renderApp();

    await screen.findByText('Cyber Ramen');

    // All Accounts view: Account column visible, neither accountId nor accountIds sent
    expect(
      screen.getByRole('columnheader', { name: /^Account$/i }),
    ).toBeInTheDocument();
    const allCall = vi
      .mocked(transactionsApi.listTransactions)
      .mock.calls.at(-1)?.[0];
    expect(allCall?.accountId).toBeUndefined();
    expect(allCall?.accountIds).toBeUndefined();

    // Group "All" view (Nubank has Checking=1, Credit Card=2): Account column visible, passes accountIds only
    const mainTablist = screen.getByRole('tablist', { name: /Accounts/i });
    await user.click(within(mainTablist).getByRole('tab', { name: /Nubank/i }));

    await waitFor(() => {
      const listCall = vi
        .mocked(transactionsApi.listTransactions)
        .mock.calls.at(-1)?.[0];
      expect(listCall?.accountIds).toEqual([1, 2]);
      expect(listCall?.accountId).toBeUndefined();
      const summaryCall = vi
        .mocked(transactionsApi.getTransactionSummary)
        .mock.calls.at(-1)?.[0];
      expect(summaryCall?.accountIds).toEqual([1, 2]);
      expect(summaryCall?.accountId).toBeUndefined();
    });
    expect(
      screen.getByRole('columnheader', { name: /^Account$/i }),
    ).toBeInTheDocument();

    // Single-account sub-tab: Account column hidden, passes accountId only
    const subTablist = screen.getByRole('tablist', {
      name: /Nubank account types/i,
    });
    await user.click(
      within(subTablist).getByRole('tab', { name: /Checking/i }),
    );
    await waitFor(() => {
      const listCall = vi
        .mocked(transactionsApi.listTransactions)
        .mock.calls.at(-1)?.[0];
      expect(listCall?.accountId).toBe(1);
      expect(listCall?.accountIds).toBeUndefined();
      const summaryCall = vi
        .mocked(transactionsApi.getTransactionSummary)
        .mock.calls.at(-1)?.[0];
      expect(summaryCall?.accountId).toBe(1);
      expect(summaryCall?.accountIds).toBeUndefined();
    });
    expect(
      screen.queryByRole('columnheader', { name: /^Account$/i }),
    ).not.toBeInTheDocument();
  });

  it('formats signed BRL amounts with semantic colors, toggles sorting, paginates, and shows toolbar button states', async () => {
    const user = userEvent.setup();

    vi.mocked(transactionsApi.listTransactions).mockImplementation(
      async (params) => ({
        content: sampleTransactions,
        page: params?.page ?? 0,
        size: 20,
        totalElements: 45,
        totalPages: 3,
        first: (params?.page ?? 0) === 0,
        last: (params?.page ?? 0) >= 2,
      }),
    );

    renderApp();

    await screen.findByText('Acme Corp Salary');

    // Toolbar button states: + Transaction enabled, Import CSV disabled
    expect(
      screen.getByRole('button', { name: /^Transaction$/i }),
    ).toBeEnabled();
    expect(
      screen.getByRole('button', { name: /^Import CSV$/i }),
    ).toBeDisabled();

    // Formatted dates and semantic signed BRL amounts
    expect(screen.getByText('05/12/2026')).toBeInTheDocument();
    expect(screen.getByText(/\+R\$\s*5\.000,00/)).toHaveClass(
      'tabular-nums',
      'text-inflow',
    );
    expect(screen.getByText(/-R\$\s*89,50/)).toHaveClass(
      'tabular-nums',
      'text-outflow',
    );
    // Transfer and Saving use muted secondary color
    expect(screen.getByText(/-R\$\s*400,00/)).toHaveClass(
      'tabular-nums',
      'text-text-secondary',
    );
    expect(screen.getByText(/\+R\$\s*300,00/)).toHaveClass(
      'tabular-nums',
      'text-text-secondary',
    );

    // Pagination range & navigation
    expect(screen.getByText(/Showing 1–4 of 45 transactions/i)).toBeInTheDocument();
    expect(screen.getByText(/Page 1 of 3/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Previous$/i })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: /^Next$/i }));
    await waitFor(() => {
      expect(transactionsApi.listTransactions).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 1 }),
      );
    });

    // Sort toggling: Description defaults to asc, clicking again toggles desc, resets page to 0
    await user.click(screen.getByRole('button', { name: /^Description$/i }));
    await waitFor(() => {
      expect(transactionsApi.listTransactions).toHaveBeenLastCalledWith(
        expect.objectContaining({ sort: 'description,asc', page: 0 }),
      );
    });
    expect(
      screen.getByRole('columnheader', { name: /Description/i }),
    ).toHaveAttribute('aria-sort', 'ascending');

    await user.click(screen.getByRole('button', { name: /^Description$/i }));
    await waitFor(() => {
      expect(transactionsApi.listTransactions).toHaveBeenLastCalledWith(
        expect.objectContaining({ sort: 'description,desc', page: 0 }),
      );
    });
    expect(
      screen.getByRole('columnheader', { name: /Description/i }),
    ).toHaveAttribute('aria-sort', 'descending');

    // Amount defaults to desc
    await user.click(screen.getByRole('button', { name: /^Amount$/i }));
    await waitFor(() => {
      expect(transactionsApi.listTransactions).toHaveBeenLastCalledWith(
        expect.objectContaining({ sort: 'amount,desc', page: 0 }),
      );
    });
  });

  it('renders empty state with Clear filters shortcut and error state with Retry', async () => {
    const user = userEvent.setup();
    vi.mocked(transactionsApi.listTransactions).mockResolvedValue(emptyPage);

    renderApp();

    expect(
      await screen.findByText(/No transactions found for this period\./i),
    ).toBeInTheDocument();

    await user.selectOptions(
      screen.getByRole('combobox', { name: /Filter by type/i }),
      'REFUND',
    );
    expect(
      await screen.findByText(/No transactions match your current filters\./i),
    ).toBeInTheDocument();

    const table = screen.getByRole('table');
    await user.click(
      within(table).getByRole('button', { name: /Clear filters/i }),
    );
    await waitFor(() => {
      expect(
        screen.getByRole('combobox', { name: /Filter by type/i }),
      ).toHaveValue('');
    });

    // Error state with Retry
    vi.mocked(transactionsApi.listTransactions).mockRejectedValueOnce(
      new ApiError({
        status: 500,
        title: 'Internal Server Error',
        detail: 'Database connection lost',
      }),
    );
    await user.click(screen.getByRole('button', { name: /Next month/i }));

    const workspace = screen.getByRole('region', {
      name: /Transactions workspace/i,
    });
    const alert = await within(workspace).findByRole('alert');
    expect(alert).toHaveTextContent(/Database connection lost/i);

    vi.mocked(transactionsApi.listTransactions).mockResolvedValueOnce({
      content: sampleTransactions,
      page: 0,
      size: 20,
      totalElements: sampleTransactions.length,
      totalPages: 1,
      first: true,
      last: true,
    });
    await user.click(within(alert).getByRole('button', { name: /Retry/i }));
    expect(await screen.findByText('Cyber Ramen')).toBeInTheDocument();
  });
});
