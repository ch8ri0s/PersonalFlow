# ADR-0018: Per-field survivorship computed at read

**Status:** Accepted
**Date:** 2026-07-10
**PR:** #611

## Context

Two independent deciders had been resolving a contact's displayed field values,
and they could disagree. `MergeOperationsService.mergeProperties` chose the
*stored* values (fill-only / confidence, merge-time only), while a second
`GoldenRecordBuilder` run inside `writeProvenanceFromMerge` wrote the
`entity_field_provenance` rows (keyed on `updated_at`, also merge-only). The
result was defect UU-5: provenance could name a source different from the value
actually shown, and fields only ever got provenance when a merge happened —
never on a normal create or manual edit.

Story 52.1 had already landed the `contact_source_records` raw layer (ADR-0013):
every source's own version of a contact, with an `observed_at` timestamp. That
made it possible to stop treating the golden record as a merge-time write and
instead **compute** it from the raw source records. Epic 41.1 had also specced,
but never built, a field-strategy registry.

## Decision

Introduce a **read-time survivorship engine** as a new, pure, self-contained
subsystem, and make it the single decider of both value and provenance:

- New service dir `src/services/kg/workflows/survivorship/` with
  `SurvivorshipService.computeGoldenView(entityId, sourceRecords, { existingProperties, pins })`
  — a pure function of (source records + pins + strategies + config), returning
  `{ values, provenance }`.
- Absorb Epic 41.1: a `FieldStrategyRegistry` mapping each field to one of three
  `FieldStrategy` implementations —
  - `single` (scalars): pin > source priority > `observed_at` recency > completeness; first non-empty wins.
  - `multi` (`emails`/`phones`/`tags`): no winner — the surviving union lives in `runners_up` (lower-priority/older values **demoted, never dropped**).
  - `manual` (`bio`/`notes`): `needs_manual` on disagreement.
- A dedicated pin store: `contact_field_pins` table + `FieldPinRepository`
  (ADR-0003 repository tier). A pinned field short-circuits strategy selection —
  it always wins.
- Survivorship priority order and per-field strategy overrides live in
  `DeduplicationConfig.survivorship`, so reclassifying a field or reordering
  sources re-decides on the next read with **no migration**.
- **Fallback invariant:** empty `sourceRecords` returns `existingProperties`
  untouched — a historical, un-backfilled contact is never blanked.

This PR ships **Phase A only** (the engine, config, pin store, migration,
52 engine tests). Phase B — wiring `computeGoldenView` into
`EntityProjectionService`'s read overlay and unifying the provenance write at the
create/manual-edit taps — is deferred to a following session (a subagent hit a
usage limit mid-implementation; the partial Phase B edits were reverted to keep
the commit clean). The story stays `in-progress`.

## Consequences

- Provenance can no longer name a different source than the displayed value
  (UU-5), and Phase B extends provenance to every normal write, not just merges.
- Value decisions become config-driven and re-computable at read; changing
  source priority or a field's strategy needs no data migration.
- Recency is `observed_at` (the raw layer's timestamp), deliberately **not**
  `updated_at` (the old `GoldenRecordBuilder` key) or `valid_from`.
- Two source-name vocabularies now coexist by design: `merge.sourcePriority`
  keys on connector/`RecordSource` shape (`'apple'`), while
  `survivorship.sourcePriority` keys on `MergeSource` shape (`'apple_contacts'`),
  because candidates are built after `connectorToSource`. Ordering resolves
  priority via `indexOf → length`, so a name in the wrong vocabulary silently
  sorts last rather than erroring — a real editing hazard to guard.
- Read-time compute is the deliberate starting point (with the fallback); a
  materialized cache is left as a non-authoritative follow-up to measure at ~5k
  contacts.

## Alternatives considered

- **Reuse `entity_field_provenance` with a marker row for pins** instead of a
  dedicated table — rejected for a minimal, purpose-built `contact_field_pins`
  table so the "pin always wins" rule is unambiguous and cheap to query.
- **Delete `GoldenRecordBuilder` / `MergeOperationsService.mergeProperties` now**
  — deferred. Retiring the inline merge-value logic is a bounded-risk follow-up
  (mirroring 52.4's composite-scorer retirement); this story unifies provenance
  and read-path values onto survivorship without touching merge-time stored
  values where no source records exist.
- **Materialized golden-record cache** — deferred; start read-time and measure.
