import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as accountsApi from '../../api/accounts';
import { ApiError } from '../../api/client';
import type {
  AccountBalanceResponse,
  AccountResponse,
  BalanceSnapshotResponse,
} from '../../api/types';
import { App } from '../../App';

vi.mock('../../api/accounts');

const checkingAccount: AccountResponse = {
  id: 1,
  name: 'Main Checking',
  institution: 'Nubank',
  type: 'CHECKING',
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
};

const savingsAccount: AccountResponse = {
  id: 2,
  name: 'Emergency Fund',
  institution: 'Mercado Pago',
  type: 'SAVINGS',
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
};

const creditCardAccount: AccountResponse = {
  id: 3,
  name: 'Purple Card',
  institution: 'Nubank',
  type: 'CREDIT_CARD',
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
  });

  it('shows onboarding when there are no accounts and creates first account with initial snapshot', async () => {
    const user = userEvent.setup();
    let accounts: AccountResponse[] = [];

    const initialSnapshot: BalanceSnapshotResponse = {
      id: 10,
      accountId: checkingAccount.id,
      balance: 1234.56,
      asOfDate: '2026-12-22',
      source: 'MANUAL',
      createdAt: '2026-12-22T12:00:00Z',
      updatedAt: '2026-12-22T12:00:00Z',
    };

    vi.mocked(accountsApi.listAccounts).mockImplementation(async () => accounts);
    vi.mocked(accountsApi.createAccount).mockImplementation(async () => {
      accounts = [checkingAccount];
      return checkingAccount;
    });
    vi.mocked(accountsApi.upsertManualBalanceSnapshot).mockResolvedValue(
      initialSnapshot,
    );
    vi.mocked(accountsApi.getAccountBalance).mockResolvedValue(
      makeBalance(checkingAccount.id, 1234.56, {
        latestSnapshot: initialSnapshot,
        trackedTotalUpToSnapshot: 1234.56,
        untrackedDifference: 0,
        trackedDeltaAfterSnapshot: 0,
      }),
    );

    renderApp();

    expect(
      await screen.findByRole('heading', { name: /Welcome to EDs Tracker/i }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('tablist', { name: /Accounts/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /\+ Transaction/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Import CSV/i })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: /Create First Account/i }));

    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Account Name/i), 'Main Checking');
    await user.type(within(dialog).getByLabelText(/Institution/i), 'Nubank');
    await user.type(within(dialog).getByLabelText(/Initial Balance/i), '1.234,56');
    await user.click(within(dialog).getByRole('button', { name: /^Create Account$/i }));

    await waitFor(() => {
      expect(accountsApi.createAccount).toHaveBeenCalledWith({
        name: 'Main Checking',
        institution: 'Nubank',
        type: 'CHECKING',
      });
    });

    expect(accountsApi.upsertManualBalanceSnapshot).toHaveBeenCalledWith(
      checkingAccount.id,
      expect.objectContaining({ balance: 1234.56 }),
    );

    const accountRegion = await screen.findByRole('region', {
      name: /Main Checking balance/i,
    });
    const balanceAmounts = await within(accountRegion).findAllByText(/R\$\s*1\.234,56/);
    expect(balanceAmounts.length).toBeGreaterThanOrEqual(1);
    expect(
      within(accountRegion).getByText(/Manual snapshot · 22\/12\/2026/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Main Checking/i })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('keeps the created account selected and warns when the optional initial snapshot fails', async () => {
    const user = userEvent.setup();
    let accounts: AccountResponse[] = [];

    vi.mocked(accountsApi.listAccounts).mockImplementation(async () => accounts);
    vi.mocked(accountsApi.createAccount).mockImplementation(async () => {
      accounts = [checkingAccount];
      return checkingAccount;
    });
    vi.mocked(accountsApi.upsertManualBalanceSnapshot).mockRejectedValue(
      new ApiError({
        status: 500,
        title: 'Internal Server Error',
        detail: 'Snapshot write failed',
      }),
    );
    vi.mocked(accountsApi.getAccountBalance).mockResolvedValue(
      makeBalance(checkingAccount.id, 0),
    );
    vi.mocked(accountsApi.listBalanceSnapshots).mockResolvedValue([]);

    renderApp();

    await user.click(
      await screen.findByRole('button', { name: /Create First Account/i }),
    );

    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Account Name/i), 'Main Checking');
    await user.type(within(dialog).getByLabelText(/Institution/i), 'Nubank');
    await user.type(within(dialog).getByLabelText(/Initial Balance/i), '500,00');
    await user.click(within(dialog).getByRole('button', { name: /^Create Account$/i }));

    const warning = await screen.findByRole('alert');
    expect(warning).toHaveTextContent(/starting balance could not be saved/i);
    expect(warning).toHaveTextContent(/Snapshot write failed/i);
    expect(accountsApi.createAccount).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('tab', { name: /Main Checking/i })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    await user.click(within(warning).getByRole('button', { name: /Set Balance/i }));
    expect(
      await screen.findByRole('dialog', { name: /Balance Snapshots/i }),
    ).toBeInTheDocument();
  });

  it('computes the All Accounts 3-card summary across checking, savings, and credit cards', async () => {
    vi.mocked(accountsApi.listAccounts).mockResolvedValue([
      checkingAccount,
      savingsAccount,
      creditCardAccount,
    ]);
    vi.mocked(accountsApi.getAccountBalance).mockImplementation(async (id) => {
      if (id === checkingAccount.id) return makeBalance(id, 1500.25);
      if (id === savingsAccount.id) return makeBalance(id, 3000.1);
      return makeBalance(id, -800.35);
    });

    renderApp();

    const summary = await screen.findByRole('region', {
      name: /All accounts balance summary/i,
    });

    const cashCard = within(summary)
      .getByText(/Cash \(Checking & Savings\)/i)
      .closest('article')!;
    const cardCard = within(summary)
      .getByText(/^Credit Cards$/i)
      .closest('article')!;
    const netCard = within(summary)
      .getByText(/^Net$/i)
      .closest('article')!;

    expect(await within(cashCard).findByText(/R\$\s*4\.500,35/)).toBeInTheDocument();
    expect(within(cardCard).getByText(/-R\$\s*800,35/)).toBeInTheDocument();
    expect(within(netCard).getByText(/R\$\s*3\.700,00/)).toBeInTheDocument();
  });

  it('displays latestSnapshot badge and non-zero untrackedDifference notice per account', async () => {
    const user = userEvent.setup();

    vi.mocked(accountsApi.listAccounts).mockResolvedValue([
      checkingAccount,
      savingsAccount,
    ]);
    vi.mocked(accountsApi.getAccountBalance).mockImplementation(async (id) => {
      if (id === checkingAccount.id) {
        return makeBalance(id, 2450.0, {
          latestSnapshot: {
            id: 1,
            accountId: id,
            balance: 2300.0,
            asOfDate: '2026-12-15',
            source: 'STATEMENT',
            createdAt: '2026-12-15T10:00:00Z',
            updatedAt: '2026-12-15T10:00:00Z',
          },
          trackedTotalUpToSnapshot: 2100.0,
          untrackedDifference: 200.0,
          trackedDeltaAfterSnapshot: 150.0,
        });
      }
      return makeBalance(id, 1000.0, {
        latestSnapshot: {
          id: 2,
          accountId: id,
          balance: 1000.0,
          asOfDate: '2026-12-10',
          source: 'MANUAL',
          createdAt: '2026-12-10T10:00:00Z',
          updatedAt: '2026-12-10T10:00:00Z',
        },
        trackedTotalUpToSnapshot: 1000.0,
        untrackedDifference: 0,
        trackedDeltaAfterSnapshot: 0,
      });
    });

    renderApp();

    await user.click(await screen.findByRole('tab', { name: /Main Checking/i }));

    const checkingSection = await screen.findByRole('region', {
      name: /Main Checking balance/i,
    });
    expect(await within(checkingSection).findByText(/R\$\s*2\.450,00/)).toBeInTheDocument();
    expect(within(checkingSection).getByText(/Statement snapshot · 15\/12\/2026/i)).toBeInTheDocument();
    const notice = within(checkingSection).getByRole('status');
    expect(notice).toHaveTextContent(/Reconciliation difference/i);
    expect(notice).toHaveTextContent(/R\$\s*200,00/);

    await user.click(screen.getByRole('tab', { name: /Emergency Fund/i }));

    const savingsSection = await screen.findByRole('region', {
      name: /Emergency Fund balance/i,
    });
    expect(await within(savingsSection).findByText(/Manual snapshot · 10\/12\/2026/i)).toBeInTheDocument();
    expect(within(savingsSection).queryByRole('status')).not.toBeInTheDocument();
  });

  it('surfaces 409 Conflict errors on duplicate account and delete-with-transactions, then deletes cleanly', async () => {
    const user = userEvent.setup();
    let accounts: AccountResponse[] = [checkingAccount];

    vi.mocked(accountsApi.listAccounts).mockImplementation(async () => accounts);
    vi.mocked(accountsApi.getAccountBalance).mockResolvedValue(
      makeBalance(checkingAccount.id, 100),
    );
    vi.mocked(accountsApi.createAccount).mockRejectedValue(
      new ApiError({
        status: 409,
        title: 'Conflict',
        detail: 'Account "Main Checking" already exists for Nubank (CHECKING).',
      }),
    );
    vi.mocked(accountsApi.deleteAccount)
      .mockRejectedValueOnce(
        new ApiError({
          status: 409,
          title: 'Conflict',
          detail: 'Cannot delete account with existing transactions.',
        }),
      )
      .mockImplementationOnce(async () => {
        accounts = [];
      });

    renderApp();

    // Duplicate account create conflict
    await user.click(await screen.findByRole('button', { name: /^Account$/i }));
    const createDialog = screen.getByRole('dialog');
    await user.type(within(createDialog).getByLabelText(/Account Name/i), 'Main Checking');
    await user.type(within(createDialog).getByLabelText(/Institution/i), 'Nubank');
    await user.click(within(createDialog).getByRole('button', { name: /^Create Account$/i }));

    expect(await within(createDialog).findByRole('alert')).toHaveTextContent(
      /already exists/i,
    );
    await user.click(within(createDialog).getByRole('button', { name: /Close modal/i }));

    // Delete with transactions conflict, then successful delete
    await user.click(screen.getByRole('tab', { name: /Main Checking/i }));
    await user.click(
      await screen.findByRole('button', { name: /Delete Main Checking/i }),
    );

    const editDialog = screen.getByRole('dialog');
    await user.click(within(editDialog).getByRole('button', { name: /Confirm Delete/i }));
    expect(await within(editDialog).findByRole('alert')).toHaveTextContent(
      /Cannot delete account with existing transactions/i,
    );

    await user.click(within(editDialog).getByRole('button', { name: /Confirm Delete/i }));
    expect(
      await screen.findByRole('heading', { name: /Welcome to EDs Tracker/i }),
    ).toBeInTheDocument();
  });

  it('lists, creates (signed), and deletes balance snapshots while refreshing the account balance', async () => {
    const user = userEvent.setup();
    let snapshots: BalanceSnapshotResponse[] = [
      {
        id: 21,
        accountId: creditCardAccount.id,
        balance: -400.0,
        asOfDate: '2026-12-05',
        source: 'STATEMENT',
        createdAt: '2026-12-05T10:00:00Z',
        updatedAt: '2026-12-05T10:00:00Z',
      },
    ];

    vi.mocked(accountsApi.listAccounts).mockResolvedValue([creditCardAccount]);
    vi.mocked(accountsApi.listBalanceSnapshots).mockImplementation(
      async () => [...snapshots],
    );
    vi.mocked(accountsApi.getAccountBalance).mockImplementation(async () => {
      const latest = [...snapshots].sort((a, b) =>
        b.asOfDate.localeCompare(a.asOfDate),
      )[0];
      return makeBalance(creditCardAccount.id, latest ? latest.balance : 0, {
        latestSnapshot: latest ?? null,
      });
    });
    vi.mocked(accountsApi.upsertManualBalanceSnapshot).mockImplementation(
      async (_accountId, request) => {
        const created: BalanceSnapshotResponse = {
          id: 22,
          accountId: creditCardAccount.id,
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

    await user.click(await screen.findByRole('tab', { name: /Purple Card/i }));
    await user.click(await screen.findByRole('button', { name: /Set Balance/i }));

    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('Statement')).toBeInTheDocument();
    expect(within(dialog).getByText(/-R\$\s*400,00/)).toBeInTheDocument();

    // Create a signed negative manual snapshot
    const dateInput = within(dialog).getByLabelText(/As of Date/i);
    await user.clear(dateInput);
    await user.type(dateInput, '2026-12-20');
    await user.type(within(dialog).getByLabelText(/^Balance$/i), '-750,50');
    await user.click(within(dialog).getByRole('button', { name: /Save Snapshot/i }));

    await waitFor(() => {
      expect(accountsApi.upsertManualBalanceSnapshot).toHaveBeenCalledWith(
        creditCardAccount.id,
        { balance: -750.5, asOfDate: '2026-12-20' },
      );
    });
    expect(await within(dialog).findByText('Manual')).toBeInTheDocument();
    expect(within(dialog).getByText(/-R\$\s*750,50/)).toBeInTheDocument();

    // Delete the manual snapshot with confirmation
    await user.click(
      within(dialog).getByRole('button', {
        name: /Delete snapshot on 20\/12\/2026/i,
      }),
    );
    await user.click(within(dialog).getByRole('button', { name: /^Confirm$/i }));

    await waitFor(() => {
      expect(accountsApi.deleteBalanceSnapshot).toHaveBeenCalledWith(
        creditCardAccount.id,
        22,
      );
    });
    await waitFor(() => {
      expect(within(dialog).queryByText(/-R\$\s*750,50/)).not.toBeInTheDocument();
    });

    await user.click(within(dialog).getByRole('button', { name: /Close modal/i }));

    const cardSection = screen.getByRole('region', { name: /Purple Card balance/i });
    const restoredAmounts = await within(cardSection).findAllByText(/-R\$\s*400,00/);
    expect(restoredAmounts.length).toBeGreaterThanOrEqual(1);
    expect(
      within(cardSection).getByText(/Statement snapshot · 05\/12\/2026/i),
    ).toBeInTheDocument();
  });

  it('edits an account and updates the workspace tab and header', async () => {
    const user = userEvent.setup();
    let currentAccount = checkingAccount;
    const updatedAccount: AccountResponse = {
      ...checkingAccount,
      name: 'Daily Checking',
      institution: 'Inter',
      type: 'SAVINGS',
    };

    vi.mocked(accountsApi.listAccounts).mockImplementation(async () => [
      currentAccount,
    ]);
    vi.mocked(accountsApi.getAccountBalance).mockResolvedValue(
      makeBalance(checkingAccount.id, 900),
    );
    vi.mocked(accountsApi.updateAccount).mockImplementation(async () => {
      currentAccount = updatedAccount;
      return updatedAccount;
    });

    renderApp();

    await user.click(await screen.findByRole('tab', { name: /Main Checking/i }));
    await user.click(
      await screen.findByRole('button', { name: /Edit Main Checking/i }),
    );

    const dialog = screen.getByRole('dialog', { name: /Edit Account/i });
    const nameInput = within(dialog).getByLabelText(/Account Name/i);
    const institutionInput = within(dialog).getByLabelText(/Institution/i);
    const typeSelect = within(dialog).getByLabelText(/Account Type/i);

    await user.clear(nameInput);
    await user.type(nameInput, 'Daily Checking');
    await user.clear(institutionInput);
    await user.type(institutionInput, 'Inter');
    await user.selectOptions(typeSelect, 'SAVINGS');
    await user.click(within(dialog).getByRole('button', { name: /Save Changes/i }));

    await waitFor(() => {
      expect(accountsApi.updateAccount).toHaveBeenCalledWith(checkingAccount.id, {
        name: 'Daily Checking',
        institution: 'Inter',
        type: 'SAVINGS',
      });
    });

    expect(
      await screen.findByRole('tab', { name: /Daily Checking/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: /Daily Checking balance/i }),
    ).toBeInTheDocument();
  });

  it('handles partial and total balance failures on All Accounts without misleading zeros', async () => {
    vi.mocked(accountsApi.listAccounts).mockResolvedValue([
      checkingAccount,
      creditCardAccount,
    ]);
    vi.mocked(accountsApi.getAccountBalance).mockImplementation(async (id) => {
      if (id === checkingAccount.id) {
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
