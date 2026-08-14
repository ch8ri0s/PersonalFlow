# Per-Field Survivorship Computed at Read — Solution Design (Story 52.5)

**Status:** Proposed (design gate — pending human review)
**Date:** 2026-07-09
**Story:** 52.5 — survivorship engine + provenance unification (fixes UU-5). Absorbs Epic 41.1 (registry unbuilt).

---

## 1. The fix
Two deciders disagree today: `MergeOperationsService.mergeProperties` (fill-only/confidence — stored values) vs a *second* `GoldenRecordBuilder` run inside `writeProvenanceFromMerge` (provenance, uses **`updated_at`**, merge-only). 52.5 makes **one** function decide the value AND write `entity_field_provenance`, computed at read over the person's `contact_source_records` (52.1) + grouping (52.2), using **`observed_at`** as recency. Provenance can never again name a different source than the displayed value (AC4).

## 2. Registry (absorbs 41.1) — `src/services/kg/workflows/deduplication/merge/strategies/`
Per the 41.1 spec: `FieldStrategy { name; merge(candidates: FieldCandidate[]): MergeOutcome }`, `FieldCandidate { value; source; observedAt; confidence }`, `MergeOutcome { winner: FieldCandidate|null; runners_up: FieldCandidate[]; needs_manual: boolean }`.
- **`single`** (= AC2 `source_priority`): sort by pin > **source priority** (`manual > apple > linkedin > gmail`, config-driven) > **`observedAt` recency** (tiebreak) > completeness; winner = first non-empty.
- **`multi`** (= AC2 `union`): `winner: null`, `runners_up` = deduped union keyed `(value, source)` — lower-priority/older **demoted, never dropped**.
- **`manual`**: `needs_manual: true` on 2+ differing candidates; resolves when 1/all-agree.
- `FieldStrategyRegistry.resolve(field)`: `first_name/last_name/company/title/job_title/birthday → single`; `emails/phones/tags → multi`; `bio/notes → manual`; default `single`.

## 3. `pin` (AC2/AC7) — always wins
A per-field manual override outranks every source. **Pin store:** minimal `contact_field_pins(entity_id, field, value, pinned_at)` table + `FieldPinRepository` (upsert/getByEntity/unpin). The engine checks pins **first** — a pinned field short-circuits strategy selection. 52.6's star-picks write pins.

## 4. Survivorship service — `src/services/kg/workflows/survivorship/SurvivorshipService.ts`
`computeGoldenView(entityId, sourceRecords: ContactSourceRecord[], opts: { existingProperties: Record<string,unknown>; pins?: FieldPin[] }): { values: Record<string,unknown>; provenance: Array<{ field; source; confidence; setAt }> }`
- **Pure function** of (source records + pins + strategies + config).
- For each contact field: gather `FieldCandidate[]` from each source record's `payload` (the source's version) + `connector`→`MergeSource` + `observedAt`; apply `registry.resolve(field)` strategy; winner → `values[field]`, provenance row (`source`, `set_at = winner.observedAt`).
- **FALLBACK (AC8, critical):** when `sourceRecords` is empty (historical contacts, un-backfilled until 52.7) → return `{ values: existingProperties, provenance: [] }` — reads unchanged. Never blank a contact.
- Cluster: callers pass the whole cluster's source records (`AggregateRecomputeService.recomputeAggregate(entityId).sourceRecords`), so survivorship spans grouped people (AC3).
- **AC6:** priority order + field strategies live in config → changing them re-decides on next read, no migration.

## 5. Read-path wiring (Phase B) — `EntityProjectionService`
The single chokepoint (`projectContact`/`projectContacts`/`projectMixed`) before `transformEntityToContact`. After hydration, if the contact has source records, overlay `computeGoldenView().values` onto `properties` (only fields with a winner); else leave `properties` untouched. `transformEntityToContact` shape unchanged (flat camelCase Contact) — zero read regression.

## 6. Provenance unification (Phase B, AC4/AC5)
- The **write sites** (`recordCreateSourceRecord` in `ContactWorkflowFacade`, `writeManualSourceRecord` in `entityHandlers`) — already fire after a source-record write — additionally recompute golden view for the entity and `FieldProvenanceRepository.upsertBatch` the provenance rows (value-decision + provenance in one op). Non-fatal (mirrors the existing taps). This delivers **provenance on every normal write**, not just merges (AC5).
- **Merge path:** `writeProvenanceFromMerge` delegates to the survivorship engine when the entity has source records (uses `observed_at`, one decider); falls back to the legacy `GoldenRecordBuilder` otherwise. Preserves merge golden-masters where no source records exist.

## 7. Reconcile the two deciders (AC4)
The survivorship engine becomes the single decider. `GoldenRecordBuilder`/`MergeOperationsService.mergeProperties` are **not deleted** this story (bounds merge-behavior risk); the provenance writer is unified onto survivorship, and the read-path values come from survivorship. Full retirement of `GoldenRecordBuilder`'s inline logic is a follow-up (like 52.4's composite-scorer retirement).

## 8. Tests
Strategy units (source_priority order + `observedAt` tiebreak; union demote-not-drop; pin always-wins; manual>connectors). `computeGoldenView` fallback (no source records → existingProperties). Provenance-can't-disagree (displayed source == `entity_field_provenance.source`, the UU-5 regression). Provenance-on-normal-write (LinkedIn capture writes provenance, no merge). Rule-change-no-migration (AC6). Read regression: `projectContact` returns coherent flat Contact (AC8).

## Out of scope
- ❌ Backfilling historical contacts into source records (52.7) — the fallback covers un-backfilled contacts.
- ❌ Manual-resolve / star-pick UI (52.6 / Epic 41.4) — 52.5 exposes pin at the service + `FieldPinRepository`.
- ❌ Deleting `GoldenRecordBuilder`/`mergeProperties` (follow-up).
- ❌ `last_verified_at` (Epic 55) — use `observed_at`.

## Open items for reviewer
- Pin store as a dedicated `contact_field_pins` table (vs reusing `entity_field_provenance` marker).
- Read-time compute vs materialized cache (Open Q3) — start read-time with the fallback; measure at 5k contacts; cache is a non-authoritative follow-up.
- Leaving `GoldenRecordBuilder`/`mergeProperties` present (provenance unified, value-decision via survivorship at read) as the bounded-risk choice.
