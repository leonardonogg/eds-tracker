import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Check, Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent, type KeyboardEvent } from 'react';
import { createCategory } from '../../api/categories';
import { ApiError } from '../../api/client';
import { bulkUpdateTransactionCategory } from '../../api/transactions';
import type { CategoryResponse } from '../../api/types';
import { queryKeys } from '../../lib/queryKeys';
import { Modal } from '../ui/Modal';
import { mergeAndSortCategories } from './transactionMeta';

export interface BulkCategoryModalProps {
  open: boolean;
  selectedIds: readonly number[];
  categories: readonly CategoryResponse[];
  onClose: () => void;
  onSuccess: () => void;
}

export function BulkCategoryModal({
  open,
  selectedIds,
  categories,
  onClose,
  onSuccess,
}: BulkCategoryModalProps) {
  const [isBusy, setIsBusy] = useState(false);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Set Category"
      description={`Update category for ${selectedIds.length} selected ${selectedIds.length === 1 ? 'transaction' : 'transactions'}.`}
      maxWidthClassName="max-w-md"
      closeDisabled={isBusy}
    >
      <BulkCategoryModalForm
        key={selectedIds.join(',')}
        selectedIds={selectedIds}
        categories={categories}
        onBusyChange={setIsBusy}
        onClose={onClose}
        onSuccess={onSuccess}
      />
    </Modal>
  );
}

interface BulkCategoryModalFormProps {
  selectedIds: readonly number[];
  categories: readonly CategoryResponse[];
  onBusyChange: (busy: boolean) => void;
  onClose: () => void;
  onSuccess: () => void;
}

function BulkCategoryModalForm({
  selectedIds,
  categories,
  onBusyChange,
  onClose,
  onSuccess,
}: BulkCategoryModalFormProps) {
  const queryClient = useQueryClient();

  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [sessionCategories, setSessionCategories] = useState<
    CategoryResponse[]
  >([]);
  const [showNewCategory, setShowNewCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [isCreatingCategory, setIsCreatingCategory] = useState(false);
  const [newCategoryError, setNewCategoryError] = useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const allCategories = mergeAndSortCategories(categories, sessionCategories);
  const busy = isSubmitting || isCreatingCategory;

  useEffect(() => {
    onBusyChange(busy);
  }, [busy, onBusyChange]);

  useEffect(() => {
    return () => {
      onBusyChange(false);
    };
  }, [onBusyChange]);

  async function handleCreateCategory() {
    setNewCategoryError(null);
    const trimmed = newCategoryName.trim();
    if (!trimmed) {
      setNewCategoryError('Category name is required.');
      return;
    }
    if (trimmed.length > 100) {
      setNewCategoryError('Must be at most 100 characters.');
      return;
    }

    setIsCreatingCategory(true);
    try {
      const created = await createCategory({ name: trimmed });
      setSessionCategories((prev) => [...prev, created]);
      setSelectedCategoryId(String(created.id));
      setNewCategoryName('');
      setShowNewCategory(false);
      await queryClient.invalidateQueries({
        queryKey: queryKeys.categories.all,
      });
    } catch (error) {
      if (error instanceof ApiError) {
        setNewCategoryError(error.detail);
      } else {
        setNewCategoryError(
          error instanceof Error
            ? error.message
            : 'Unable to create category.',
        );
      }
    } finally {
      setIsCreatingCategory(false);
    }
  }

  function handleNewCategoryKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault();
      void handleCreateCategory();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setShowNewCategory(false);
      setNewCategoryName('');
      setNewCategoryError(null);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    if (selectedIds.length === 0) {
      setFormError('No transactions selected.');
      return;
    }

    const categoryId =
      selectedCategoryId === '' ? null : Number(selectedCategoryId);

    setIsSubmitting(true);
    try {
      await bulkUpdateTransactionCategory({
        ids: [...selectedIds],
        categoryId,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.transactions.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.balances.all }),
      ]);
      onSuccess();
      onClose();
    } catch (error) {
      if (error instanceof ApiError) {
        setFormError(error.detail);
      } else {
        setFormError(
          error instanceof Error
            ? error.message
            : 'Unable to update categories.',
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {formError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-outflow/40 bg-outflow/10 px-4 py-3 text-sm text-outflow"
        >
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <span>{formError}</span>
        </div>
      )}

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="bulk-category-select"
            className="block text-sm font-medium text-text-primary"
          >
            Category
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setShowNewCategory((prev) => !prev);
              setNewCategoryError(null);
            }}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-medium text-accent-cyan transition-colors hover:bg-accent-cyan/10 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>New category</span>
          </button>
        </div>

        <select
          id="bulk-category-select"
          value={selectedCategoryId}
          onChange={(event) => setSelectedCategoryId(event.target.value)}
          disabled={busy}
          className="w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm text-text-primary focus:border-accent-cyan focus:outline-none disabled:opacity-60"
        >
          <option value="">Uncategorized</option>
          {allCategories.map((category) => (
            <option key={category.id} value={String(category.id)}>
              {category.name}
            </option>
          ))}
        </select>

        {showNewCategory && (
          <div className="space-y-2 rounded-xl border border-border-subtle bg-surface-elevated/70 p-3">
            <div className="flex items-center gap-2">
              <input
                type="text"
                aria-label="New category name"
                value={newCategoryName}
                onChange={(event) => setNewCategoryName(event.target.value)}
                onKeyDown={handleNewCategoryKeyDown}
                maxLength={100}
                placeholder="Category name"
                disabled={isCreatingCategory}
                autoFocus
                className="min-w-0 flex-1 rounded-lg border border-border-subtle bg-canvas px-3 py-1.5 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-cyan focus:outline-none disabled:opacity-60"
              />
              <button
                type="button"
                disabled={isCreatingCategory}
                onClick={() => void handleCreateCategory()}
                className="inline-flex items-center gap-1 rounded-lg border border-accent-cyan/50 bg-accent-cyan/20 px-3 py-1.5 text-xs font-semibold text-accent-cyan transition-colors hover:bg-accent-cyan/30 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isCreatingCategory ? 'Adding...' : 'Add'}</span>
              </button>
              <button
                type="button"
                disabled={isCreatingCategory}
                onClick={() => {
                  setShowNewCategory(false);
                  setNewCategoryName('');
                  setNewCategoryError(null);
                }}
                className="rounded-lg border border-border-subtle bg-canvas px-2.5 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:text-text-primary disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
            {newCategoryError && (
              <p className="text-xs text-outflow">{newCategoryError}</p>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center justify-end gap-2 pt-2">
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          className="rounded-xl border border-border-subtle bg-surface-elevated px-4 py-2 text-sm font-medium text-text-secondary transition-colors hover:text-text-primary disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={busy}
          className="rounded-xl border border-accent-cyan/50 bg-accent-cyan/20 px-4 py-2 text-sm font-semibold text-accent-cyan transition-colors hover:bg-accent-cyan/30 disabled:opacity-50"
        >
          {isSubmitting ? 'Applying...' : 'Apply Category'}
        </button>
      </div>
    </form>
  );
}
