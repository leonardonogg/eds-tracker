import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as accountsApi from '../../api/accounts';
import * as categoriesApi from '../../api/categories';
import { ApiError } from '../../api/client';
import * as importsApi from '../../api/imports';
import * as transactionsApi from '../../api/transactions';
import type {
  AccountBalanceResponse,
  AccountResponse,
  ImportResponse,
  TransactionSummaryResponse,
} from '../../api/types';
import { App } from '../../App';
import { queryKeys } from '../../lib/queryKeys';

vi.mock('../../api/accounts');
vi.mock('../../api/categories');
vi.mock('../../api/imports');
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
  institution: null,
  type: 'SAVINGS',
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
};

const emptySummary: TransactionSummaryResponse = {
  totalIncome: 0,
  totalExpenses: 0,
  totalRefunds: 0,
  netSpending: 0,
  netCashFlow: 0,
  transactionCount: 0,
};

function makeBalance(
  accountId: number,
  estimatedCurrentBalance = 1200,
): AccountBalanceResponse {
  return {
    accountId,
    latestSnapshot: null,
    trackedTotalUpToSnapshot: null,
    untrackedDifference: null,
    trackedDeltaAfterSnapshot: null,
    estimatedCurrentBalance,
  };
}

function renderApp() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

  const view = render(
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>,
  );

  return { ...view, queryClient, invalidateSpy };
}

function createCsvFile(
  name = 'statement.csv',
  content = 'Data,Valor,Identificador,Descrição\n01/12/2026,-10.00,id-1,Cafe',
): File {
  return new File([content], name, { type: 'text/csv' });
}

describe('ImportModal', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(accountsApi.listAccounts).mockResolvedValue([
      nubankChecking,
      nubankCreditCard,
      mercadoPagoSavings,
    ]);
    vi.mocked(accountsApi.getAccountBalance).mockImplementation(async (id) =>
      makeBalance(id, id === 1 ? 1200 : 500),
    );
    vi.mocked(accountsApi.upsertBalanceSnapshot).mockResolvedValue({
      id: 99,
      accountId: 1,
      balance: 1850.75,
      asOfDate: '2026-12-10',
      source: 'STATEMENT',
      createdAt: '2026-12-10T10:00:00Z',
      updatedAt: '2026-12-10T10:00:00Z',
    });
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
    vi.mocked(transactionsApi.getTransactionSummary).mockResolvedValue(
      emptySummary,
    );
  });

  it('requires selecting account and type on All Accounts, pre-selects group on group All, and pre-selects exact account on single-account tab', async () => {
    const user = userEvent.setup();
    renderApp();

    // 1. All Accounts view -> both Account and Account Type unselected
    const importBtn = await screen.findByRole('button', {
      name: /^Import CSV$/i,
    });
    await user.click(importBtn);

    let dialog = screen.getByRole('dialog', { name: /Import CSV Statement/i });
    expect(
      within(dialog).getByRole('combobox', { name: /^Account$/i }),
    ).toHaveValue('');
    expect(
      within(dialog).getByRole('combobox', { name: /^Account Type$/i }),
    ).toBeDisabled();

    // Submitting without selection shows validation error
    await user.click(
      within(dialog).getByRole('button', { name: /Import Statement/i }),
    );
    expect(
      within(dialog).getByText(/Select an account and account type\./i),
    ).toBeInTheDocument();
    expect(importsApi.importStatement).not.toHaveBeenCalled();

    // Guidance updates per selected account type
    await user.selectOptions(
      within(dialog).getByRole('combobox', { name: /^Account$/i }),
      'nubank',
    );
    expect(
      within(dialog).getByRole('combobox', { name: /^Account Type$/i }),
    ).toHaveValue('');
    await user.selectOptions(
      within(dialog).getByRole('combobox', { name: /^Account Type$/i }),
      String(nubankChecking.id),
    );
    expect(
      within(dialog).getByText(/Nubank Checking CSV/i),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(/Mercado Pago Checking CSV/i),
    ).toBeInTheDocument();

    await user.selectOptions(
      within(dialog).getByRole('combobox', { name: /^Account Type$/i }),
      String(nubankCreditCard.id),
    );
    expect(
      within(dialog).getByText(/Nubank Credit Card CSV/i),
    ).toBeInTheDocument();

    // Single-type group auto-selects and shows SAVINGS warning
    await user.selectOptions(
      within(dialog).getByRole('combobox', { name: /^Account$/i }),
      'mercado pago',
    );
    expect(
      within(dialog).getByRole('combobox', { name: /^Account Type$/i }),
    ).toHaveValue(String(mercadoPagoSavings.id));
    expect(
      within(dialog).getByRole('combobox', { name: /^Account Type$/i }),
    ).toBeDisabled();
    expect(
      within(dialog).getByText(
        /No dedicated CSV parser is currently available for savings accounts/i,
      ),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: /Cancel/i }));

    // 2. Group "All" tab -> group pre-selected, type unselected
    const mainTablist = screen.getByRole('tablist', { name: /Accounts/i });
    await user.click(within(mainTablist).getByRole('tab', { name: /Nubank/i }));
    await user.click(
      screen.getByRole('button', { name: /^Import CSV$/i }),
    );
    dialog = screen.getByRole('dialog', { name: /Import CSV Statement/i });
    expect(
      within(dialog).getByRole('combobox', { name: /^Account$/i }),
    ).toHaveValue('nubank');
    expect(
      within(dialog).getByRole('combobox', { name: /^Account Type$/i }),
    ).toHaveValue('');
    expect(
      within(dialog).getByRole('combobox', { name: /^Account Type$/i }),
    ).toBeEnabled();
    await user.click(within(dialog).getByRole('button', { name: /Cancel/i }));

    // 3. Single-account tab -> both pre-selected
    const subTablist = screen.getByRole('tablist', {
      name: /Nubank account types/i,
    });
    await user.click(
      within(subTablist).getByRole('tab', { name: /Checking/i }),
    );
    await user.click(
      screen.getByRole('button', { name: /^Import CSV$/i }),
    );
    dialog = screen.getByRole('dialog', { name: /Import CSV Statement/i });
    expect(
      within(dialog).getByRole('combobox', { name: /^Account$/i }),
    ).toHaveValue('nubank');
    expect(
      within(dialog).getByRole('combobox', { name: /^Account Type$/i }),
    ).toHaveValue(String(nubankChecking.id));
  });

  it('rejects non-csv, empty, and oversized (>5MB) files client-side before uploading', async () => {
    const user = userEvent.setup({ applyAccept: false });
    renderApp();

    const mainTablist = await screen.findByRole('tablist', {
      name: /Accounts/i,
    });
    await user.click(within(mainTablist).getByRole('tab', { name: /Nubank/i }));
    const subTablist = screen.getByRole('tablist', {
      name: /Nubank account types/i,
    });
    await user.click(
      within(subTablist).getByRole('tab', { name: /Checking/i }),
    );
    await user.click(screen.getByRole('button', { name: /^Import CSV$/i }));

    const dialog = screen.getByRole('dialog', { name: /Import CSV Statement/i });
    const fileInput = dialog.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;

    // Non-CSV file
    const pdfFile = new File(['%PDF-1.7'], 'statement.pdf', {
      type: 'application/pdf',
    });
    await user.upload(fileInput, pdfFile);
    expect(
      await within(dialog).findByText(/Only \.csv statement files are supported\./i),
    ).toBeInTheDocument();
    expect(importsApi.importStatement).not.toHaveBeenCalled();

    // Empty CSV file
    const emptyFile = new File([], 'empty.csv', { type: 'text/csv' });
    await user.upload(fileInput, emptyFile);
    expect(
      await within(dialog).findByText(/The selected CSV file is empty\./i),
    ).toBeInTheDocument();
    expect(importsApi.importStatement).not.toHaveBeenCalled();

    // Oversized (> 5MB) file via dropzone
    const oversizedFile = new File(['a'], 'huge.csv', { type: 'text/csv' });
    Object.defineProperty(oversizedFile, 'size', {
      value: 5 * 1024 * 1024 + 1,
    });
    const dropzone = within(dialog).getByTestId('csv-dropzone');
    fireEvent.drop(dropzone, { dataTransfer: { files: [oversizedFile] } });
    expect(
      await within(dialog).findByText(
        /File exceeds the maximum allowed size of 5 MB\./i,
      ),
    ).toBeInTheDocument();
    expect(importsApi.importStatement).not.toHaveBeenCalled();
  });

  it('uploads with applyBalanceSnapshot=false, shows import summary, and invalidates transactions without balance prompt', async () => {
    const user = userEvent.setup();
    const response: ImportResponse = {
      accountId: nubankChecking.id,
      detectedFormat: 'NUBANK_CHECKING',
      totalRows: 10,
      importedCount: 8,
      skippedDuplicatesCount: 2,
      balanceSnapshotUpdated: false,
      detectedBalanceSnapshot: null,
    };
    vi.mocked(importsApi.importStatement).mockResolvedValueOnce(response);

    const { invalidateSpy } = renderApp();

    const mainTablist = await screen.findByRole('tablist', {
      name: /Accounts/i,
    });
    await user.click(within(mainTablist).getByRole('tab', { name: /Nubank/i }));
    const subTablist = screen.getByRole('tablist', {
      name: /Nubank account types/i,
    });
    await user.click(
      within(subTablist).getByRole('tab', { name: /Checking/i }),
    );
    await user.click(screen.getByRole('button', { name: /^Import CSV$/i }));

    const dialog = screen.getByRole('dialog', { name: /Import CSV Statement/i });
    const fileInput = dialog.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    const file = createCsvFile('nubank-dec.csv');
    await user.upload(fileInput, file);
    expect(within(dialog).getByText('nubank-dec.csv')).toBeInTheDocument();

    await user.click(
      within(dialog).getByRole('button', { name: /Import Statement/i }),
    );

    await waitFor(() => {
      expect(importsApi.importStatement).toHaveBeenCalledWith(
        nubankChecking.id,
        file,
        { applyBalanceSnapshot: false },
      );
    });

    expect(
      await within(dialog).findByText(/Import completed/i),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(/Nubank Checking/)).toBeInTheDocument();
    expect(within(dialog).getByText('10')).toBeInTheDocument();
    expect(within(dialog).getByText('8')).toBeInTheDocument();
    expect(within(dialog).getByText('2')).toBeInTheDocument();
    expect(
      within(dialog).queryByRole('region', {
        name: /Statement balance confirmation/i,
      }),
    ).not.toBeInTheDocument();
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.transactions.all,
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.balances.all,
    });
  });

  it('prompts for statement balance confirmation, retries after save error, and applies STATEMENT snapshot', async () => {
    const user = userEvent.setup();
    const response: ImportResponse = {
      accountId: nubankChecking.id,
      detectedFormat: 'MERCADO_PAGO_CHECKING',
      totalRows: 5,
      importedCount: 5,
      skippedDuplicatesCount: 0,
      balanceSnapshotUpdated: false,
      detectedBalanceSnapshot: {
        balance: 1850.75,
        asOfDate: '2026-12-10',
      },
    };
    vi.mocked(importsApi.importStatement).mockResolvedValueOnce(response);
    vi.mocked(accountsApi.upsertBalanceSnapshot)
      .mockRejectedValueOnce(
        new ApiError({
          status: 500,
          title: 'Internal Server Error',
          detail: 'Could not save snapshot right now',
        }),
      )
      .mockResolvedValueOnce({
        id: 99,
        accountId: nubankChecking.id,
        balance: 1850.75,
        asOfDate: '2026-12-10',
        source: 'STATEMENT',
        createdAt: '2026-12-10T10:00:00Z',
        updatedAt: '2026-12-10T10:00:00Z',
      });

    const { invalidateSpy } = renderApp();

    const mainTablist = await screen.findByRole('tablist', {
      name: /Accounts/i,
    });
    await user.click(within(mainTablist).getByRole('tab', { name: /Nubank/i }));
    const subTablist = screen.getByRole('tablist', {
      name: /Nubank account types/i,
    });
    await user.click(
      within(subTablist).getByRole('tab', { name: /Checking/i }),
    );
    await user.click(screen.getByRole('button', { name: /^Import CSV$/i }));

    const dialog = screen.getByRole('dialog', { name: /Import CSV Statement/i });
    const fileInput = dialog.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    await user.upload(fileInput, createCsvFile('mp.csv'));
    await user.click(
      within(dialog).getByRole('button', { name: /Import Statement/i }),
    );

    const prompt = await within(dialog).findByRole('region', {
      name: /Statement balance confirmation/i,
    });
    expect(within(prompt).getByText(/R\$\s*1\.850,75/)).toBeInTheDocument();
    expect(within(prompt).getByText(/As of 10\/12\/2026/i)).toBeInTheDocument();
    expect(
      await within(prompt).findByText(/R\$\s*1\.200,00/),
    ).toBeInTheDocument();

    // First attempt fails -> inline alert shown, actions stay available for retry
    await user.click(
      within(prompt).getByRole('button', { name: /Use Statement Balance/i }),
    );
    expect(
      await within(prompt).findByRole('alert'),
    ).toHaveTextContent(/Could not save snapshot right now/i);

    invalidateSpy.mockClear();

    // Retry succeeds -> saves STATEMENT snapshot and invalidates balances & snapshots
    await user.click(
      within(prompt).getByRole('button', { name: /Use Statement Balance/i }),
    );
    await waitFor(() => {
      expect(accountsApi.upsertBalanceSnapshot).toHaveBeenLastCalledWith(
        nubankChecking.id,
        {
          balance: 1850.75,
          asOfDate: '2026-12-10',
          source: 'STATEMENT',
        },
      );
    });
    expect(
      await within(dialog).findByText(/Statement balance applied/i),
    ).toBeInTheDocument();
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.balances.all,
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.snapshots.all,
    });
  });

  it('keeps current balance without calling snapshot API when Keep Current Balance is clicked', async () => {
    const user = userEvent.setup();
    vi.mocked(importsApi.importStatement).mockResolvedValueOnce({
      accountId: nubankChecking.id,
      detectedFormat: 'MERCADO_PAGO_CHECKING',
      totalRows: 3,
      importedCount: 3,
      skippedDuplicatesCount: 0,
      balanceSnapshotUpdated: false,
      detectedBalanceSnapshot: {
        balance: 900.0,
        asOfDate: '2026-12-08',
      },
    });

    renderApp();

    const mainTablist = await screen.findByRole('tablist', {
      name: /Accounts/i,
    });
    await user.click(within(mainTablist).getByRole('tab', { name: /Nubank/i }));
    const subTablist = screen.getByRole('tablist', {
      name: /Nubank account types/i,
    });
    await user.click(
      within(subTablist).getByRole('tab', { name: /Checking/i }),
    );
    await user.click(screen.getByRole('button', { name: /^Import CSV$/i }));

    const dialog = screen.getByRole('dialog', { name: /Import CSV Statement/i });
    const fileInput = dialog.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    await user.upload(fileInput, createCsvFile('mp.csv'));
    await user.click(
      within(dialog).getByRole('button', { name: /Import Statement/i }),
    );

    const prompt = await within(dialog).findByRole('region', {
      name: /Statement balance confirmation/i,
    });
    await user.click(
      within(prompt).getByRole('button', { name: /Keep Current Balance/i }),
    );

    expect(accountsApi.upsertBalanceSnapshot).not.toHaveBeenCalled();
    expect(
      within(dialog).getByText(/Current balance kept\. No statement snapshot was saved\./i),
    ).toBeInTheDocument();
  });

  it('displays RFC 7807 400, 413, and 500 ApiError details without closing the modal', async () => {
    const user = userEvent.setup();
    vi.mocked(importsApi.importStatement)
      .mockRejectedValueOnce(
        new ApiError({
          status: 400,
          title: 'Bad Request',
          detail: 'Unsupported or unrecognized statement format',
        }),
      )
      .mockRejectedValueOnce(
        new ApiError({
          status: 413,
          title: 'Content Too Large',
          detail: 'Uploaded file exceeds the maximum allowed size',
        }),
      )
      .mockRejectedValueOnce(
        new ApiError({
          status: 500,
          title: 'Internal Server Error',
          detail: 'An unexpected error occurred',
        }),
      );

    renderApp();

    const mainTablist = await screen.findByRole('tablist', {
      name: /Accounts/i,
    });
    await user.click(within(mainTablist).getByRole('tab', { name: /Nubank/i }));
    const subTablist = screen.getByRole('tablist', {
      name: /Nubank account types/i,
    });
    await user.click(
      within(subTablist).getByRole('tab', { name: /Checking/i }),
    );
    await user.click(screen.getByRole('button', { name: /^Import CSV$/i }));

    const dialog = screen.getByRole('dialog', { name: /Import CSV Statement/i });
    const fileInput = dialog.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    await user.upload(fileInput, createCsvFile('bad.csv'));

    await user.click(
      within(dialog).getByRole('button', { name: /Import Statement/i }),
    );
    expect(
      await within(dialog).findByRole('alert'),
    ).toHaveTextContent(/Unsupported or unrecognized statement format/i);

    await user.click(
      within(dialog).getByRole('button', { name: /Import Statement/i }),
    );
    expect(
      await within(dialog).findByRole('alert'),
    ).toHaveTextContent(/Uploaded file exceeds the maximum allowed size/i);

    await user.click(
      within(dialog).getByRole('button', { name: /Import Statement/i }),
    );
    expect(
      await within(dialog).findByRole('alert'),
    ).toHaveTextContent(/An unexpected error occurred/i);

    expect(
      screen.getByRole('dialog', { name: /Import CSV Statement/i }),
    ).toBeInTheDocument();
  });

  it('supports valid CSV drag-and-drop, removing selected file, Import Another File reset, and hides stale balance during refetch', async () => {
    const user = userEvent.setup();
    let deferNextCheckingBalance = false;
    let resolveBalanceRefetch:
      | ((value: AccountBalanceResponse) => void)
      | null = null;
    vi.mocked(accountsApi.getAccountBalance).mockImplementation((id) => {
      if (id === nubankChecking.id && deferNextCheckingBalance) {
        deferNextCheckingBalance = false;
        return new Promise<AccountBalanceResponse>((resolve) => {
          resolveBalanceRefetch = resolve;
        });
      }
      return Promise.resolve(makeBalance(id, id === 1 ? 1200 : 500));
    });
    vi.mocked(importsApi.importStatement).mockImplementationOnce(async () => {
      deferNextCheckingBalance = true;
      return {
        accountId: nubankChecking.id,
        detectedFormat: 'MERCADO_PAGO_CHECKING',
        totalRows: 2,
        importedCount: 2,
        skippedDuplicatesCount: 0,
        balanceSnapshotUpdated: false,
        detectedBalanceSnapshot: {
          balance: 1500.0,
          asOfDate: '2026-12-10',
        },
      };
    });

    renderApp();

    // Select single account so balance is already cached before opening Import CSV
    const mainTablist = await screen.findByRole('tablist', {
      name: /Accounts/i,
    });
    await user.click(within(mainTablist).getByRole('tab', { name: /Nubank/i }));
    const subTablist = screen.getByRole('tablist', {
      name: /Nubank account types/i,
    });
    await user.click(
      within(subTablist).getByRole('tab', { name: /Checking/i }),
    );
    await screen.findByText(/R\$\s*1\.200,00/);

    await user.click(screen.getByRole('button', { name: /^Import CSV$/i }));
    const dialog = screen.getByRole('dialog', { name: /Import CSV Statement/i });
    const dropzone = within(dialog).getByTestId('csv-dropzone');
    const fileInput = within(dialog).getByLabelText(/CSV Statement File/i);
    expect(fileInput).toBeInTheDocument();

    // Drop a valid CSV file and remove it via the X button
    const firstFile = createCsvFile('first.csv');
    fireEvent.drop(dropzone, { dataTransfer: { files: [firstFile] } });
    expect(within(dialog).getByText('first.csv')).toBeInTheDocument();
    await user.click(
      within(dialog).getByRole('button', { name: /Remove selected file/i }),
    );
    expect(within(dialog).queryByText('first.csv')).not.toBeInTheDocument();

    // Drop a second valid CSV file and import
    const secondFile = createCsvFile('second.csv');
    fireEvent.drop(dropzone, { dataTransfer: { files: [secondFile] } });
    await user.click(
      within(dialog).getByRole('button', { name: /Import Statement/i }),
    );

    const prompt = await within(dialog).findByRole('region', {
      name: /Statement balance confirmation/i,
    });
    // Shows loading skeleton rather than stale pre-import R$ 1.200,00 while refetching
    expect(
      within(prompt).getByLabelText(/Loading current balance/i),
    ).toBeInTheDocument();
    expect(
      within(prompt).queryByText(/R\$\s*1\.200,00/),
    ).not.toBeInTheDocument();

    resolveBalanceRefetch!(makeBalance(nubankChecking.id, 1450.25));
    expect(
      await within(prompt).findByText(/R\$\s*1\.450,25/),
    ).toBeInTheDocument();

    // Import Another File resets file & summary while preserving selected account
    await user.click(
      within(dialog).getByRole('button', { name: /Import Another File/i }),
    );
    expect(
      within(dialog).queryByText(/Import completed/i),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).getByRole('combobox', { name: /^Account$/i }),
    ).toHaveValue('nubank');
    expect(
      within(dialog).getByRole('combobox', { name: /^Account Type$/i }),
    ).toHaveValue(String(nubankChecking.id));
    expect(within(dialog).queryByText('second.csv')).not.toBeInTheDocument();
  });
});
