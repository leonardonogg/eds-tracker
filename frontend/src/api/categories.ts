import { apiFetch } from './client';
import type { CategoryRequest, CategoryResponse } from './types';

export function listCategories(): Promise<CategoryResponse[]> {
  return apiFetch<CategoryResponse[]>('/api/categories');
}

export function createCategory(
  request: CategoryRequest,
): Promise<CategoryResponse> {
  return apiFetch<CategoryResponse>('/api/categories', {
    method: 'POST',
    body: JSON.stringify(request),
  });
}

export function updateCategory(
  id: number,
  request: CategoryRequest,
): Promise<CategoryResponse> {
  return apiFetch<CategoryResponse>(`/api/categories/${id}`, {
    method: 'PUT',
    body: JSON.stringify(request),
  });
}

export function deleteCategory(id: number): Promise<void> {
  return apiFetch<void>(`/api/categories/${id}`, {
    method: 'DELETE',
  });
}
