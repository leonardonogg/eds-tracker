import { Search, X } from 'lucide-react';
import type { CategoryResponse, TransactionType } from '../../api/types';
import {
  TRANSACTION_TYPE_OPTIONS,
  type CategoryFilterValue,
} from './transactionMeta';

export interface TransactionFiltersProps {
  searchInput: string;
  onSearchInputChange: (value: string) => void;
  type: '' | TransactionType;
  onTypeChange: (value: '' | TransactionType) => void;
  categoryFilter: CategoryFilterValue;
  onCategoryFilterChange: (value: CategoryFilterValue) => void;
  categories: CategoryResponse[];
  hasActiveFilters: boolean;
  onClearFilters: () => void;
}

export function TransactionFilters({
  searchInput,
  onSearchInputChange,
  type,
  onTypeChange,
  categoryFilter,
  onCategoryFilterChange,
  categories,
  hasActiveFilters,
  onClearFilters,
}: TransactionFiltersProps) {
  return (
    <div
      role="search"
      aria-label="Filter transactions"
      className="flex flex-wrap items-center gap-2.5"
    >
      <div className="relative min-w-52 flex-1">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-text-muted"
          aria-hidden="true"
        />
        <input
          type="search"
          aria-label="Search transactions"
          value={searchInput}
          onChange={(event) => onSearchInputChange(event.target.value)}
          placeholder="Search description..."
          className="w-full rounded-xl border border-border-subtle bg-surface py-2 pr-3 pl-9 text-sm text-text-primary placeholder:text-text-muted transition-colors focus:border-accent-cyan/60 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-cyan"
        />
      </div>

      <select
        aria-label="Filter by type"
        value={type}
        onChange={(event) =>
          onTypeChange(event.target.value as '' | TransactionType)
        }
        className="rounded-xl border border-border-subtle bg-surface px-3 py-2 text-sm text-text-primary transition-colors focus:border-accent-cyan/60 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-cyan"
      >
        <option value="">All types</option>
        {TRANSACTION_TYPE_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>

      <select
        aria-label="Filter by category"
        value={categoryFilter}
        onChange={(event) => onCategoryFilterChange(event.target.value)}
        className="rounded-xl border border-border-subtle bg-surface px-3 py-2 text-sm text-text-primary transition-colors focus:border-accent-cyan/60 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-cyan"
      >
        <option value="">All categories</option>
        <option value="uncategorized">Uncategorized</option>
        {categories.map((category) => (
          <option key={category.id} value={String(category.id)}>
            {category.name}
          </option>
        ))}
      </select>

      {hasActiveFilters && (
        <button
          type="button"
          onClick={onClearFilters}
          className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle bg-surface-elevated px-3 py-2 text-sm font-medium text-text-secondary transition-colors hover:border-accent-cyan/40 hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-cyan"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Clear filters</span>
        </button>
      )}
    </div>
  );
}
