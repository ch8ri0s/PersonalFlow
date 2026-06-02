# Match-side normalization

This module hosts the **match-normalization seam** — the canonical home for
turning raw user input into a form suitable for _cross-row comparison_.

## Matching vs validation

PersonalFLOW has two distinct normalization concerns. They look similar at
a glance but answer different questions:

| Concern        | Question                                     | Module                           | Empty input                  | Malformed input          |
| -------------- | -------------------------------------------- | -------------------------------- | ---------------------------- | ------------------------ |
| **Validation** | "Is this acceptable to store?"               | `src/shared/validation/field/`   | `null` (per `required` flag) | `FieldResult.ok: false`  |
| **Matching**   | "Do these two rows refer to the same thing?" | `src/shared/matching/normalize/` | `""`                         | Normalized as-is (lossy) |

The carve-out exists because matching is **deliberately lossy**. A bulk-import
row with email `"bademail"` (no `@`) should still cluster with another row
containing the same string — otherwise data-quality outliers escape the dedup
pipeline. Validation would reject both rows.

## Surfaces

- `EmailNormalizer`, `PhoneNormalizer`, `NameNormalizer` (class-based) — used
  by `ContactDeduplicationStrategy`, `DedupeKeyService`, and other scoring
  pipeline components that need configurable per-strategy normalization.
- `normalizeForMatch(email)` (function) — minimal `trim().toLowerCase()` used
  by `DuplicateDetectionService` and `ValidationService` for cross-row
  comparison of unmodified stored values. Bit-for-bit equivalent to the
  pre-deepening `normalizeEmailForMatch` from `duplicateMatchStrategies.ts`.

## Constraint

This module is a **leaf**. It must not import from `src/services/`,
`src/repositories/`, or any I/O-touching code. Pure computation only.
