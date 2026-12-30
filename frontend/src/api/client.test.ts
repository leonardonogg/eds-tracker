import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { ApiError, apiFetch, buildQueryString } from './client';
import { importStatement } from './imports';
import { getTransactionSummary, listTransactions } from './transactions';

describe('apiFetch', () => {
  let fetchSpy: MockInstance<typeof fetch>;

  beforeEach(() => {
    fetchSpy = vi.spyOn(globalThis, 'fetch');
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  it('sends Accept header and parses JSON response for GET', async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify([{ id: 1, name: 'Groceries' }]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const result = await apiFetch<Array<{ id: number; name: string }>>(
      '/api/categories',
    );

    expect(result).toEqual([{ id: 1, name: 'Groceries' }]);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('/api/categories');
    const headers = new Headers(init?.headers);
    expect(headers.get('Accept')).toBe('application/json');
    expect(headers.get('Content-Type')).toBeNull();
  });

  it('sets Content-Type to application/json for JSON POST body', async () => {
    const payload = { name: 'Nubank', institution: 'Nubank', type: 'CHECKING' };
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ id: 10, ...payload }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const created = await apiFetch<{ id: number; name: string }>(
      '/api/accounts',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );

    expect(created.id).toBe(10);
    const [, init] = fetchSpy.mock.calls[0];
    const headers = new Headers(init?.headers);
    expect(headers.get('Accept')).toBe('application/json');
    expect(headers.get('Content-Type')).toBe('application/json');
  });

  it('returns undefined for 204 No Content', async () => {
    fetchSpy.mockResolvedValueOnce(new Response(null, { status: 204 }));

    const result = await apiFetch<void>('/api/accounts/1', {
      method: 'DELETE',
    });

    expect(result).toBeUndefined();
  });

  it('sends FormData without manually setting Content-Type', async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          accountId: 3,
          detectedFormat: 'NUBANK_CHECKING',
          totalRows: 5,
          importedCount: 4,
          skippedDuplicatesCount: 1,
          balanceSnapshotUpdated: false,
          detectedBalanceSnapshot: null,
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );

    const file = new File(['date,amount\n2026-12-01,10.00'], 'statement.csv', {
      type: 'text/csv',
    });
    const response = await importStatement(3, file, {
      applyBalanceSnapshot: false,
    });

    expect(response.importedCount).toBe(4);
    expect(response.detectedBalanceSnapshot).toBeNull();
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('/api/imports');
    expect(init?.method).toBe('POST');
    expect(init?.body).toBeInstanceOf(FormData);
    const formData = init?.body as FormData;
    expect(formData.get('accountId')).toBe('3');
    expect(formData.get('file')).toBe(file);
    expect(formData.get('applyBalanceSnapshot')).toBe('false');

    const headers = new Headers(init?.headers);
    expect(headers.get('Content-Type')).toBeNull();
    expect(headers.get('Accept')).toBe('application/json');
  });

  it('parses RFC 7807 ProblemDetail with field errors into ApiError', async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          status: 400,
          title: 'Validation Failed',
          detail: 'One or more fields have invalid values',
          errors: {
            amount: 'must be greater than 0',
            description: 'must not be blank',
          },
        }),
        {
          status: 400,
          statusText: 'Bad Request',
          headers: { 'Content-Type': 'application/problem+json' },
        },
      ),
    );

    let caught: unknown;
    try {
      await apiFetch('/api/transactions', {
        method: 'POST',
        body: JSON.stringify({}),
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ApiError);
    const apiError = caught as ApiError;
    expect(apiError.name).toBe('ApiError');
    expect(apiError.status).toBe(400);
    expect(apiError.title).toBe('Validation Failed');
    expect(apiError.detail).toBe('One or more fields have invalid values');
    expect(apiError.message).toBe('One or more fields have invalid values');
    expect(apiError.fieldErrors).toEqual({
      amount: 'must be greater than 0',
      description: 'must not be blank',
    });
  });

  it('falls back cleanly on non-JSON error responses', async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response('Bad Gateway from proxy', {
        status: 502,
        statusText: 'Bad Gateway',
        headers: { 'Content-Type': 'text/plain' },
      }),
    );

    let caught: unknown;
    try {
      await apiFetch('/api/accounts');
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ApiError);
    const apiError = caught as ApiError;
    expect(apiError.status).toBe(502);
    expect(apiError.title).toBe('Bad Gateway');
    expect(apiError.detail).toBe('Bad Gateway from proxy');
    expect(apiError.fieldErrors).toBeUndefined();
  });

  it('handles malformed JSON error response using HTTP status metadata', async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response('{not-json', {
        status: 500,
        statusText: 'Internal Server Error',
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(apiFetch('/api/accounts')).rejects.toMatchObject({
      name: 'ApiError',
      status: 500,
      title: 'Internal Server Error',
      detail: 'Internal Server Error',
    });
  });
});

describe('buildQueryString and transaction query endpoints', () => {
  let fetchSpy: MockInstance<typeof fetch>;

  beforeEach(() => {
    fetchSpy = vi.spyOn(globalThis, 'fetch');
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  it('omits undefined, null, empty strings, and empty arrays while appending array values', () => {
    expect(buildQueryString(undefined)).toBe('');
    expect(
      buildQueryString({
        accountId: 2,
        accountIds: [],
        categoryId: undefined,
        search: '',
        uncategorized: true,
        startDate: null,
        sort: ['transactionDate,desc', 'id,desc'],
      }),
    ).toBe(
      '?accountId=2&uncategorized=true&sort=transactionDate%2Cdesc&sort=id%2Cdesc',
    );
    expect(buildQueryString({ accountIds: [1, 3] })).toBe(
      '?accountIds=1&accountIds=3',
    );
  });

  it('serializes listTransactions and getTransactionSummary filters including accountIds', async () => {
    fetchSpy
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            content: [],
            page: 1,
            size: 20,
            totalElements: 0,
            totalPages: 0,
            first: false,
            last: true,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            totalIncome: 0,
            totalExpenses: 0,
            totalRefunds: 0,
            netSpending: 0,
            netCashFlow: 0,
            transactionCount: 0,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    await listTransactions({
      accountIds: [1, 3],
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      uncategorized: true,
      page: 1,
      size: 20,
      sort: ['transactionDate,desc', 'id,desc'],
    });
    await getTransactionSummary({
      accountIds: [1, 3],
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      search: 'market',
    });

    expect(fetchSpy.mock.calls[0][0]).toBe(
      '/api/transactions?accountIds=1&accountIds=3&startDate=2026-12-01&endDate=2026-12-31&uncategorized=true&page=1&size=20&sort=transactionDate%2Cdesc&sort=id%2Cdesc',
    );
    expect(fetchSpy.mock.calls[1][0]).toBe(
      '/api/transactions/summary?accountIds=1&accountIds=3&startDate=2026-12-01&endDate=2026-12-31&search=market',
    );
  });
});
