# ADR 0002 — Composite Account Uniqueness

- **Status:** Accepted
- **Date:** 2026-12-20

## Context

In [ADR 0001](./0001-core-financial-data-model.md), `accounts` enforced global case-insensitive uniqueness on `LOWER(name)` via `uq_accounts_name_lower`. In practice, users commonly hold multiple accounts with the same clean nickname across institutions or account types (for example, `"Main"` for Nubank Checking, Nubank Credit Card, and Mercado Pago Checking).

Global name uniqueness pushed users into embedding institution names or translatable account-type labels directly into `accounts.name` (such as `"Nubank Checking"` or `"Nubank Cartão"`). That couples stored database data to a single display language and weakens frontend internationalization (i18n), where `AccountType` enum values should be formatted in the user's locale.

## Decisions

1. **Scope `accounts` uniqueness to `(institution, name, type)` (case-insensitive):**
   - Add Flyway migration `V3__scope_account_uniqueness.sql` (without altering `V2__create_core_schema.sql`) to drop `uq_accounts_name_lower` and create:
     ```sql
     CREATE UNIQUE INDEX uq_accounts_institution_name_type_lower
     	ON accounts (LOWER(institution), LOWER(name), type);
     ```
   - Mirror the composite check in `AccountRepository` and `AccountService` create/update conflict validation, returning `409 Conflict` (`ProblemDetail`) on duplicates ignoring case and surrounding whitespace.

2. **Keep `accounts.name` language-agnostic and `categories` globally unique:**
   - Users can reuse clean nicknames across different institutions or account types while keeping `type` as a structured enum for localized frontend labels.
   - `categories` keeps its global `uq_categories_name_lower` unique index unchanged because categories have no scoping institution or type.

3. **Keep listings and transaction rows unambiguous:**
   - Extend `AccountService.DEFAULT_SORT` with tie-breakers: `name` (ignore case asc), `institution` (ignore case asc), `type` (asc), `id` (asc).
   - Expose `accountInstitution` and `accountType` in `TransactionResponse` alongside `accountId` and `accountName`. Because `TransactionRepository` already fetches `account` via `@EntityGraph`, this adds no extra queries (no N+1).

## Consequences

- **Pros:**
  - Clean, reusable account nicknames without encoding translatable type or bank labels into `name`.
  - Transaction rows carry enough account metadata (`accountInstitution`, `accountType`) for unambiguous localized rendering in the frontend without secondary lookups.
  - Additive migration `V3` preserves Flyway checksum integrity for existing local volumes.
- **Cons:**
  - `TransactionResponse` payloads are slightly larger due to two additional fields.
  - Because `institution` remains a free-text string (trimmed), spelling variants (e.g., `"Mercado Pago"` vs `"MercadoPago"`) are treated as distinct until a future institution catalog is introduced.
