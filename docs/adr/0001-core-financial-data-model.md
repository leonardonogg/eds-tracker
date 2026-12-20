# ADR 0001 — Core Financial Data Model

- **Status:** Accepted
- **Date:** 2026-12-18

## Context

EDs Tracker stores personal finance accounts, categories, transactions, and point-in-time balance snapshots in PostgreSQL. Statements come from multiple Brazilian institutions with differing sign conventions (for example, Nubank credit card CSVs record expenses as positive values and refunds as negative values, while checking CSVs use negative outflows and positive inflows). The schema also supports both idempotent CSV imports and unrestricted manual entries.

## Decisions

1. **Positive `amount` paired with explicit `type` and `direction`:**
   - `transactions.amount` uses `NUMERIC(19, 2)` (`BigDecimal` in Java) with `CHECK (amount > 0)`.
   - Flow polarity is stored in `direction` (`INFLOW` | `OUTFLOW`), and business semantics are stored in `type` (`INCOME` | `EXPENSE` | `REFUND` | `TRANSFER` | `SAVING`).
   - Database constraint `chk_transactions_type_direction` guarantees `INCOME`/`REFUND` are always `INFLOW` and `EXPENSE` is always `OUTFLOW`, while `TRANSFER`/`SAVING` may be either.
   - `account_balance_snapshots.balance` remains signed `NUMERIC(19, 2)` because account balances can legitimately be negative, zero, or positive.

2. **Hard deletes with explicit foreign key policies (no `deleted_at`):**
   - `transactions.account_id`: `ON DELETE RESTRICT` prevents accidentally erasing historical transactions when deleting an account.
   - `transactions.category_id`: `ON DELETE SET NULL` lets users delete categories without losing transactions (they become uncategorized).
   - `account_balance_snapshots.account_id`: `ON DELETE CASCADE` removes snapshots belonging to an account that has no transactions and can be deleted.

3. **SQL `NULL` distinctness for idempotent import deduplication:**
   - `transactions` defines `CONSTRAINT uq_transactions_account_fingerprint UNIQUE (account_id, fingerprint)`.
   - Imported rows store a deterministic 64-character SHA-256 `fingerprint`, so duplicate rows within the same account are rejected at the database level while different accounts remain independent.
   - Manual transactions store `fingerprint = NULL`, and PostgreSQL treats `NULL` values as distinct in standard `UNIQUE` constraints, so multiple manual entries per account remain allowed without partial-index complexity.

4. **Case-insensitive uniqueness via functional indexes:**
   - `accounts` and `categories` enforce `UNIQUE (LOWER(name))` via `uq_accounts_name_lower` and `uq_categories_name_lower` so duplicates differing only by case cannot slip through even under concurrent requests.
   - *Update (2026-12-20):* `accounts` uniqueness was superseded by [ADR 0002](./0002-account-composite-uniqueness.md) (`uq_accounts_institution_name_type_lower` on `(LOWER(institution), LOWER(name), type)`). `categories` remains globally unique on `LOWER(name)`.

## Consequences

- **Pros:**
  - Invalid monetary signs and inconsistent `type`/`direction` pairs are impossible even outside the application layer.
  - Queries avoid pervasive `WHERE deleted_at IS NULL` filters and soft-delete uniqueness workarounds.
  - CSV imports are protected by a hard database safety net without restricting manual transactions.
- **Cons:**
  - Deleting an account with transaction history requires deleting its transactions first (or keeping the account).
  - Signed cash-flow aggregations must map `direction` (`+amount` for `INFLOW`, `-amount` for `OUTFLOW`).
  - Case-insensitive name checks require matching `LOWER(name)` semantics in service validation and error mapping.
