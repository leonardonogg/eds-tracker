import { Tags, Wallet } from 'lucide-react';

export interface WorkspaceHeaderProps {
  onManageCategories?: () => void;
}

export function WorkspaceHeader({ onManageCategories }: WorkspaceHeaderProps) {
  const canManageCategories = Boolean(onManageCategories);

  return (
    <header className="border-b border-border-subtle bg-surface/80 backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-accent-cyan/30 bg-accent-indigo text-accent-cyan">
            <Wallet className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-text-primary">
              EDs Tracker
            </h1>
            <p className="text-xs text-text-secondary">
              Local-first personal finance workspace
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={!canManageCategories}
          onClick={onManageCategories}
          title={
            !onManageCategories ? 'Available in an upcoming step' : undefined
          }
          className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-elevated px-3 py-2 text-sm font-medium text-text-primary transition-colors hover:border-accent-cyan/40 hover:text-accent-cyan disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:border-border-subtle disabled:hover:text-text-primary"
        >
          <Tags className="h-4 w-4" aria-hidden="true" />
          <span>Categories</span>
        </button>
      </div>
    </header>
  );
}
