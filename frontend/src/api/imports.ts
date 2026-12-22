import { apiFetch } from './client';
import type { ImportResponse } from './types';

export function importStatement(
  accountId: number,
  file: File,
): Promise<ImportResponse> {
  const formData = new FormData();
  formData.append('accountId', String(accountId));
  formData.append('file', file);

  return apiFetch<ImportResponse>('/api/imports', {
    method: 'POST',
    body: formData,
  });
}
