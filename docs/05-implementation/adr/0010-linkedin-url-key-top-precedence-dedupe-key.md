# ADR-0010: `linkedin_url_key` as the top-precedence dedupe key

**Status:** Accepted
**Date:** 2026-07-06
**PR:** #595

## Context

ADR-0009 froze a canonical LinkedIn profile identity string (`linkedin.com/in/<slug>`). Epic 50 needs re-captured profiles to match their existing contact **deterministically**, but the dedupe substrate only knew email/phone-derived keys (`primary_key`, `email_keys`, `phone_keys`): a re-capture of a contact with no stored email/phone created a duplicate. Arch-review finding O-1 identified `linkedin_url` as the strongest single identity key — two people almost never share a profile URL. The key had to join an existing substrate with fixed conventions: 16-hex truncated SHA-256 keys validated by `DedupeKeySchema`, JSON-extract partial indexes on `entities.properties`, and a migration loader that dynamically imports `.ts` files without a bundler.

## Decision

- **`linkedin_url_key`** is a **required** scalar field on `DedupeKeySet`: SHA-256 of the *canonical* URL (ADR-0009 `normalizeLinkedInUrlOrNull`) truncated to 16 hex, homogeneous with `primary_key`. `''` when there is no valid profile URL — an empty key never participates in matching, so a non-profile URL can never produce a false identity.
- **URL key is checked FIRST** in `performMatchLookup` — before `primary_key`, email, and phone — returning `matchedKeyType: 'linkedin_url'`, match type `exact`, confidence 1.0. The pre-existing primary→email→phone order is preserved after it.
- **Blocking key** `linkedin_url_norm:<canonical>` is emitted for Contacts; `ContactDeduplicationStrategy` computes the identical key in its own inline key-gen path so both key-generation paths agree (enforced by the field being required — typecheck flags any constructor that omits it).
- **Migrations are self-contained**: the dev migration loader uses bundler-less dynamic `import(file://)`, so migrations cannot import project modules. The backfill migration inlines the normalize + hash logic, and a migration test cross-checks the inlined mirror against the shared `normalizeLinkedInUrlOrNull` + `generateDedupeKey` to guard drift. Lookup is O(1) via a partial index (`idx_entities_dedupe_linkedin_url_key`, Contacts with non-null key only). The backfill is idempotent, batched (100), skips contacts with no/non-profile URL, and preserves all existing keys — key population only; the historical dedup sweep belongs to Epic 52.

## Consequences

- A re-captured LinkedIn profile now resolves to its existing contact even when the stored record has no email or phone — the deterministic foundation for Story 50.3 (lookup-first import) and Epic 52 (historical sweep).
- The stored 16-hex hashes bind the ADR-0009 canonical format even harder: any format change requires a rehash migration of every Contact's `linkedin_url_key`.
- Every key-generation path (service and strategy-inline) must stay in agreement; the required-field type contract is the enforcement mechanism.
- The inline-mirror-plus-drift-test pattern is now the established way for migrations to reuse project logic they cannot import.

## Alternatives considered

- **URL key after primary/email/phone in match precedence:** rejected — the URL is the strongest signal, and checking it last would let a weaker email/phone match shadow a certain identity match.
- **Full 64-char SHA-256 keys:** rejected — would fail the existing `DedupeKeySchema`/`isValidDedupeKey` 16-hex substrate; homogeneity keeps validation and indexing uniform.
- **Importing the shared normalizer into the backfill migration:** impossible with the bundler-less migration loader; the inlined mirror with a cross-check test is the safe substitute.
- **Writing `''` keys during backfill for URL-less contacts:** rejected — skipping is cheaper, cleanly idempotent, and avoids touching rows that gain nothing.
