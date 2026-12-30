import { apiFetch } from './client';
import type { ImportResponse } from './types';

export interface ImportStatementOptions {
  applyBalanceSnapshot?: boolean;
}

export function importStatement(
  accountId: number,
  file: File,
  options: ImportStatementOptions = {},
): Promise<ImportResponse> {
  const formData = new FormData();
  formData.append('accountId', String(accountId));
  formData.append('file', file);
  if (options.applyBalanceSnapshot !== undefined) {
    formData.append(
      'applyBalanceSnapshot',
      String(options.applyBalanceSnapshot),
    );
  }

  return apiFetch<ImportResponse>('/api/imports', {
    method: 'POST',
    body: formData,
  });
}
