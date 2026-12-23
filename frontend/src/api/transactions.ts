import { apiFetch, buildQueryString } from './client';
import type {
  PageResponse,
  TransactionFilterParams,
  TransactionRequest,
  TransactionResponse,
  TransactionSummaryParams,
  TransactionSummaryResponse,
} from './types';

export function listTransactions(
  params?: TransactionFilterParams,
): Promise<PageResponse<TransactionResponse>> {
  return apiFetch<PageResponse<TransactionResponse>>(
    `/api/transactions${buildQueryString(params)}`,
  );
}

export function getTransactionSummary(
  params?: TransactionSummaryParams,
): Promise<TransactionSummaryResponse> {
  return apiFetch<TransactionSummaryResponse>(
    `/api/transactions/summary${buildQueryString(params)}`,
  );
}

export function getTransaction(id: number): Promise<TransactionResponse> {
  return apiFetch<TransactionResponse>(`/api/transactions/${id}`);
}

export function createTransaction(
  request: TransactionRequest,
): Promise<TransactionResponse> {
  return apiFetch<TransactionResponse>('/api/transactions', {
    method: 'POST',
    body: JSON.stringify(request),
  });
}

export function updateTransaction(
  id: number,
  request: TransactionRequest,
): Promise<TransactionResponse> {
  return apiFetch<TransactionResponse>(`/api/transactions/${id}`, {
    method: 'PUT',
    body: JSON.stringify(request),
  });
}

export function deleteTransaction(id: number): Promise<void> {
  return apiFetch<void>(`/api/transactions/${id}`, {
    method: 'DELETE',
  });
}
