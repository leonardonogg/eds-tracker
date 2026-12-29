import { Plus, Wallet } from 'lucide-react';

export interface OnboardingEmptyStateProps {
  onCreateFirstAccount: () => void;
}

export function OnboardingEmptyState({
  onCreateFirstAccount,
}: OnboardingEmptyStateProps) {
  return (
    <section
      aria-labelledby="onboarding-title"
      className="mx-auto mt-10 max-w-xl rounded-2xl border border-border-subtle bg-surface p-8 text-center shadow-2xl shadow-accent-indigo/40"
    >
      <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-accent-cyan/30 bg-accent-indigo text-accent-cyan">
        <Wallet className="h-7 w-7" aria-hidden="true" />
      </div>

      <h2
        id="onboarding-title"
        className="text-2xl font-semibold tracking-tight text-text-primary"
      >
        Welcome to EDs Tracker
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-text-secondary">
        Register your first checking, savings, or credit card account to start
        tracking balances and transactions. You can also enter its current
        balance right away.
      </p>

      <div className="mt-6">
        <button
          type="button"
          onClick={onCreateFirstAccount}
          className="inline-flex items-center gap-2 rounded-xl border border-accent-cyan/50 bg-accent-cyan/20 px-5 py-2.5 text-sm font-semibold text-accent-cyan transition-colors hover:bg-accent-cyan/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-cyan"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Create First Account</span>
        </button>
      </div>
    </section>
  );
}
