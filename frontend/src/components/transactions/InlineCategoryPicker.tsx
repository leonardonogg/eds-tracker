import { useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, Plus } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import { createCategory } from '../../api/categories';
import { ApiError } from '../../api/client';
import { updateTransaction } from '../../api/transactions';
import type { CategoryResponse, TransactionResponse } from '../../api/types';
import { queryKeys } from '../../lib/queryKeys';
import { mergeAndSortCategories } from './transactionMeta';

export interface InlineCategoryPickerProps {
  transaction: TransactionResponse;
  categories: readonly CategoryResponse[];
}

const MENU_WIDTH = 224;
const MENU_ESTIMATED_HEIGHT = 280;
const VIEWPORT_PADDING = 8;

export function InlineCategoryPicker({
  transaction,
  categories,
}: InlineCategoryPickerProps) {
  const queryClient = useQueryClient();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [sessionCategories, setSessionCategories] = useState<
    CategoryResponse[]
  >([]);

  const [showNewCategory, setShowNewCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');

  const allCategories = mergeAndSortCategories(categories, sessionCategories);

  const closeMenu = useCallback(() => {
    setIsOpen(false);
    setShowNewCategory(false);
    setNewCategoryName('');
    setSessionCategories([]);
    setErrorMessage(null);
  }, []);

  function openMenu() {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) {
      const spaceBelow = window.innerHeight - rect.bottom;
      const openUpward =
        spaceBelow < MENU_ESTIMATED_HEIGHT && rect.top > spaceBelow;
      const left = Math.max(
        VIEWPORT_PADDING,
        Math.min(rect.left, window.innerWidth - MENU_WIDTH - VIEWPORT_PADDING),
      );

      setMenuStyle(
        openUpward
          ? {
              position: 'fixed',
              left,
              bottom: window.innerHeight - rect.top + 4,
              width: MENU_WIDTH,
            }
          : {
              position: 'fixed',
              left,
              top: rect.bottom + 4,
              width: MENU_WIDTH,
            },
      );
    } else {
      setMenuStyle({ position: 'fixed', width: MENU_WIDTH });
    }
    setErrorMessage(null);
    setIsOpen(true);
  }

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    function handleMouseDown(event: MouseEvent) {
      const target = event.target as Node;
      if (
        menuRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return;
      }
      closeMenu();
    }

    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.stopPropagation();
        closeMenu();
        triggerRef.current?.focus();
      }
    }

    function handleResize() {
      closeMenu();
    }

    function handleScroll(event: Event) {
      if (menuRef.current && event.target instanceof Node && menuRef.current.contains(event.target)) {
        return;
      }
      closeMenu();
    }

    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    window.addEventListener('scroll', handleScroll, true);

    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [isOpen, closeMenu]);

  async function assignCategory(nextCategoryId: number | null) {
    if (nextCategoryId === transaction.categoryId) {
      closeMenu();
      return;
    }

    setErrorMessage(null);
    setIsSaving(true);
    try {
      await updateTransaction(transaction.id, {
        accountId: transaction.accountId,
        categoryId: nextCategoryId,
        transactionDate: transaction.transactionDate,
        description: transaction.description,
        amount: transaction.amount,
        type: transaction.type,
        direction: transaction.direction,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.transactions.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.balances.all }),
      ]);
      closeMenu();
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.detail);
      } else {
        setErrorMessage(
          error instanceof Error
            ? error.message
            : 'Unable to update category.',
        );
      }
    } finally {
      setIsSaving(false);
    }
  }

  async function handleCreateAndAssign() {
    setErrorMessage(null);
    const trimmed = newCategoryName.trim();
    if (!trimmed) {
      setErrorMessage('Category name is required.');
      return;
    }
    if (trimmed.length > 100) {
      setErrorMessage('Must be at most 100 characters.');
      return;
    }

    setIsSaving(true);
    let createdCategory: CategoryResponse;
    try {
      createdCategory = await createCategory({ name: trimmed });
      setSessionCategories((prev) => [...prev, createdCategory]);
      setNewCategoryName('');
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
      setIsSaving(false);
      return;
    }

    try {
      await updateTransaction(transaction.id, {
        accountId: transaction.accountId,
        categoryId: createdCategory.id,
        transactionDate: transaction.transactionDate,
        description: transaction.description,
        amount: transaction.amount,
        type: transaction.type,
        direction: transaction.direction,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.transactions.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.balances.all }),
      ]);
      closeMenu();
    } catch (error) {
      setShowNewCategory(false);
      if (error instanceof ApiError) {
        setErrorMessage(
          `Category created, but failed to assign it: ${error.detail}`,
        );
      } else {
        const reason = error instanceof Error ? error.message : 'Unknown error';
        setErrorMessage(
          `Category created, but failed to assign it: ${reason}`,
        );
      }
    } finally {
      setIsSaving(false);
    }
  }

  function handleNewCategoryKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault();
      void handleCreateAndAssign();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setShowNewCategory(false);
      setNewCategoryName('');
      setErrorMessage(null);
    }
  }

  return (
    <div className="relative inline-block">
      <button
        ref={triggerRef}
        type="button"
        disabled={isSaving}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label={`Change category for ${transaction.description}`}
        onClick={() => (isOpen ? closeMenu() : openMenu())}
        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-cyan disabled:opacity-60 ${
          transaction.categoryName
            ? 'border-border-subtle bg-surface-elevated font-medium text-text-secondary hover:border-accent-cyan/40 hover:text-text-primary'
            : 'border-dashed border-border-subtle text-text-muted hover:border-accent-cyan/40 hover:text-text-secondary'
        }`}
      >
        <span>{transaction.categoryName ?? 'Uncategorized'}</span>
        <ChevronDown className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
      </button>

      {isOpen && (
        <div
          ref={menuRef}
          role="menu"
          aria-label={`Categories for ${transaction.description}`}
          style={menuStyle}
          className="z-50 overflow-hidden rounded-xl border border-border-subtle bg-surface shadow-2xl shadow-black/70"
        >
          {errorMessage && (
            <div
              role="alert"
              className="border-b border-outflow/30 bg-outflow/10 px-3 py-2 text-xs text-outflow"
            >
              {errorMessage}
            </div>
          )}

          <div className="max-h-56 overflow-y-auto py-1">
            <button
              type="button"
              role="menuitemradio"
              aria-checked={transaction.categoryId === null}
              disabled={isSaving}
              onClick={() => void assignCategory(null)}
              className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs text-text-muted transition-colors hover:bg-surface-elevated hover:text-text-primary disabled:opacity-50"
            >
              <span>Uncategorized</span>
              {transaction.categoryId === null && (
                <Check className="h-3.5 w-3.5 shrink-0 text-accent-cyan" aria-hidden="true" />
              )}
            </button>

            {allCategories.map((category) => {
              const selected = transaction.categoryId === category.id;
              return (
                <button
                  key={category.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  disabled={isSaving}
                  onClick={() => void assignCategory(category.id)}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs transition-colors hover:bg-surface-elevated disabled:opacity-50 ${
                    selected
                      ? 'font-medium text-accent-cyan'
                      : 'text-text-primary'
                  }`}
                >
                  <span className="truncate">{category.name}</span>
                  {selected && (
                    <Check className="h-3.5 w-3.5 shrink-0 text-accent-cyan" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="border-t border-border-subtle p-1.5">
            {!showNewCategory ? (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => {
                  setErrorMessage(null);
                  setShowNewCategory(true);
                }}
                className="flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-accent-cyan transition-colors hover:bg-accent-cyan/10 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>New category</span>
              </button>
            ) : (
              <div className="space-y-1.5 p-1">
                <input
                  type="text"
                  aria-label="New category name"
                  value={newCategoryName}
                  onChange={(event) => setNewCategoryName(event.target.value)}
                  onKeyDown={handleNewCategoryKeyDown}
                  maxLength={100}
                  placeholder="Category name"
                  disabled={isSaving}
                  autoFocus
                  className="w-full rounded-lg border border-border-subtle bg-canvas px-2.5 py-1 text-xs text-text-primary placeholder:text-text-muted focus:border-accent-cyan focus:outline-none disabled:opacity-60"
                />
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => {
                      setShowNewCategory(false);
                      setNewCategoryName('');
                      setErrorMessage(null);
                    }}
                    className="rounded-md border border-border-subtle bg-canvas px-2 py-1 text-[11px] font-medium text-text-secondary hover:text-text-primary disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void handleCreateAndAssign()}
                    className="rounded-md border border-accent-cyan/50 bg-accent-cyan/20 px-2 py-1 text-[11px] font-semibold text-accent-cyan hover:bg-accent-cyan/30 disabled:opacity-50"
                  >
                    {isSaving ? 'Adding...' : 'Add'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
