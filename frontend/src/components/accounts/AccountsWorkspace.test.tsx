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
  BalanceSnapshotResponse,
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

function makeBalance(
  accountId: number,
  estimatedCurrentBalance: number,
  overrides: Partial<AccountBalanceResponse> = {},
): AccountBalanceResponse {
  return {
    accountId,
    latestSnapshot: null,
    trackedTotalUpToSnapshot: null,
    untrackedDifference: null,
    trackedDeltaAfterSnapshot: null,
    estimatedCurrentBalance,
    ...overrides,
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

describe('AccountsWorkspace', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(categoriesApi.listCategories).mockResolvedValue([]);
    vi.mocked(transactionsApi.listTransactions).mockResolvedValue({
      content: [],
      page: 0,
      size: 20,
      totalElements: 0,
      totalPages: 0,
      first: true,
      last: true,
    });
    vi.mocked(transactionsApi.getTransactionSummary).mockResolvedValue({
      totalIncome: 0,
      totalExpenses: 0,
      totalRefunds: 0,
      netSpending: 0,
      netCashFlow: 0,
      transactionCount: 0,
    });
  });

  it('shows only branding and Categories in header and creates multiple account types with optional per-type balances', async () => {
    const user = userEvent.setup();
    let accounts: AccountResponse[] = [];

    const checkingSnapshot: BalanceSnapshotResponse = {
      id: 10,
      accountId: nubankChecking.id,
      balance: 1500.5,
      asOfDate: '2026-12-22',
      source: 'MANUAL',
      createdAt: '2026-12-22T12:00:00Z',
      updatedAt: '2026-12-22T12:00:00Z',
    };
    const cardSnapshot: BalanceSnapshotResponse = {
      id: 11,
      accountId: nubankCreditCard.id,
      balance: -400.25,
      asOfDate: '2026-12-22',
      source: 'MANUAL',
      createdAt: '2026-12-22T12:00:00Z',
      updatedAt: '2026-12-22T12:00:00Z',
    };

    vi.mocked(accountsApi.listAccounts).mockImplementation(async () => accounts);
    vi.mocked(accountsApi.createAccount).mockImplementation(async (request) => {
      const created =
        request.type === 'CHECKING'
          ? { ...nubankChecking, name: request.name }
          : { ...nubankCreditCard, name: request.name };
      accounts = [...accounts, created];
      return created;
    });
    vi.mocked(accountsApi.upsertManualBalanceSnapshot).mockImplementation(
      async (accountId) =>
        accountId === nubankChecking.id ? checkingSnapshot : cardSnapshot,
    );
    vi.mocked(accountsApi.getAccountBalance).mockImplementation(async (id) => {
      if (id === nubankChecking.id) {
        return makeBalance(id, 1500.5, { latestSnapshot: checkingSnapshot });
      }
      return makeBalance(id, -400.25, { latestSnapshot: cardSnapshot });
    });

    renderApp();

    const header = screen.getByRole('banner');
    expect(within(header).getByRole('button', { name: /Categories/i })).toBeInTheDocument();
    expect(within(header).queryByRole('button', { name: /Account/i })).not.toBeInTheDocument();
    expect(within(header).queryByRole('button', { name: /Transaction/i })).not.toBeInTheDocument();
    expect(within(header).queryByRole('button', { name: /Import CSV/i })).not.toBeInTheDocument();

    expect(
      await screen.findByRole('heading', { name: /Welcome to EDs Tracker/i }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('tablist', { name: /Accounts/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Create First Account/i }));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).queryByLabelText(/Institution/i)).not.toBeInTheDocument();

    const checkingCheckbox = within(dialog).getByRole('checkbox', { name: /Checking/i });
    const savingsCheckbox = within(dialog).getByRole('checkbox', { name: /Savings/i });
    const cardCheckbox = within(dialog).getByRole('checkbox', { name: /Credit Card/i });

    expect(checkingCheckbox).toBeChecked();
    expect(savingsCheckbox).not.toBeChecked();
    expect(cardCheckbox).not.toBeChecked();
    expect(
      within(dialog).getByLabelText(/Checking Initial Balance/i),
    ).toBeInTheDocument();
    expect(
      within(dialog).queryByLabelText(/Credit Card Initial Balance/i),
    ).not.toBeInTheDocument();

    await user.type(within(dialog).getByLabelText(/Account Name/i), 'Nubank');
    await user.type(
      within(dialog).getByLabelText(/Checking Initial Balance/i),
      '1.500,50',
    );
    await user.click(cardCheckbox);
    expect(
      within(dialog).getByLabelText(/Credit Card Initial Balance/i),
    ).toBeInTheDocument();
    await user.type(
      within(dialog).getByLabelText(/Credit Card Initial Balance/i),
      '-400,25',
    );

    await user.click(
      within(dialog).getByRole('button', { name: /Create 2 Accounts/i }),
    );

    await waitFor(() => {
      expect(accountsApi.createAccount).toHaveBeenCalledTimes(2);
    });
    expect(accountsApi.createAccount).toHaveBeenNthCalledWith(1, {
      name: 'Nubank',
      institution: null,
      type: 'CHECKING',
    });
    expect(accountsApi.createAccount).toHaveBeenNthCalledWith(2, {
      name: 'Nubank',
      institution: null,
      type: 'CREDIT_CARD',
    });
    expect(accountsApi.upsertManualBalanceSnapshot).toHaveBeenCalledWith(
      nubankChecking.id,
      expect.objectContaining({ balance: 1500.5 }),
    );
    expect(accountsApi.upsertManualBalanceSnapshot).toHaveBeenCalledWith(
      nubankCreditCard.id,
      expect.objectContaining({ balance: -400.25 }),
    );

    // Lands on the grouped "All" view with 3-card summary and subtitle under Net
    const groupSummary = await screen.findByRole('region', {
      name: /Nubank balance summary/i,
    });
    expect(
      await within(groupSummary).findByText(/R\$\s*1\.500,50/),
    ).toBeInTheDocument();
    expect(within(groupSummary).getByText(/-R\$\s*400,25/)).toBeInTheDocument();
    const netCard = within(groupSummary)
      .getByText(/^Net$/i)
      .closest('article')!;
    expect(within(netCard).getByText(/R\$\s*1\.100,25/)).toBeInTheDocument();
    expect(
      within(netCard).getByText(/After credit card balance/i),
    ).toBeInTheDocument();

    const transactionsRegion = screen.getByRole('region', {
      name: /Transactions workspace/i,
    });
    expect(
      within(transactionsRegion).getByRole('button', { name: /^Transaction$/i }),
    ).toBeDisabled();
    expect(
      within(transactionsRegion).getByRole('button', { name: /^Import CSV$/i }),
    ).toBeDisabled();
  });

  it('keeps the created account selected and warns with Balance Details trigger when the optional initial snapshot fails', async () => {
    const user = userEvent.setup();
    let accounts: AccountResponse[] = [];

    vi.mocked(accountsApi.listAccounts).mockImplementation(async () => accounts);
    vi.mocked(accountsApi.createAccount).mockImplementation(async () => {
      accounts = [nubankChecking];
      return nubankChecking;
    });
    vi.mocked(accountsApi.upsertManualBalanceSnapshot).mockRejectedValue(
      new ApiError({
        status: 500,
        title: 'Internal Server Error',
        detail: 'Snapshot write failed',
      }),
    );
    vi.mocked(accountsApi.getAccountBalance).mockResolvedValue(
      makeBalance(nubankChecking.id, 0),
    );
    vi.mocked(accountsApi.listBalanceSnapshots).mockResolvedValue([]);

    renderApp();

    await user.click(
      await screen.findByRole('button', { name: /Create First Account/i }),
    );

    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Account Name/i), 'Nubank');
    await user.type(
      within(dialog).getByLabelText(/Checking Initial Balance/i),
      '500,00',
    );
    await user.click(
      within(dialog).getByRole('button', { name: /^Create Account$/i }),
    );

    const warning = await screen.findByRole('alert');
    expect(warning).toHaveTextContent(/starting balance could not be saved/i);
    expect(warning).toHaveTextContent(/Snapshot write failed/i);
    expect(accountsApi.createAccount).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('tab', { name: /^Nubank$/i })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    await user.click(
      within(warning).getByRole('button', { name: /Balance Details/i }),
    );
    expect(
      await screen.findByRole('dialog', {
        name: /Balance Details — Nubank \(Checking\)/i,
      }),
    ).toBeInTheDocument();
  });

  it('preserves created accounts and prevents duplicate retry on partial multi-type creation failure', async () => {
    const user = userEvent.setup();
    let accounts: AccountResponse[] = [];

    vi.mocked(accountsApi.listAccounts).mockImplementation(async () => accounts);
    vi.mocked(accountsApi.createAccount).mockImplementation(async (request) => {
      if (request.type === 'CHECKING') {
        accounts = [nubankChecking];
        return nubankChecking;
      }
      throw new ApiError({
        status: 409,
        title: 'Conflict',
        detail: 'Credit card already exists.',
      });
    });
    vi.mocked(accountsApi.getAccountBalance).mockResolvedValue(
      makeBalance(nubankChecking.id, 0),
    );

    renderApp();

    await user.click(
      await screen.findByRole('button', { name: /Create First Account/i }),
    );
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Account Name/i), 'Nubank');
    await user.click(
      within(dialog).getByRole('checkbox', { name: /Credit Card/i }),
    );
    await user.click(
      within(dialog).getByRole('button', { name: /Create 2 Accounts/i }),
    );

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent(/Created 1 account, but failed for:/i);
    expect(alert).toHaveTextContent(/Credit Card: Credit card already exists\./i);

    const checkingCheckbox = within(dialog).getByRole('checkbox', {
      name: /Checking/i,
    });
    expect(checkingCheckbox).toBeDisabled();
    expect(checkingCheckbox).not.toBeChecked();
    expect(within(dialog).getByText('Created')).toBeInTheDocument();
    expect(
      within(dialog).getByRole('checkbox', { name: /Credit Card/i }),
    ).toBeChecked();

    // Changing Account Name re-enables Checking so a different group can use it
    const nameInput = within(dialog).getByLabelText(/Account Name/i);
    await user.clear(nameInput);
    await user.type(nameInput, 'Inter');
    expect(checkingCheckbox).not.toBeDisabled();
    expect(within(dialog).queryByText('Created')).not.toBeInTheDocument();

    // Switching back to the original name locks Checking again
    await user.clear(nameInput);
    await user.type(nameInput, 'nubank');
    expect(checkingCheckbox).toBeDisabled();
    expect(within(dialog).getByText('Created')).toBeInTheDocument();
  });

  it('navigates 2-level grouped tabs (All Accounts -> group All -> type sub-tab -> + Type)', async () => {
    const user = userEvent.setup();
    let accounts: AccountResponse[] = [
      nubankChecking,
      nubankCreditCard,
      mercadoPagoSavings,
    ];
    const nubankSavings: AccountResponse = {
      id: 4,
      name: 'Nubank',
      institution: null,
      type: 'SAVINGS',
      createdAt: '2026-12-01T10:00:00Z',
      updatedAt: '2026-12-01T10:00:00Z',
    };

    vi.mocked(accountsApi.listAccounts).mockImplementation(async () => accounts);
    vi.mocked(accountsApi.createAccount).mockImplementation(async () => {
      accounts = [...accounts, nubankSavings];
      return nubankSavings;
    });
    vi.mocked(accountsApi.getAccountBalance).mockImplementation(async (id) => {
      if (id === nubankChecking.id) return makeBalance(id, 1500.25);
      if (id === nubankCreditCard.id) return makeBalance(id, -800.35);
      if (id === nubankSavings.id) return makeBalance(id, 0);
      return makeBalance(id, 3000.1);
    });

    renderApp();

    // Top row has + Account button beside the tablist
    const header = screen.getByRole('banner');
    expect(
      within(header).queryByRole('button', { name: /^Account$/i }),
    ).not.toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: /^Account$/i }),
    ).toBeInTheDocument();

    // All Accounts 3-card summary
    const allSummary = await screen.findByRole('region', {
      name: /All accounts balance summary/i,
    });
    const allCashCard = within(allSummary)
      .getByText(/Cash \(Checking & Savings\)/i)
      .closest('article')!;
    const allCardCard = within(allSummary)
      .getByText(/^Credit Cards$/i)
      .closest('article')!;
    const allNetCard = within(allSummary)
      .getByText(/^Net$/i)
      .closest('article')!;

    expect(
      await within(allCashCard).findByText(/R\$\s*4\.500,35/),
    ).toBeInTheDocument();
    expect(within(allCardCard).getByText(/-R\$\s*800,35/)).toBeInTheDocument();
    expect(within(allNetCard).getByText(/R\$\s*3\.700,00/)).toBeInTheDocument();
    expect(
      within(allNetCard).getByText(/After credit card balance/i),
    ).toBeInTheDocument();

    // Grouped case-insensitively: Nubank (2) + Mercado Pago
    const mainTablist = screen.getByRole('tablist', { name: /Accounts/i });
    expect(within(mainTablist).getAllByRole('tab')).toHaveLength(3);

    await user.click(within(mainTablist).getByRole('tab', { name: /Nubank/i }));

    // Scoped group "All" summary
    const groupSummary = await screen.findByRole('region', {
      name: /Nubank balance summary/i,
    });
    const groupNetCard = within(groupSummary)
      .getByText(/^Net$/i)
      .closest('article')!;
    expect(
      await within(groupNetCard).findByText(/R\$\s*699,90/),
    ).toBeInTheDocument();
    expect(
      within(groupNetCard).getByText(/After credit card balance/i),
    ).toBeInTheDocument();

    const subTablist = screen.getByRole('tablist', {
      name: /Nubank account types/i,
    });
    expect(
      within(subTablist).getByRole('tab', { name: /^All$/i }),
    ).toHaveAttribute('aria-selected', 'true');

    // Switch to Checking sub-tab
    await user.click(
      within(subTablist).getByRole('tab', { name: /Checking/i }),
    );
    expect(
      await screen.findByRole('region', { name: /Nubank balance/i }),
    ).toBeInTheDocument();

    // Open + Type modal prefilled with group name and existing types disabled
    await user.click(
      within(subTablist.parentElement!).getByRole('button', {
        name: /^Type$/i,
      }),
    );
    const addTypeDialog = await screen.findByRole('dialog', {
      name: /Add Account Type/i,
    });
    expect(within(addTypeDialog).getByLabelText(/Account Name/i)).toHaveValue(
      'Nubank',
    );
    expect(
      within(addTypeDialog).getByRole('checkbox', { name: /Checking/i }),
    ).toBeDisabled();
    expect(
      within(addTypeDialog).getByRole('checkbox', { name: /Credit Card/i }),
    ).toBeDisabled();
    const savingsCheckbox = within(addTypeDialog).getByRole('checkbox', {
      name: /Savings/i,
    });
    expect(savingsCheckbox).not.toBeDisabled();
    expect(savingsCheckbox).not.toBeChecked();

    await user.click(savingsCheckbox);
    await user.click(
      within(addTypeDialog).getByRole('button', { name: /^Create Account$/i }),
    );
    await waitFor(() => {
      expect(accountsApi.createAccount).toHaveBeenCalledWith({
        name: 'Nubank',
        institution: null,
        type: 'SAVINGS',
      });
    });
    expect(
      await within(
        screen.getByRole('tablist', { name: /Nubank account types/i }),
      ).findByRole('tab', { name: /Savings/i }),
    ).toBeInTheDocument();
  });

  it('removes the permanent yellow warning banner from BalanceHeader and shows neutral Balance Breakdown in BalanceSnapshotModal', async () => {
    const user = userEvent.setup();

    const statementSnapshot: BalanceSnapshotResponse = {
      id: 1,
      accountId: mercadoPagoSavings.id,
      balance: 2300.0,
      asOfDate: '2026-12-15',
      source: 'STATEMENT',
      createdAt: '2026-12-15T10:00:00Z',
      updatedAt: '2026-12-15T10:00:00Z',
    };

    vi.mocked(accountsApi.listAccounts).mockResolvedValue([mercadoPagoSavings]);
    vi.mocked(accountsApi.listBalanceSnapshots).mockResolvedValue([
      statementSnapshot,
    ]);
    vi.mocked(accountsApi.getAccountBalance).mockResolvedValue(
      makeBalance(mercadoPagoSavings.id, 2450.0, {
        latestSnapshot: statementSnapshot,
        trackedTotalUpToSnapshot: 2100.0,
        untrackedDifference: 200.0,
        trackedDeltaAfterSnapshot: 150.0,
      }),
    );

    renderApp();

    await user.click(
      await screen.findByRole('tab', { name: /Mercado Pago/i }),
    );

    const accountSection = await screen.findByRole('region', {
      name: /Mercado Pago balance/i,
    });
    expect(
      await within(accountSection).findByText(/R\$\s*2\.450,00/),
    ).toBeInTheDocument();
    expect(
      within(accountSection).getByText(/Statement snapshot · 15\/12\/2026/i),
    ).toBeInTheDocument();

    // Institution badge is hidden in single-account header
    expect(
      within(accountSection).queryByText(/^Mercado Pago$/i),
    ).toBeInTheDocument(); // heading only
    expect(
      within(accountSection).getAllByText('Mercado Pago'),
    ).toHaveLength(1);

    // No permanent yellow reconciliation warning banner
    expect(within(accountSection).queryByRole('status')).not.toBeInTheDocument();
    expect(
      within(accountSection).queryByText(/Reconciliation difference/i),
    ).not.toBeInTheDocument();

    // Click snapshot pill to open Balance Details modal
    await user.click(
      within(accountSection).getByRole('button', {
        name: /Statement snapshot · 15\/12\/2026/i,
      }),
    );

    const dialog = await screen.findByRole('dialog', {
      name: /Balance Details — Mercado Pago \(Savings\)/i,
    });
    const breakdown = within(dialog).getByRole('region', {
      name: /Balance breakdown/i,
    });

    expect(
      within(breakdown).getByText(/Estimated Current Balance/i),
    ).toBeInTheDocument();
    expect(within(breakdown).getByText(/R\$\s*2\.450,00/)).toBeInTheDocument();
    expect(within(breakdown).getByText(/Latest Snapshot/i)).toBeInTheDocument();
    expect(within(breakdown).getByText(/R\$\s*2\.300,00/)).toBeInTheDocument();
    expect(
      within(breakdown).getByText(/Tracked Transactions up to Snapshot/i),
    ).toBeInTheDocument();
    expect(within(breakdown).getByText(/R\$\s*2\.100,00/)).toBeInTheDocument();
    expect(
      within(breakdown).getByText(/Opening \/ Untracked Difference/i),
    ).toBeInTheDocument();
    expect(within(breakdown).getByText(/R\$\s*200,00/)).toBeInTheDocument();
    expect(
      within(breakdown).getByText(/Delta Since Snapshot/i),
    ).toBeInTheDocument();
    expect(within(breakdown).getByText(/\+R\$\s*150,00/)).toBeInTheDocument();
  });

  it('edits an account while preserving its existing institution and handles 409 Conflict and delete', async () => {
    const user = userEvent.setup();
    let currentAccount: AccountResponse = mercadoPagoSavings;
    const updatedAccount: AccountResponse = {
      ...mercadoPagoSavings,
      name: 'MP Reserve',
      type: 'CHECKING',
    };

    vi.mocked(accountsApi.listAccounts).mockImplementation(async () => [
      currentAccount,
    ]);
    vi.mocked(accountsApi.getAccountBalance).mockResolvedValue(
      makeBalance(mercadoPagoSavings.id, 900),
    );
    vi.mocked(accountsApi.updateAccount).mockImplementation(async () => {
      currentAccount = updatedAccount;
      return updatedAccount;
    });
    vi.mocked(accountsApi.deleteAccount)
      .mockRejectedValueOnce(
        new ApiError({
          status: 409,
          title: 'Conflict',
          detail: 'Cannot delete account with existing transactions.',
        }),
      )
      .mockImplementationOnce(async () => {
        return;
      });

    renderApp();

    await user.click(
      await screen.findByRole('tab', { name: /Mercado Pago/i }),
    );
    await user.click(
      await screen.findByRole('button', { name: /Edit Mercado Pago/i }),
    );

    const editDialog = screen.getByRole('dialog', { name: /Edit Account/i });
    expect(
      within(editDialog).queryByLabelText(/Institution/i),
    ).not.toBeInTheDocument();

    const nameInput = within(editDialog).getByLabelText(/Account Name/i);
    const typeSelect = within(editDialog).getByLabelText(/Account Type/i);
    await user.clear(nameInput);
    await user.type(nameInput, 'MP Reserve');
    await user.selectOptions(typeSelect, 'CHECKING');
    await user.click(
      within(editDialog).getByRole('button', { name: /Save Changes/i }),
    );

    await waitFor(() => {
      expect(accountsApi.updateAccount).toHaveBeenCalledWith(
        mercadoPagoSavings.id,
        {
          name: 'MP Reserve',
          institution: 'Mercado Pago',
          type: 'CHECKING',
        },
      );
    });

    expect(
      await screen.findByRole('region', { name: /MP Reserve balance/i }),
    ).toBeInTheDocument();

    // Delete conflict then confirm success
    await user.click(
      screen.getByRole('button', { name: /Delete MP Reserve/i }),
    );
    const deleteDialog = screen.getByRole('dialog');
    await user.click(
      within(deleteDialog).getByRole('button', { name: /Confirm Delete/i }),
    );
    expect(await within(deleteDialog).findByRole('alert')).toHaveTextContent(
      /Cannot delete account with existing transactions/i,
    );

    vi.mocked(accountsApi.listAccounts).mockResolvedValue([]);
    await user.click(
      within(deleteDialog).getByRole('button', { name: /Confirm Delete/i }),
    );
    expect(
      await screen.findByRole('heading', { name: /Welcome to EDs Tracker/i }),
    ).toBeInTheDocument();
  });

  it('lists, creates (signed), and deletes balance snapshots from Balance Details modal', async () => {
    const user = userEvent.setup();
    let snapshots: BalanceSnapshotResponse[] = [
      {
        id: 21,
        accountId: nubankCreditCard.id,
        balance: -400.0,
        asOfDate: '2026-12-05',
        source: 'STATEMENT',
        createdAt: '2026-12-05T10:00:00Z',
        updatedAt: '2026-12-05T10:00:00Z',
      },
    ];

    vi.mocked(accountsApi.listAccounts).mockResolvedValue([nubankCreditCard]);
    vi.mocked(accountsApi.listBalanceSnapshots).mockImplementation(
      async () => [...snapshots],
    );
    vi.mocked(accountsApi.getAccountBalance).mockImplementation(async () => {
      const latest = [...snapshots].sort((a, b) =>
        b.asOfDate.localeCompare(a.asOfDate),
      )[0];
      return makeBalance(nubankCreditCard.id, latest ? latest.balance : 0, {
        latestSnapshot: latest ?? null,
      });
    });
    vi.mocked(accountsApi.upsertManualBalanceSnapshot).mockImplementation(
      async (_accountId, request) => {
        const created: BalanceSnapshotResponse = {
          id: 22,
          accountId: nubankCreditCard.id,
          balance: request.balance,
          asOfDate: request.asOfDate,
          source: 'MANUAL',
          createdAt: '2026-12-20T10:00:00Z',
          updatedAt: '2026-12-20T10:00:00Z',
        };
        snapshots = [created, ...snapshots];
        return created;
      },
    );
    vi.mocked(accountsApi.deleteBalanceSnapshot).mockImplementation(
      async (_accountId, snapshotId) => {
        snapshots = snapshots.filter((item) => item.id !== snapshotId);
      },
    );

    renderApp();

    await user.click(await screen.findByRole('tab', { name: /nubank/i }));
    await user.click(
      await screen.findByRole('button', { name: /Balance Details/i }),
    );

    const dialog = await screen.findByRole('dialog');
    const snapshotsList = await within(dialog).findByRole('list');
    expect(within(snapshotsList).getByText('Statement')).toBeInTheDocument();

    const dateInput = within(dialog).getByLabelText(/As of Date/i);
    await user.clear(dateInput);
    await user.type(dateInput, '2026-12-20');
    await user.type(within(dialog).getByLabelText(/^Balance$/i), '-750,50');
    await user.click(
      within(dialog).getByRole('button', { name: /Save Snapshot/i }),
    );

    await waitFor(() => {
      expect(accountsApi.upsertManualBalanceSnapshot).toHaveBeenCalledWith(
        nubankCreditCard.id,
        { balance: -750.5, asOfDate: '2026-12-20' },
      );
    });
    expect(await within(snapshotsList).findByText('Manual')).toBeInTheDocument();

    await user.click(
      within(dialog).getByRole('button', {
        name: /Delete snapshot on 20\/12\/2026/i,
      }),
    );
    await user.click(within(dialog).getByRole('button', { name: /^Confirm$/i }));

    await waitFor(() => {
      expect(accountsApi.deleteBalanceSnapshot).toHaveBeenCalledWith(
        nubankCreditCard.id,
        22,
      );
    });
    await waitFor(() => {
      expect(
        within(dialog).queryByText(/-R\$\s*750,50/),
      ).not.toBeInTheDocument();
    });

    await user.click(
      within(dialog).getByRole('button', { name: /Close modal/i }),
    );
    const cardSection = screen.getByRole('region', { name: /nubank balance/i });
    expect(
      within(cardSection).getByText(/Statement snapshot · 05\/12\/2026/i),
    ).toBeInTheDocument();
  });

  it('handles partial and total balance failures on All Accounts without misleading zeros', async () => {
    vi.mocked(accountsApi.listAccounts).mockResolvedValue([
      nubankChecking,
      nubankCreditCard,
    ]);
    vi.mocked(accountsApi.getAccountBalance).mockImplementation(async (id) => {
      if (id === nubankChecking.id) {
        return makeBalance(id, 1200);
      }
      throw new ApiError({
        status: 500,
        title: 'Internal Server Error',
        detail: 'Balance unavailable',
      });
    });

    const partialView = renderApp();
    const partialSummary = await screen.findByRole('region', {
      name: /All accounts balance summary/i,
    });
    expect(await within(partialSummary).findByRole('alert')).toHaveTextContent(
      /Unable to load balances for 1 account\. Showing available totals\./i,
    );
    const cashCard = within(partialSummary)
      .getByText(/Cash \(Checking & Savings\)/i)
      .closest('article')!;
    expect(within(cashCard).getByText(/R\$\s*1\.200,00/)).toBeInTheDocument();
    partialView.unmount();

    vi.mocked(accountsApi.getAccountBalance).mockRejectedValue(
      new ApiError({
        status: 500,
        title: 'Internal Server Error',
        detail: 'Backend offline',
      }),
    );

    renderApp();
    const failedSummary = await screen.findByRole('region', {
      name: /All accounts balance summary/i,
    });
    expect(await within(failedSummary).findByRole('alert')).toHaveTextContent(
      /Unable to load account balances\. Please try again\./i,
    );
    expect(within(failedSummary).getAllByText('—')).toHaveLength(3);
    expect(within(failedSummary).queryByText(/R\$\s*0,00/)).not.toBeInTheDocument();
  });
});
