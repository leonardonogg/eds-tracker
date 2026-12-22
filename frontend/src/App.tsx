import { Wallet } from 'lucide-react';

export function App() {
  return (
    <div className="min-h-screen bg-canvas text-text-primary">
      <main className="mx-auto flex min-h-screen max-w-4xl flex-col items-center justify-center px-6 py-16">
        <div className="w-full max-w-xl rounded-2xl border border-border-subtle bg-surface p-8 shadow-2xl shadow-accent-indigo/40">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-accent-cyan/30 bg-accent-indigo text-accent-cyan">
              <Wallet className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-text-primary">
                EDs Tracker
              </h1>
              <p className="text-sm text-text-secondary">
                Local-first personal finance workspace
              </p>
            </div>
          </div>

          <p className="text-sm leading-relaxed text-text-muted">
            Frontend workspace is initialized and ready for accounts, balances,
            transactions, and statement imports.
          </p>
        </div>
      </main>
    </div>
  );
}
