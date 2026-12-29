# ADR 0003 — Optional Account Institution and Grouped Views

- **Status:** Accepted
- **Date:** 2026-12-29

## Context

[ADR 0002](./0002-account-composite-uniqueness.md) scoped `accounts` uniqueness to `(LOWER(institution), LOWER(name), type)` with `institution` as `NOT NULL`. As the Phase 2 web UI evolved, requiring users to fill in both `name` and `institution` added friction for personal setups where the account name itself already identifies the bank (for example, `"Nubank"` with `CHECKING` and `CREDIT_CARD` sub-accounts).

At the same time, grouping accounts by name in the UI creates an `"All <Name>"` view that spans multiple account IDs (e.g., checking + credit card + savings for the same bank name), while `GET /api/transactions` and `GET /api/transactions/summary` only accepted a single `accountId`.

## Decisions

1. **Make `accounts.institution` nullable and coalesce uniqueness:**
   - Add Flyway migration `V4__make_account_institution_optional.sql` (without altering `V1`, `V2`, or `V3`) to drop `NOT NULL` on `accounts.institution` and replace ADR 0002's unique index with:
     ```sql
     CREATE UNIQUE INDEX uq_accounts_institution_name_type_lower
     	ON accounts (LOWER(COALESCE(institution, '')), LOWER(name), type);
     ```
   - This supersedes ADR 0002's index definition while keeping the `institution` column nullable for future use (such as a bank catalog or optional metadata).
   - Remove `@NotBlank` from `AccountRequest.institution`, keep `@Size(max = 50)`, and normalize blank/whitespace values to `null`.
   - Mirror the `COALESCE` rule in `AccountRepository` JPQL duplicate checks (`existsDuplicate` and `existsDuplicateExcludingId`) so SQL `NULL != NULL` never bypasses `409 Conflict` validation.

2. **Leave transaction fingerprinting unchanged:**
   - `FingerprintGenerator` does not include `institution`, so CSV statement import deduplication is completely unaffected by making `institution` nullable or clearing it.

3. **Add plural `accountIds` filtering to transaction endpoints:**
   - Extend `TransactionFilter`, `TransactionSpecifications`, `TransactionController`, and `TransactionService` with optional `List<Long> accountIds` on both `GET /api/transactions` and `GET /api/transactions/summary`.
   - Treat empty/null `accountIds` as unfiltered, deduplicate values, and reject requests that supply both `accountId` and non-empty `accountIds` with `400 Bad Request`.
   - Because `TransactionRepositoryCustomImpl.summarize` reuses `TransactionSpecifications.withFilter`, list pagination and server-side summary aggregation share one filter predicate.

## Consequences

- **Pros:**
  - Simpler account creation and editing when `institution` is omitted, while retaining the nullable column for future bank metadata.
  - Existing accounts with non-null `institution` remain valid and unambiguous alongside null-institution accounts.
  - Grouped `"All <Name>"` views stay accurate across server-side pagination, sorting, and `BigDecimal` summary totals without client-side merging.
  - Additive migration `V4` preserves Flyway checksum integrity for existing databases.
- **Cons:**
  - Because `COALESCE(institution, '')` maps `NULL` to `''`, an account with `institution = NULL` conflicts with a hypothetical empty-string institution (mitigated by normalizing blank inputs to `null` at the API boundary).
  - Duplicate checks use explicit JPQL `@Query` methods rather than Spring Data derived query names.
