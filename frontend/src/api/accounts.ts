import { apiFetch, buildQueryString } from './client';
import type {
  AccountBalanceResponse,
  AccountListParams,
  AccountRequest,
  AccountResponse,
  BalanceSnapshotResponse,
  CreateBalanceSnapshotRequest,
} from './types';

export function listAccounts(
  params?: AccountListParams,
): Promise<AccountResponse[]> {
  return apiFetch<AccountResponse[]>(`/api/accounts${buildQueryString(params)}`);
}

export function getAccount(id: number): Promise<AccountResponse> {
  return apiFetch<AccountResponse>(`/api/accounts/${id}`);
}

export function createAccount(
  request: AccountRequest,
): Promise<AccountResponse> {
  return apiFetch<AccountResponse>('/api/accounts', {
    method: 'POST',
    body: JSON.stringify(request),
  });
}

export function updateAccount(
  id: number,
  request: AccountRequest,
): Promise<AccountResponse> {
  return apiFetch<AccountResponse>(`/api/accounts/${id}`, {
    method: 'PUT',
    body: JSON.stringify(request),
  });
}

export function deleteAccount(id: number): Promise<void> {
  return apiFetch<void>(`/api/accounts/${id}`, {
    method: 'DELETE',
  });
}

export function getAccountBalance(
  id: number,
): Promise<AccountBalanceResponse> {
  return apiFetch<AccountBalanceResponse>(`/api/accounts/${id}/balance`);
}

export function listBalanceSnapshots(
  accountId: number,
): Promise<BalanceSnapshotResponse[]> {
  return apiFetch<BalanceSnapshotResponse[]>(
    `/api/accounts/${accountId}/balance-snapshots`,
  );
}

export function upsertBalanceSnapshot(
  accountId: number,
  request: CreateBalanceSnapshotRequest,
): Promise<BalanceSnapshotResponse> {
  return apiFetch<BalanceSnapshotResponse>(
    `/api/accounts/${accountId}/balance-snapshots`,
    {
      method: 'POST',
      body: JSON.stringify(request),
    },
  );
}

export function upsertManualBalanceSnapshot(
  accountId: number,
  request: CreateBalanceSnapshotRequest,
): Promise<BalanceSnapshotResponse> {
  return upsertBalanceSnapshot(accountId, request);
}

export function deleteBalanceSnapshot(
  accountId: number,
  snapshotId: number,
): Promise<void> {
  return apiFetch<void>(
    `/api/accounts/${accountId}/balance-snapshots/${snapshotId}`,
    {
      method: 'DELETE',
    },
  );
}
