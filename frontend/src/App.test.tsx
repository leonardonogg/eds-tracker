import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as accountsApi from './api/accounts';
import { App } from './App';

vi.mock('./api/accounts');

function renderApp() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>,
  );
}

describe('App', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(accountsApi.listAccounts).mockResolvedValue([]);
  });

  it('renders the EDs Tracker heading', async () => {
    renderApp();

    expect(
      screen.getByRole('heading', { name: /EDs Tracker/i }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: /Welcome to EDs Tracker/i }),
    ).toBeInTheDocument();
  });
});
