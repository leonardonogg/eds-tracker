import { ArrowLeftRight, Plus, Tags, Upload, Wallet } from 'lucide-react';

export interface WorkspaceHeaderProps {
  hasAccounts: boolean;
  onAddAccount: () => void;
  onAddTransaction?: () => void;
  onImportCsv?: () => void;
  onManageCategories?: () => void;
}

export function WorkspaceHeader({
  hasAccounts,
  onAddAccount,
  onAddTransaction,
  onImportCsv,
  onManageCategories,
}: WorkspaceHeaderProps) {
  const canAddTransaction = hasAccounts && Boolean(onAddTransaction);
  const canImportCsv = hasAccounts && Boolean(onImportCsv);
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

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onAddAccount}
            className="inline-flex items-center gap-1.5 rounded-lg border border-accent-cyan/40 bg-accent-cyan/15 px-3 py-2 text-sm font-medium text-accent-cyan transition-colors hover:bg-accent-cyan/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-cyan"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Account</span>
          </button>

          <button
            type="button"
            disabled={!canAddTransaction}
            onClick={onAddTransaction}
            title={
              !hasAccounts
                ? 'Add an account first'
                : !onAddTransaction
                  ? 'Available in an upcoming step'
                  : undefined
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-elevated px-3 py-2 text-sm font-medium text-text-primary transition-colors hover:border-accent-cyan/40 hover:text-accent-cyan disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:border-border-subtle disabled:hover:text-text-primary"
          >
            <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
            <span>+ Transaction</span>
          </button>

          <button
            type="button"
            disabled={!canImportCsv}
            onClick={onImportCsv}
            title={
              !hasAccounts
                ? 'Add an account first'
                : !onImportCsv
                  ? 'Available in an upcoming step'
                  : undefined
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-elevated px-3 py-2 text-sm font-medium text-text-primary transition-colors hover:border-accent-cyan/40 hover:text-accent-cyan disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:border-border-subtle disabled:hover:text-text-primary"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>Import CSV</span>
          </button>

          <button
            type="button"
            disabled={!canManageCategories}
            onClick={onManageCategories}
            title={
              !onManageCategories
                ? 'Available in an upcoming step'
                : undefined
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-elevated px-3 py-2 text-sm font-medium text-text-primary transition-colors hover:border-accent-cyan/40 hover:text-accent-cyan disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:border-border-subtle disabled:hover:text-text-primary"
          >
            <Tags className="h-4 w-4" aria-hidden="true" />
            <span>Categories</span>
          </button>
        </div>
      </div>
    </header>
  );
}
