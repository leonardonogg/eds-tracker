import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  createCategory,
  deleteCategory,
  updateCategory,
} from '../../api/categories';
import { ApiError } from '../../api/client';
import type { CategoryResponse } from '../../api/types';
import { queryKeys } from '../../lib/queryKeys';
import { sortCategoriesByName } from '../transactions/transactionMeta';
import { Modal } from '../ui/Modal';

export interface CategoriesModalProps {
  open: boolean;
  categories: readonly CategoryResponse[];
  onClose: () => void;
  onCategoryDeleted: (categoryId: number) => void;
}

export function CategoriesModal({
  open,
  categories,
  onClose,
  onCategoryDeleted,
}: CategoriesModalProps) {
  const [isBusy, setIsBusy] = useState(false);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Manage Categories"
      description="Create, rename, or delete transaction categories."
      maxWidthClassName="max-w-lg"
      closeDisabled={isBusy}
    >
      <CategoriesModalContent
        categories={categories}
        onBusyChange={setIsBusy}
        onCategoryDeleted={onCategoryDeleted}
      />
    </Modal>
  );
}

interface CategoriesModalContentProps {
  categories: readonly CategoryResponse[];
  onBusyChange: (busy: boolean) => void;
  onCategoryDeleted: (categoryId: number) => void;
}

function CategoriesModalContent({
  categories,
  onBusyChange,
  onCategoryDeleted,
}: CategoriesModalContentProps) {
  const queryClient = useQueryClient();

  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingName, setEditingName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const [isCreating, setIsCreating] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const sortedCategories = sortCategoriesByName(categories);
  const busy = isCreating || isRenaming || isDeleting;

  useEffect(() => {
    onBusyChange(busy);
  }, [busy, onBusyChange]);

  useEffect(() => {
    return () => {
      onBusyChange(false);
    };
  }, [onBusyChange]);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    const trimmed = newName.trim();
    if (!trimmed) {
      setErrorMessage('Category name is required.');
      return;
    }
    if (trimmed.length > 100) {
      setErrorMessage('Category name must be at most 100 characters.');
      return;
    }

    setIsCreating(true);
    try {
      await createCategory({ name: trimmed });
      setNewName('');
      await queryClient.invalidateQueries({
        queryKey: queryKeys.categories.all,
      });
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.detail);
      } else {
        setErrorMessage(
          error instanceof Error
            ? error.message
            : 'Unable to create category.',
        );
      }
    } finally {
      setIsCreating(false);
    }
  }

  function startRename(category: CategoryResponse) {
    setErrorMessage(null);
    setConfirmDeleteId(null);
    setEditingId(category.id);
    setEditingName(category.name);
  }

  async function handleRename(id: number) {
    setErrorMessage(null);

    const trimmed = editingName.trim();
    if (!trimmed) {
      setErrorMessage('Category name is required.');
      return;
    }
    if (trimmed.length > 100) {
      setErrorMessage('Category name must be at most 100 characters.');
      return;
    }

    setIsRenaming(true);
    try {
      await updateCategory(id, { name: trimmed });
      setEditingId(null);
      setEditingName('');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.categories.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.transactions.all }),
      ]);
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.detail);
      } else {
        setErrorMessage(
          error instanceof Error
            ? error.message
            : 'Unable to rename category.',
        );
      }
    } finally {
      setIsRenaming(false);
    }
  }

  function handleRenameKeyDown(
    event: KeyboardEvent<HTMLInputElement>,
    id: number,
  ) {
    if (event.key === 'Enter') {
      event.preventDefault();
      void handleRename(id);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setEditingId(null);
      setEditingName('');
      setErrorMessage(null);
    }
  }

  async function handleConfirmDelete(id: number) {
    setErrorMessage(null);
    setIsDeleting(true);
    try {
      await deleteCategory(id);
      setConfirmDeleteId(null);
      onCategoryDeleted(id);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.categories.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.transactions.all }),
      ]);
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.detail);
      } else {
        setErrorMessage(
          error instanceof Error
            ? error.message
            : 'Unable to delete category.',
        );
      }
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div className="space-y-5">
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-outflow/40 bg-outflow/10 px-4 py-3 text-sm text-outflow"
        >
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <span>{errorMessage}</span>
        </div>
      )}

      <form onSubmit={handleCreate} className="flex items-center gap-2" noValidate>
        <input
          type="text"
          aria-label="New category name"
          value={newName}
          onChange={(event) => setNewName(event.target.value)}
          maxLength={100}
          placeholder="Add a category (e.g., Groceries)"
          disabled={busy}
          className="min-w-0 flex-1 rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-cyan focus:outline-none disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={busy}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-accent-cyan/50 bg-accent-cyan/20 px-3.5 py-2 text-sm font-semibold text-accent-cyan transition-colors hover:bg-accent-cyan/30 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>{isCreating ? 'Adding...' : 'Add Category'}</span>
        </button>
      </form>

      <div className="space-y-2">
        {sortedCategories.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border-subtle px-4 py-6 text-center text-sm text-text-muted">
            No categories yet. Create one above.
          </p>
        ) : (
          <ul
            aria-label="Categories list"
            className="max-h-72 divide-y divide-border-subtle overflow-y-auto rounded-xl border border-border-subtle bg-surface-elevated/40"
          >
            {sortedCategories.map((category) => {
              const isRowEditing = editingId === category.id;
              const isRowConfirmDelete = confirmDeleteId === category.id;

              return (
                <li key={category.id} className="px-3.5 py-2.5">
                  {isRowEditing ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        aria-label={`Rename ${category.name} input`}
                        value={editingName}
                        onChange={(event) => setEditingName(event.target.value)}
                        onKeyDown={(event) =>
                          handleRenameKeyDown(event, category.id)
                        }
                        maxLength={100}
                        disabled={busy}
                        autoFocus
                        className="min-w-0 flex-1 rounded-lg border border-border-subtle bg-canvas px-2.5 py-1 text-sm text-text-primary focus:border-accent-cyan focus:outline-none disabled:opacity-60"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRename(category.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-accent-cyan/50 bg-accent-cyan/20 px-2.5 py-1 text-xs font-semibold text-accent-cyan hover:bg-accent-cyan/30 disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{isRenaming ? 'Saving...' : 'Save'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setEditingId(null);
                          setEditingName('');
                          setErrorMessage(null);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-canvas px-2.5 py-1 text-xs font-medium text-text-secondary hover:text-text-primary disabled:opacity-50"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Cancel</span>
                      </button>
                    </div>
                  ) : isRowConfirmDelete ? (
                    <div className="space-y-2">
                      <p className="text-xs text-text-primary">
                        Delete{' '}
                        <span className="font-semibold">{category.name}</span>?
                        Linked transactions will become uncategorized.
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleConfirmDelete(category.id)}
                          className="rounded-lg border border-outflow/60 bg-outflow/25 px-2.5 py-1 text-xs font-semibold text-outflow hover:bg-outflow/35 disabled:opacity-50"
                        >
                          {isDeleting ? 'Deleting...' : 'Confirm Delete'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg border border-border-subtle bg-canvas px-2.5 py-1 text-xs font-medium text-text-secondary hover:text-text-primary disabled:opacity-50"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-3">
                      <span className="truncate text-sm font-medium text-text-primary">
                        {category.name}
                      </span>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={busy}
                          aria-label={`Rename ${category.name}`}
                          onClick={() => startRename(category)}
                          className="rounded-lg p-1.5 text-text-secondary transition-colors hover:bg-surface-elevated hover:text-accent-cyan disabled:opacity-50"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          aria-label={`Delete ${category.name}`}
                          onClick={() => {
                            setErrorMessage(null);
                            setEditingId(null);
                            setConfirmDeleteId(category.id);
                          }}
                          className="rounded-lg p-1.5 text-text-secondary transition-colors hover:bg-outflow/10 hover:text-outflow disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <p className="text-xs text-text-muted">
        Deleting a category keeps all linked transactions as uncategorized.
      </p>
    </div>
  );
}
