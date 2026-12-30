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
  TransactionResponse,
  TransactionSummaryResponse,
} from '../../api/types';
import { App } from '../../App';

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
  name: 'Nubank',
  institution: null,
  type: 'CREDIT_CARD',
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
    accountName: 'Nubank',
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
    accountId: 2,
    accountName: 'Nubank',
    accountInstitution: null,
    accountType: 'CREDIT_CARD',
    categoryId: null,
    categoryName: null,
    transactionDate: '2026-12-12',
    description: 'ID-less Card Purchase',
    amount: 42.0,
    type: 'EXPENSE',
    direction: 'OUTFLOW',
    externalId: null,
    createdAt: '2026-12-12T10:00:00Z',
    updatedAt: '2026-12-12T10:00:00Z',
  },
];

const defaultSummary: TransactionSummaryResponse = {
  totalIncome: 5000.0,
  totalExpenses: 131.5,
  totalRefunds: 0,
  netSpending: 131.5,
  netCashFlow: 4868.5,
  transactionCount: 3,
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

describe('TransactionCrudAndCategories', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(accountsApi.listAccounts).mockResolvedValue([
      nubankChecking,
      nubankCreditCard,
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

  it('creates a transaction pre-selected to the active single account, enforces type/direction rules, and validates amount', async () => {
    const user = userEvent.setup();
    vi.mocked(transactionsApi.createTransaction).mockResolvedValue({
      ...sampleTransactions[0],
      id: 200,
      accountId: 2,
      description: 'Gym Transfer',
      amount: 125.5,
      type: 'TRANSFER',
      direction: 'INFLOW',
      categoryId: null,
      categoryName: null,
    });

    renderApp();

    // Navigate to single-account tab: Nubank -> Credit Card (id: 2)
    await screen.findByText('Cyber Ramen');
    const mainTablist = screen.getByRole('tablist', { name: /Accounts/i });
    await user.click(within(mainTablist).getByRole('tab', { name: /Nubank/i }));
    const subTablist = screen.getByRole('tablist', {
      name: /Nubank account types/i,
    });
    await user.click(
      within(subTablist).getByRole('tab', { name: /Credit Card/i }),
    );

    const balanceCallsBefore = vi.mocked(accountsApi.getAccountBalance).mock
      .calls.length;
    const summaryCallsBefore = vi.mocked(transactionsApi.getTransactionSummary)
      .mock.calls.length;

    await user.click(screen.getByRole('button', { name: /^Transaction$/i }));
    const dialog = screen.getByRole('dialog', { name: /Add Transaction/i });

    // Pre-selected to Nubank -> Credit Card (id: 2)
    expect(within(dialog).getByLabelText(/^Account$/i)).toHaveValue('nubank');
    expect(within(dialog).getByLabelText(/^Account Type$/i)).toHaveValue('2');

    // EXPENSE locks to OUTFLOW
    const typeSelect = within(dialog).getByLabelText(/^Type$/i);
    expect(typeSelect).toHaveValue('EXPENSE');
    expect(within(dialog).getByLabelText(/^Direction$/i)).toHaveTextContent(
      /Outflow/i,
    );

    // INCOME locks to INFLOW
    await user.selectOptions(typeSelect, 'INCOME');
    expect(within(dialog).getByLabelText(/^Direction$/i)).toHaveTextContent(
      /Inflow/i,
    );

    // REFUND locks to INFLOW
    await user.selectOptions(typeSelect, 'REFUND');
    expect(within(dialog).getByLabelText(/^Direction$/i)).toHaveTextContent(
      /Inflow/i,
    );

    // SAVING allows toggle
    await user.selectOptions(typeSelect, 'SAVING');
    expect(
      within(dialog).getByRole('button', { name: /^Outflow$/i }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('button', { name: /^Inflow$/i }),
    ).toBeInTheDocument();

    // TRANSFER allows toggle
    await user.selectOptions(typeSelect, 'TRANSFER');
    const inflowBtn = within(dialog).getByRole('button', { name: /^Inflow$/i });
    await user.click(inflowBtn);
    expect(inflowBtn).toHaveAttribute('aria-pressed', 'true');

    // Rejects zero amount
    await user.type(within(dialog).getByLabelText(/^Description$/i), 'Gym Transfer');
    await user.type(within(dialog).getByLabelText(/^Amount$/i), '0');
    await user.click(
      within(dialog).getByRole('button', { name: /Create Transaction/i }),
    );
    expect(
      await within(dialog).findByText(/Enter a positive amount/i),
    ).toBeInTheDocument();
    expect(transactionsApi.createTransaction).not.toHaveBeenCalled();

    // Valid BR amount submits and refreshes balances & summary
    const amountInput = within(dialog).getByLabelText(/^Amount$/i);
    await user.clear(amountInput);
    await user.type(amountInput, '125,50');
    await user.click(
      within(dialog).getByRole('button', { name: /Create Transaction/i }),
    );

    await waitFor(() => {
      expect(transactionsApi.createTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          accountId: 2,
          categoryId: null,
          description: 'Gym Transfer',
          amount: 125.5,
          type: 'TRANSFER',
          direction: 'INFLOW',
        }),
      );
    });

    await waitFor(() => {
      expect(
        vi.mocked(accountsApi.getAccountBalance).mock.calls.length,
      ).toBeGreaterThan(balanceCallsBefore);
      expect(
        vi.mocked(transactionsApi.getTransactionSummary).mock.calls.length,
      ).toBeGreaterThan(summaryCallsBefore);
    });
  });

  it('creates a new category inline inside TransactionModal without losing form values', async () => {
    const user = userEvent.setup();
    const healthCategory: CategoryResponse = {
      id: 12,
      name: 'Health',
      createdAt: '2026-12-15T10:00:00Z',
      updatedAt: '2026-12-15T10:00:00Z',
    };

    vi.mocked(categoriesApi.createCategory).mockResolvedValue(healthCategory);
    vi.mocked(transactionsApi.createTransaction).mockResolvedValue({
      ...sampleTransactions[0],
      id: 201,
      description: 'Pharmacy Run',
      amount: 64.9,
      type: 'EXPENSE',
      direction: 'OUTFLOW',
      categoryId: 12,
      categoryName: 'Health',
    });

    renderApp();
    await screen.findByText('Cyber Ramen');

    await user.click(screen.getByRole('button', { name: /^Transaction$/i }));
    const dialog = screen.getByRole('dialog', { name: /Add Transaction/i });

    await user.type(
      within(dialog).getByLabelText(/^Description$/i),
      'Pharmacy Run',
    );
    await user.type(within(dialog).getByLabelText(/^Amount$/i), '64,90');

    await user.click(
      within(dialog).getByRole('button', { name: /New category/i }),
    );
    await user.type(
      within(dialog).getByRole('textbox', { name: /New category name/i }),
      'Health',
    );
    await user.click(within(dialog).getByRole('button', { name: /^Add$/i }));

    await waitFor(() => {
      expect(categoriesApi.createCategory).toHaveBeenCalledWith({
        name: 'Health',
      });
    });

    // Preserves form values and auto-selects newly created category
    expect(within(dialog).getByLabelText(/^Description$/i)).toHaveValue(
      'Pharmacy Run',
    );
    expect(within(dialog).getByLabelText(/^Amount$/i)).toHaveValue('64,90');
    expect(within(dialog).getByLabelText(/^Category$/i)).toHaveValue('12');

    await user.click(
      within(dialog).getByRole('button', { name: /Create Transaction/i }),
    );
    await waitFor(() => {
      expect(transactionsApi.createTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          description: 'Pharmacy Run',
          amount: 64.9,
          categoryId: 12,
          type: 'EXPENSE',
          direction: 'OUTFLOW',
        }),
      );
    });
  });

  it('locks account select when editing imported transactions, displays backend 400 errors, and deletes a transaction', async () => {
    const user = userEvent.setup();

    vi.mocked(transactionsApi.updateTransaction).mockRejectedValueOnce(
      new ApiError({
        status: 400,
        title: 'Bad Request',
        detail: 'Cannot change account of an imported transaction',
      }),
    );
    vi.mocked(transactionsApi.deleteTransaction).mockResolvedValue();

    renderApp();
    await screen.findByText('Cyber Ramen');

    // Imported row with externalId != null disables both Account and Account Type selects
    await user.click(screen.getByRole('button', { name: /Edit Cyber Ramen/i }));
    const importedDialog = screen.getByRole('dialog', {
      name: /Edit Transaction/i,
    });
    expect(within(importedDialog).getByLabelText(/^Account$/i)).toBeDisabled();
    expect(
      within(importedDialog).getByLabelText(/^Account Type$/i),
    ).toBeDisabled();
    expect(
      within(importedDialog).getByText(
        /Account cannot be changed for imported transactions/i,
      ),
    ).toBeInTheDocument();
    await user.click(
      within(importedDialog).getByRole('button', { name: /^Cancel$/i }),
    );

    // ID-less imported row allows changing Account Type, then surfaces backend 400 ProblemDetail
    await user.click(
      screen.getByRole('button', { name: /Edit ID-less Card Purchase/i }),
    );
    const idlessDialog = screen.getByRole('dialog', {
      name: /Edit Transaction/i,
    });
    const accountTypeSelect = within(idlessDialog).getByLabelText(
      /^Account Type$/i,
    );
    expect(accountTypeSelect).toBeEnabled();
    await user.selectOptions(accountTypeSelect, '1');
    await user.click(
      within(idlessDialog).getByRole('button', { name: /Save Changes/i }),
    );
    expect(await within(idlessDialog).findByRole('alert')).toHaveTextContent(
      /Cannot change account of an imported transaction/i,
    );
    await user.click(
      within(idlessDialog).getByRole('button', { name: /^Cancel$/i }),
    );

    // Row Delete opens confirmation inside TransactionModal
    await user.click(
      screen.getByRole('button', { name: /Delete Acme Corp Salary/i }),
    );
    const deleteDialog = screen.getByRole('dialog', {
      name: /Edit Transaction/i,
    });
    await user.click(
      within(deleteDialog).getByRole('button', { name: /Confirm Delete/i }),
    );
    await waitFor(() => {
      expect(transactionsApi.deleteTransaction).toHaveBeenCalledWith(101);
    });
  });

  it('recategorizes inline preserving all fields, clears to Uncategorized, and supports inline category creation', async () => {
    const user = userEvent.setup();
    const techCategory: CategoryResponse = {
      id: 13,
      name: 'Tech',
      createdAt: '2026-12-15T10:00:00Z',
      updatedAt: '2026-12-15T10:00:00Z',
    };

    vi.mocked(transactionsApi.updateTransaction).mockResolvedValue(
      sampleTransactions[1],
    );
    vi.mocked(categoriesApi.createCategory).mockResolvedValue(techCategory);

    renderApp();
    await screen.findByText('Cyber Ramen');

    // Change Cyber Ramen from Food -> Salary
    await user.click(
      screen.getByRole('button', { name: /Change category for Cyber Ramen/i }),
    );
    const menu = screen.getByRole('menu', {
      name: /Categories for Cyber Ramen/i,
    });
    await user.click(within(menu).getByRole('menuitemradio', { name: 'Salary' }));

    await waitFor(() => {
      expect(transactionsApi.updateTransaction).toHaveBeenCalledWith(102, {
        accountId: 2,
        categoryId: 11,
        transactionDate: '2026-12-10',
        description: 'Cyber Ramen',
        amount: 89.5,
        type: 'EXPENSE',
        direction: 'OUTFLOW',
      });
    });

    // Clear Cyber Ramen to Uncategorized
    await user.click(
      screen.getByRole('button', { name: /Change category for Cyber Ramen/i }),
    );
    await user.click(
      within(
        screen.getByRole('menu', { name: /Categories for Cyber Ramen/i }),
      ).getByRole('menuitemradio', { name: 'Uncategorized' }),
    );
    await waitFor(() => {
      expect(transactionsApi.updateTransaction).toHaveBeenLastCalledWith(
        102,
        expect.objectContaining({ categoryId: null }),
      );
    });

    // Create new category inline from picker and assign immediately
    await user.click(
      screen.getByRole('button', {
        name: /Change category for ID-less Card Purchase/i,
      }),
    );
    const pickerMenu = screen.getByRole('menu', {
      name: /Categories for ID-less Card Purchase/i,
    });
    await user.click(
      within(pickerMenu).getByRole('button', { name: /New category/i }),
    );
    await user.type(
      within(pickerMenu).getByRole('textbox', { name: /New category name/i }),
      'Tech',
    );
    await user.click(within(pickerMenu).getByRole('button', { name: /^Add$/i }));

    await waitFor(() => {
      expect(categoriesApi.createCategory).toHaveBeenCalledWith({
        name: 'Tech',
      });
      expect(transactionsApi.updateTransaction).toHaveBeenLastCalledWith(103, {
        accountId: 2,
        categoryId: 13,
        transactionDate: '2026-12-12',
        description: 'ID-less Card Purchase',
        amount: 42.0,
        type: 'EXPENSE',
        direction: 'OUTFLOW',
      });
    });
  });

  it('supports bulk selection, resets on filter change, runs bulk category (set/clear/inline new), and bulk delete', async () => {
    const user = userEvent.setup();
    const travelCategory: CategoryResponse = {
      id: 14,
      name: 'Travel',
      createdAt: '2026-12-15T10:00:00Z',
      updatedAt: '2026-12-15T10:00:00Z',
    };

    vi.mocked(categoriesApi.createCategory).mockResolvedValue(travelCategory);
    vi.mocked(transactionsApi.bulkUpdateTransactionCategory).mockResolvedValue({
      affectedCount: 2,
    });
    vi.mocked(transactionsApi.bulkDeleteTransactions).mockResolvedValue({
      affectedCount: 3,
    });

    renderApp();
    await screen.findByText('Cyber Ramen');

    // Select 2 rows
    await user.click(
      screen.getByRole('checkbox', { name: 'Select Acme Corp Salary' }),
    );
    await user.click(
      screen.getByRole('checkbox', { name: 'Select Cyber Ramen' }),
    );

    const bulkBar = screen.getByRole('region', {
      name: /Bulk transaction actions/i,
    });
    expect(bulkBar).toHaveTextContent('2 selected');

    // Changing a filter resets bulk selection
    await user.selectOptions(
      screen.getByRole('combobox', { name: /Filter by type/i }),
      'EXPENSE',
    );
    await waitFor(() => {
      expect(
        screen.queryByRole('region', { name: /Bulk transaction actions/i }),
      ).not.toBeInTheDocument();
    });

    // Clear filter and select 2 rows for bulk category -> set Food
    await user.click(screen.getByRole('button', { name: /Clear filters/i }));
    await user.click(
      screen.getByRole('checkbox', { name: 'Select Acme Corp Salary' }),
    );
    await user.click(
      screen.getByRole('checkbox', { name: 'Select Cyber Ramen' }),
    );
    await user.click(
      within(
        screen.getByRole('region', { name: /Bulk transaction actions/i }),
      ).getByRole('button', { name: /Set Category/i }),
    );

    const bulkDialog = screen.getByRole('dialog', { name: /Set Category/i });
    await user.selectOptions(
      within(bulkDialog).getByLabelText(/^Category$/i),
      '10',
    );
    await user.click(
      within(bulkDialog).getByRole('button', { name: /Apply Category/i }),
    );
    await waitFor(() => {
      expect(transactionsApi.bulkUpdateTransactionCategory).toHaveBeenCalledWith(
        { ids: [101, 102], categoryId: 10 },
      );
    });
    expect(
      screen.queryByRole('region', { name: /Bulk transaction actions/i }),
    ).not.toBeInTheDocument();

    // Select 2 rows -> clear to Uncategorized (null)
    await user.click(
      screen.getByRole('checkbox', { name: 'Select Cyber Ramen' }),
    );
    await user.click(
      screen.getByRole('checkbox', { name: 'Select ID-less Card Purchase' }),
    );
    await user.click(
      within(
        screen.getByRole('region', { name: /Bulk transaction actions/i }),
      ).getByRole('button', { name: /Set Category/i }),
    );
    const clearDialog = screen.getByRole('dialog', { name: /Set Category/i });
    await user.click(
      within(clearDialog).getByRole('button', { name: /Apply Category/i }),
    );
    await waitFor(() => {
      expect(
        transactionsApi.bulkUpdateTransactionCategory,
      ).toHaveBeenLastCalledWith({ ids: [102, 103], categoryId: null });
    });

    // Select all on page -> inline "+ New category" in BulkCategoryModal
    await user.click(
      screen.getByRole('checkbox', {
        name: /Select all transactions on this page/i,
      }),
    );
    expect(
      screen.getByRole('region', { name: /Bulk transaction actions/i }),
    ).toHaveTextContent('3 selected');

    await user.click(
      within(
        screen.getByRole('region', { name: /Bulk transaction actions/i }),
      ).getByRole('button', { name: /Set Category/i }),
    );
    const inlineDialog = screen.getByRole('dialog', { name: /Set Category/i });
    await user.click(
      within(inlineDialog).getByRole('button', { name: /New category/i }),
    );
    await user.type(
      within(inlineDialog).getByRole('textbox', { name: /New category name/i }),
      'Travel',
    );
    await user.click(
      within(inlineDialog).getByRole('button', { name: /^Add$/i }),
    );
    await waitFor(() => {
      expect(categoriesApi.createCategory).toHaveBeenCalledWith({
        name: 'Travel',
      });
    });
    expect(within(inlineDialog).getByLabelText(/^Category$/i)).toHaveValue('14');
    await user.click(
      within(inlineDialog).getByRole('button', { name: /Apply Category/i }),
    );
    await waitFor(() => {
      expect(
        transactionsApi.bulkUpdateTransactionCategory,
      ).toHaveBeenLastCalledWith({ ids: [101, 102, 103], categoryId: 14 });
    });

    // Select all on page -> bulk delete with confirmation
    await user.click(
      screen.getByRole('checkbox', {
        name: /Select all transactions on this page/i,
      }),
    );
    await user.click(
      within(
        screen.getByRole('region', { name: /Bulk transaction actions/i }),
      ).getByRole('button', { name: /^Delete$/i }),
    );
    const deleteDialog = screen.getByRole('dialog', {
      name: /Delete Selected Transactions/i,
    });
    await user.click(
      within(deleteDialog).getByRole('button', { name: /Confirm Delete/i }),
    );
    await waitFor(() => {
      expect(transactionsApi.bulkDeleteTransactions).toHaveBeenCalledWith({
        ids: [101, 102, 103],
      });
    });
  });

  it('manages categories (create, rename, delete) and clears stale category filter on delete', async () => {
    const user = userEvent.setup();
    let currentCategories: CategoryResponse[] = [foodCategory, salaryCategory];

    vi.mocked(categoriesApi.listCategories).mockImplementation(async () => [
      ...currentCategories,
    ]);
    vi.mocked(categoriesApi.createCategory).mockImplementation(async ({ name }) => {
      const created: CategoryResponse = {
        id: 15,
        name,
        createdAt: '2026-12-15T10:00:00Z',
        updatedAt: '2026-12-15T10:00:00Z',
      };
      currentCategories = [...currentCategories, created];
      return created;
    });
    vi.mocked(categoriesApi.updateCategory).mockImplementation(
      async (id, { name }) => {
        const updated: CategoryResponse = {
          ...currentCategories.find((item) => item.id === id)!,
          name,
        };
        currentCategories = currentCategories.map((item) =>
          item.id === id ? updated : item,
        );
        return updated;
      },
    );
    vi.mocked(categoriesApi.deleteCategory).mockImplementation(async (id) => {
      currentCategories = currentCategories.filter((item) => item.id !== id);
    });

    renderApp();
    await screen.findByText('Cyber Ramen');

    // Filter table by Food (id: 10)
    await user.selectOptions(
      screen.getByRole('combobox', { name: /Filter by category/i }),
      '10',
    );
    await waitFor(() => {
      expect(transactionsApi.listTransactions).toHaveBeenLastCalledWith(
        expect.objectContaining({ categoryId: 10 }),
      );
    });

    // Open Categories modal from WorkspaceHeader
    const header = screen.getByRole('banner');
    await user.click(
      within(header).getByRole('button', { name: /Categories/i }),
    );
    const dialog = screen.getByRole('dialog', { name: /Manage Categories/i });

    // Create category
    await user.type(
      within(dialog).getByRole('textbox', { name: /New category name/i }),
      'Utilities',
    );
    await user.click(
      within(dialog).getByRole('button', { name: /Add Category/i }),
    );
    await waitFor(() => {
      expect(categoriesApi.createCategory).toHaveBeenCalledWith({
        name: 'Utilities',
      });
    });
    expect(await within(dialog).findByText('Utilities')).toBeInTheDocument();

    // Rename Salary -> Payroll
    await user.click(
      within(dialog).getByRole('button', { name: 'Rename Salary' }),
    );
    const renameInput = within(dialog).getByRole('textbox', {
      name: 'Rename Salary input',
    });
    await user.clear(renameInput);
    await user.type(renameInput, 'Payroll');
    await user.click(within(dialog).getByRole('button', { name: /^Save$/i }));
    await waitFor(() => {
      expect(categoriesApi.updateCategory).toHaveBeenCalledWith(11, {
        name: 'Payroll',
      });
    });
    expect(await within(dialog).findByText('Payroll')).toBeInTheDocument();

    // Delete active filter category Food (id: 10)
    await user.click(
      within(dialog).getByRole('button', { name: 'Delete Food' }),
    );
    expect(
      within(dialog).getByText(/Linked transactions will become uncategorized/i),
    ).toBeInTheDocument();
    await user.click(
      within(dialog).getByRole('button', { name: /Confirm Delete/i }),
    );
    await waitFor(() => {
      expect(categoriesApi.deleteCategory).toHaveBeenCalledWith(10);
    });

    // Active categoryFilter resets to '' so table no longer filters by deleted ID 10
    await waitFor(() => {
      expect(
        screen.getByRole('combobox', { name: /Filter by category/i }),
      ).toHaveValue('');
      const lastCall = vi
        .mocked(transactionsApi.listTransactions)
        .mock.calls.at(-1)?.[0];
      expect(lastCall?.categoryId).toBeUndefined();
      expect(lastCall?.page).toBe(0);
    });
  });

  it('handles Escape and Enter in InlineCategoryPicker and CategoriesModal rename, and clears deleted session categories', async () => {
    const user = userEvent.setup();
    let currentCategories: CategoryResponse[] = [foodCategory, salaryCategory];

    vi.mocked(categoriesApi.listCategories).mockImplementation(async () => [
      ...currentCategories,
    ]);
    vi.mocked(categoriesApi.createCategory).mockImplementation(async ({ name }) => {
      const created: CategoryResponse = {
        id: 20,
        name,
        createdAt: '2026-12-15T10:00:00Z',
        updatedAt: '2026-12-15T10:00:00Z',
      };
      currentCategories = [...currentCategories, created];
      return created;
    });
    vi.mocked(categoriesApi.updateCategory).mockImplementation(
      async (id, { name }) => {
        const updated: CategoryResponse = {
          ...currentCategories.find((item) => item.id === id)!,
          name,
        };
        currentCategories = currentCategories.map((item) =>
          item.id === id ? updated : item,
        );
        return updated;
      },
    );
    vi.mocked(categoriesApi.deleteCategory).mockImplementation(async (id) => {
      currentCategories = currentCategories.filter((item) => item.id !== id);
    });
    vi.mocked(transactionsApi.updateTransaction).mockResolvedValue(
      sampleTransactions[2],
    );

    renderApp();
    await screen.findByText('Cyber Ramen');

    // Escape inside inline New category input closes only the input, keeping picker menu open
    await user.click(
      screen.getByRole('button', {
        name: /Change category for ID-less Card Purchase/i,
      }),
    );
    const pickerMenu = screen.getByRole('menu', {
      name: /Categories for ID-less Card Purchase/i,
    });
    await user.click(
      within(pickerMenu).getByRole('button', { name: /New category/i }),
    );
    const inlineInput = within(pickerMenu).getByRole('textbox', {
      name: /New category name/i,
    });
    await user.type(inlineInput, 'Temp');
    await user.keyboard('{Escape}');
    expect(pickerMenu).toBeInTheDocument();
    expect(
      within(pickerMenu).queryByRole('textbox', { name: /New category name/i }),
    ).not.toBeInTheDocument();

    // Create category via inline picker, then delete it from CategoriesModal, verify it doesn't resurrect
    await user.click(
      within(pickerMenu).getByRole('button', { name: /New category/i }),
    );
    await user.type(
      within(pickerMenu).getByRole('textbox', { name: /New category name/i }),
      'Subscriptions',
    );
    await user.click(within(pickerMenu).getByRole('button', { name: /^Add$/i }));
    await waitFor(() => {
      expect(categoriesApi.createCategory).toHaveBeenCalledWith({
        name: 'Subscriptions',
      });
    });

    await user.click(
      within(screen.getByRole('banner')).getByRole('button', {
        name: /Categories/i,
      }),
    );
    const categoriesDialog = screen.getByRole('dialog', {
      name: /Manage Categories/i,
    });

    // Escape cancels inline rename without closing CategoriesModal
    await user.click(
      within(categoriesDialog).getByRole('button', { name: 'Rename Salary' }),
    );
    const renameInput = within(categoriesDialog).getByRole('textbox', {
      name: 'Rename Salary input',
    });
    await user.keyboard('{Escape}');
    expect(categoriesDialog).toBeInTheDocument();
    expect(
      within(categoriesDialog).queryByRole('textbox', {
        name: 'Rename Salary input',
      }),
    ).not.toBeInTheDocument();

    // Enter saves inline rename
    await user.click(
      within(categoriesDialog).getByRole('button', { name: 'Rename Salary' }),
    );
    const renameInputAgain = within(categoriesDialog).getByRole('textbox', {
      name: 'Rename Salary input',
    });
    await user.clear(renameInputAgain);
    await user.type(renameInputAgain, 'Income Base{Enter}');
    await waitFor(() => {
      expect(categoriesApi.updateCategory).toHaveBeenCalledWith(11, {
        name: 'Income Base',
      });
    });
    expect(
      await within(categoriesDialog).findByText('Income Base'),
    ).toBeInTheDocument();

    // Delete Subscriptions and verify it does not reappear in InlineCategoryPicker
    await user.click(
      within(categoriesDialog).getByRole('button', {
        name: 'Delete Subscriptions',
      }),
    );
    await user.click(
      within(categoriesDialog).getByRole('button', { name: /Confirm Delete/i }),
    );
    await waitFor(() => {
      expect(categoriesApi.deleteCategory).toHaveBeenCalledWith(20);
    });
    await user.click(
      within(categoriesDialog).getByRole('button', { name: /Close modal/i }),
    );

    await user.click(
      screen.getByRole('button', {
        name: /Change category for ID-less Card Purchase/i,
      }),
    );
    const reopenedMenu = screen.getByRole('menu', {
      name: /Categories for ID-less Card Purchase/i,
    });
    expect(
      within(reopenedMenu).queryByRole('menuitemradio', {
        name: 'Subscriptions',
      }),
    ).not.toBeInTheDocument();
    expect(renameInput).not.toBeInTheDocument();
  });

  it('steps back to previous page when bulk-deleting all rows on the last page', async () => {
    const user = userEvent.setup();
    const page2Row: TransactionResponse = {
      ...sampleTransactions[0],
      id: 299,
      description: 'Final Page Item',
    };

    vi.mocked(transactionsApi.listTransactions).mockImplementation(
      async (params) => {
        if ((params?.page ?? 0) === 1) {
          return {
            content: [page2Row],
            page: 1,
            size: 20,
            totalElements: 21,
            totalPages: 2,
            first: false,
            last: true,
          };
        }
        return {
          content: sampleTransactions,
          page: 0,
          size: 20,
          totalElements: 21,
          totalPages: 2,
          first: true,
          last: false,
        };
      },
    );
    vi.mocked(transactionsApi.bulkDeleteTransactions).mockResolvedValue({
      affectedCount: 1,
    });

    renderApp();
    await screen.findByText('Cyber Ramen');

    await user.click(screen.getByRole('button', { name: /^Next$/i }));
    await screen.findByText('Final Page Item');

    await user.click(
      screen.getByRole('checkbox', { name: 'Select Final Page Item' }),
    );
    await user.click(
      within(
        screen.getByRole('region', { name: /Bulk transaction actions/i }),
      ).getByRole('button', { name: /^Delete$/i }),
    );
    await user.click(
      within(
        screen.getByRole('dialog', { name: /Delete Selected Transactions/i }),
      ).getByRole('button', { name: /Confirm Delete/i }),
    );

    await waitFor(() => {
      expect(transactionsApi.bulkDeleteTransactions).toHaveBeenCalledWith({
        ids: [299],
      });
      const lastCall = vi
        .mocked(transactionsApi.listTransactions)
        .mock.calls.at(-1)?.[0];
      expect(lastCall?.page).toBe(0);
    });
  });

  it('splits account selection into Account and Account Type, preserves matching type across groups, pre-selects active group, and disables single-type groups', async () => {
    const user = userEvent.setup();
    const mpChecking: AccountResponse = {
      id: 3,
      name: 'Mercado Pago',
      institution: null,
      type: 'CHECKING',
      createdAt: '2026-12-01T10:00:00Z',
      updatedAt: '2026-12-01T10:00:00Z',
    };
    const mpCreditCard: AccountResponse = {
      id: 4,
      name: 'Mercado Pago',
      institution: null,
      type: 'CREDIT_CARD',
      createdAt: '2026-12-01T10:00:00Z',
      updatedAt: '2026-12-01T10:00:00Z',
    };
    const walletChecking: AccountResponse = {
      id: 5,
      name: 'Wallet',
      institution: null,
      type: 'CHECKING',
      createdAt: '2026-12-01T10:00:00Z',
      updatedAt: '2026-12-01T10:00:00Z',
    };

    vi.mocked(accountsApi.listAccounts).mockResolvedValue([
      nubankChecking,
      nubankCreditCard,
      mpChecking,
      mpCreditCard,
      walletChecking,
    ]);

    renderApp();
    await screen.findByText('Cyber Ramen');

    // Open from Mercado Pago group "All" tab -> pre-selects Mercado Pago + Checking (id: 3)
    const mainTablist = screen.getByRole('tablist', { name: /Accounts/i });
    await user.click(
      within(mainTablist).getByRole('tab', { name: /Mercado Pago/i }),
    );
    await user.click(screen.getByRole('button', { name: /^Transaction$/i }));

    const dialog = screen.getByRole('dialog', { name: /Add Transaction/i });
    const accountSelect = within(dialog).getByLabelText(/^Account$/i);
    const typeSelect = within(dialog).getByLabelText(/^Account Type$/i);

    expect(
      within(accountSelect)
        .getAllByRole('option')
        .map((opt) => opt.textContent),
    ).toEqual(['Nubank', 'Mercado Pago', 'Wallet']);
    expect(accountSelect).toHaveValue('mercado pago');
    expect(typeSelect).toHaveValue('3');
    expect(typeSelect).toBeEnabled();

    // Pick Credit Card (id: 4), then switch to Nubank -> preserves Credit Card (id: 2)
    await user.selectOptions(typeSelect, '4');
    await user.selectOptions(accountSelect, 'nubank');
    expect(typeSelect).toHaveValue('2');
    expect(typeSelect).toBeEnabled();

    // Switch to single-type Wallet -> falls back to Checking (id: 5) and disables Account Type
    await user.selectOptions(accountSelect, 'wallet');
    expect(typeSelect).toHaveValue('5');
    expect(typeSelect).toBeDisabled();
  });
});
