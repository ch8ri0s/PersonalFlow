# Story 49.2: Graph-Wide Gap Rollup

Status: ready-for-dev

## Story

As a user,
I want a single summary of how many contacts have each kind of gap,
so that I can see the overall health of my contact base at a glance instead of opening records one by one.

**Epic context:** Story 49.1 delivered per-contact `GapSignal[]` via `InsightsService.gapAnalysis(entityId)`. Story 49.2 aggregates that same taxonomy across the whole base into a `GapRollup` (counts per `gap_type`). The counts MUST be reconciled with Epic 32's existing `crm-summary` (`orphan_contacts`, `contacts_missing_info`) so the same number never appears differently in two places. This rollup backs the "What to fix" review surface (Story 49.5) and is the graph-wide half of FR-GA4.

**Audience:** Backend only. No renderer, no IPC in this story (49.3 adds the profile IPC; 49.5 wires the review surface to this rollup). No DB writes.

**Reuse, don't duplicate (Design Principle 4):** The rollup builds on Epic 32's `crm-summary` orphan/missing-info primitives rather than re-deriving them. Where those primitives live as private functions inside an MCP tool, this story's first job is to give them ONE shared home so both the MCP tool and the rollup call the same SQL.

## Acceptance Criteria

1. **AC1 — `GapRollup` contract.** Add `export interface GapRollup { counts: Record<GapType, number>; total_contacts: number; contacts_with_any_gap: number; relation_provenance?: { inferred: number; structural: number }; }` to `src/services/kg/IntelligenceService.types.ts` (reusing the `GapType` union from Story 49.1). All fields snake_case (NFR-GA4). `relation_provenance` is optional (feature-detected, AC5).

2. **AC2 — `gapRollup()` returns per-type counts.** `InsightsService.gapRollup(): Promise<ServiceResult<GapRollup>>` returns a count for every `gap_type` in the taxonomy — e.g. `{ missing_email: 42, missing_phone: 30, missing_company_relation: 15, missing_linkedin: 60, stale_interaction: 18, orphan: 7, incomplete_role: 9 }`. Every key in the `GapType` union is present even when its count is 0 (consumers render a complete, stable table).

3. **AC3 — Counts computed by aggregate queries, NOT by looping `gapAnalysis` per contact.** The rollup MUST use set-based SQL aggregates (one query per gap type, or a small number of combined queries) so it scales. Iterating `gapAnalysis(id)` over every contact would blow the performance bar and is explicitly rejected. The per-type SQL predicates MUST be semantically identical to the Story 49.1 per-contact rules (a contact counted in `missing_email` here MUST be exactly a contact for which `gapAnalysis` emits `missing_email`).

4. **AC4 — `orphan` and `contacts_missing_info` reconciled with `crm-summary`.** `counts.orphan` MUST equal the value `crm-summary` reports as `orphan_contacts` for the same base. The orphan and missing-info SQL that currently lives privately in `src/mcp/plugins/maintenance/tools/crmSummary.ts` (`getOrphanCount`, `getMissingInfoCount`) MUST be extracted into ONE shared module that BOTH `crm-summary` and `gapRollup` import — no copy-paste, no second definition. After extraction, `crm-summary` behavior is unchanged (same numbers, same output shape).

5. **AC5 — Optional relation-provenance context (feature-detected, no hard dependency on Epic 48).** If Epic 48 Story 48.5's structural-vs-inferred relation breakdown is available, `relation_provenance` is populated (how many relations are inferred vs structural). If Epic 48 is not present, the field is omitted entirely (not zero-filled). Detection MUST be a runtime capability check (e.g., presence of the relevant column/service), never a hard import that breaks when Epic 48 is absent.

6. **AC6 — Performance bar.** `gapRollup()` completes in **under 500ms** over a 1,000-contact base, staying within the existing `crm-summary` performance envelope. (`crm-summary` already runs several `COUNT(*)` aggregates synchronously; the added gap-type counts must not push it past 500ms.)

7. **AC7 — Additive, no breaking changes (NFR-GA3).** New method + new type only. `crm-summary`'s public tool output is preserved byte-for-byte after the shared-SQL extraction. No migration, no dependency, no change to Story 49.1's `gapAnalysis`.

8. **AC8 — Empty-base and null-safety.** On a base with zero contacts, `gapRollup` returns all-zero counts and `total_contacts: 0` via the `ServiceResult` success path — never throws, never divides by zero (`contacts_with_any_gap` guards against empty sets).

## Tasks / Subtasks

- [ ] **Task 1 — Extract shared orphan/missing-info SQL into ONE module** (AC: 4, 7)
  - [ ] 1.1 Create `src/services/kg/intelligence/gapQueries.ts` (EUPL-1.2) exporting pure functions `countOrphanContacts(db)`, `countContactsMissingInfo(db)` — lifted verbatim from `crmSummary.ts` `getOrphanCount` / `getMissingInfoCount` (same SQL, same `is_current`/`json_extract` predicates). Keep them `db`-parameterized so both callers pass their own handle.
  - [ ] 1.2 Update `src/mcp/plugins/maintenance/tools/crmSummary.ts` to import from the shared module instead of its private inline functions. Verify `crm-summary` output is unchanged (run its existing test if present; otherwise add a characterization assertion).
  - [ ] 1.3 Note the license boundary: `crmSummary.ts` is EUPL-1.2 (MCP) and the new shared module is EUPL-1.2 (`src/services/kg/`) — compatible. The MCP tool importing from `src/services/kg/` is the correct direction (MCP consumes core services).

- [ ] **Task 2 — Add per-gap-type aggregate queries** (AC: 2, 3)
  - [ ] 2.1 In `gapQueries.ts`, add one counting function per remaining gap type: `countMissingEmail`, `countMissingPhone`, `countMissingCompanyRelation`, `countMissingLinkedin`, `countStaleInteraction`, `countIncompleteRole`. Each is a set-based SQL aggregate whose predicate mirrors the Story 49.1 rule EXACTLY (including the dual email/phone representation — a contact with an email in EITHER `properties.emails` OR a `has_email` relation is NOT counted).
  - [ ] 2.2 `countStaleInteraction` uses the same 90-day window as Story 49.1 (`SuggestionScoringService.HALF_LIFE_DAYS`). Import the constant; do not hardcode `90` a second time.
  - [ ] 2.3 `missing_company_relation` vs `incomplete_role` mutual exclusion (Story 49.1 AC4) MUST hold in the aggregates too: the two counts partition the "no company relation" population by presence/absence of a title. A contact must never be counted in both.

- [ ] **Task 3 — Implement `gapRollup()`** (AC: 1, 2, 5, 6, 8)
  - [ ] 3.1 Add `GapRollup` to `IntelligenceService.types.ts` and the `gapRollup()` method to the `IntelligenceService` interface.
  - [ ] 3.2 Implement `InsightsService.gapRollup()` calling the `gapQueries` functions, assembling `counts` with every `GapType` key present (0 where empty), `total_contacts`, and `contacts_with_any_gap` (distinct contacts appearing in ≥1 gap population — a single `COUNT(DISTINCT ...)` over a UNION, not a JS de-dupe).
  - [ ] 3.3 Feature-detect Epic 48 relation provenance (AC5): runtime capability check; populate `relation_provenance` only when available.
  - [ ] 3.4 Add the facade delegate `IntelligenceServiceFacade.gapRollup()` mirroring `gapAnalysis`.

- [ ] **Task 4 — Unit tests** (AC: all)
  - [ ] 4.1 `tests/unit/services/kg/intelligence/gapRollup.test.ts` — seed a small mixed-completeness base; assert each `gap_type` count matches the number of contacts for which Story 49.1's `gapAnalysis` emits that type (cross-check the two implementations against the SAME fixtures — this is the guard against per-contact vs rollup drift).
  - [ ] 4.2 Reconciliation test (AC4): assert `gapRollup().counts.orphan === getOrphanCount(db)` (now the shared fn) and that `crm-summary`'s `orphan_contacts` uses the same shared fn.
  - [ ] 4.3 `crm-summary` characterization test: output shape and numbers unchanged after the extraction (AC7).
  - [ ] 4.4 Mutual-exclusion test: a titled-unlinked contact adds to `missing_company_relation` and NOT `incomplete_role`, and vice-versa (AC3/Task 2.3).
  - [ ] 4.5 Feature-detection test: `relation_provenance` absent when Epic 48 capability is not present; populated when a stub capability is injected (AC5).
  - [ ] 4.6 Perf test: 1,000-contact seed, `gapRollup` < 500ms (AC6). Empty-base test returns all-zero without throwing (AC8).

## Dev Notes

### Previous Story Intelligence (Story 49.1)

- **Contract already defined:** `GapType` union and `GapSignal` live in `src/services/kg/IntelligenceService.types.ts`. Reuse `GapType` for `GapRollup.counts` keys — do NOT redefine the union.
- **`GapAnalysisService` is the per-contact rule engine** at `src/services/kg/intelligence/GapAnalysisService.ts`, delegated to by `InsightsService.gapAnalysis` and `IntelligenceServiceFacade.gapAnalysis`. Story 49.2's aggregate SQL predicates MUST match `GapAnalysisService`'s per-contact rules 1:1. The cleanest guard against drift is Task 4.1: run both against identical fixtures.
- **Dual email/phone representation was the flagged correctness trap in 49.1** (emails live in `properties.emails[]` AND/OR `has_email` relations). The aggregate `countMissingEmail`/`countMissingPhone` MUST replicate the "present in EITHER representation ⇒ no gap" logic in SQL — a naive `json_extract(properties,'$.emails') IS NULL` alone will over-count. Note `crm-summary.getMissingInfoCount` checks only the properties arrays (email AND phone both empty), which is a _different_ combined predicate than per-type `missing_email`. Keep `contacts_missing_info` (crm-summary's combined metric) distinct from the per-type `missing_email` / `missing_phone` counts.
- **Recency constant reuse:** Story 49.1 established `SuggestionScoringService.HALF_LIFE_DAYS = 90` as the single source for interaction staleness. Import it in `countStaleInteraction`.
- **Determinism carries over:** no AI in the rollup either. Pure SQL + timestamps.
- **Open Question from 49.1 still open:** the exact "latest interaction timestamp" source (observations vs. Meeting entities). Whatever `GapAnalysisService.checkStaleInteraction` settled on, `countStaleInteraction` MUST use the same timestamp source — do not pick a different one here.

### The `crm-summary` reconciliation is the heart of this story

`src/mcp/plugins/maintenance/tools/crmSummary.ts` currently defines `getRelationshipCount`, `getOrphanCount`, `getMissingInfoCount`, `getTopTags` as **private module functions** doing direct `db.db.prepare(...).get()` SQL. Design Principle 4 forbids a second orphan/missing-info definition. The extraction (Task 1) is what makes "single source of truth" real. After extraction:

- `crm-summary` imports `countOrphanContacts` / `countContactsMissingInfo` from `src/services/kg/intelligence/gapQueries.ts`.
- `gapRollup` imports the same.
- Any future change to "what counts as an orphan" is one edit, reflected in both surfaces automatically.

Watch the DB-handle access pattern: `crmSummary.ts` reaches through `services.db as any` then `.db.prepare(...)`. The shared module should accept an `IDatabaseAccess` (or the raw handle the callers already hold) and use `.prepare(...).get()` consistently — note the MEMORY guidance "single-row reads via all(...)[0]" / "pragma simple → get() returns a row" and "not every .db.db reach-through is a leak." Match whatever handle shape `InsightsService` already uses (`IDatabaseAccess`) so the core-service caller stays clean; the MCP tool can pass its handle in.

### Feature-detecting Epic 48 (AC5)

Epic 48 (two-tier relation wiring, Story 48.5) adds a structural-vs-inferred relation breakdown. It may or may not be merged when this story ships. Detect at runtime — e.g., check for the presence of the provenance column on `relations` (a `PRAGMA table_info(relations)` probe) or the relevant service method — and only then compute `relation_provenance`. Never `import` an Epic 48 symbol at module top level; that would fail to compile/run when Epic 48 is absent. This mirrors the epic's "feature-detected (no hard dependency on Epic 48)" instruction.

### Naming conventions

`GapRollup` fields snake_case (backend/DB-facing, transformed to camelCase at the IPC boundary in Story 49.5's consumer). Functions in `gapQueries.ts` are camelCase TS functions returning numbers. License header EUPL-1.2 on all new files.

### What this story does NOT do

- ❌ No IPC channel, no renderer — the review surface (49.5) and the profile panel (49.3) consume this later.
- ❌ No MCP tool registration for gaps — Story 32.8 (Epic 32).
- ❌ No change to per-contact `gapAnalysis` behavior.
- ❌ No DB migration, no new dependency.

### Project Structure Notes

Files to CREATE:

- `src/services/kg/intelligence/gapQueries.ts` (shared orphan/missing-info + per-type aggregate SQL)
- `tests/unit/services/kg/intelligence/gapRollup.test.ts`

Files to UPDATE:

- `src/services/kg/IntelligenceService.types.ts` — add `GapRollup` + `gapRollup()` on the interface.
- `src/services/kg/intelligence/InsightsService.ts` — implement `gapRollup()`.
- `src/services/kg/IntelligenceServiceFacade.ts` — add `gapRollup()` delegate.
- `src/mcp/plugins/maintenance/tools/crmSummary.ts` — swap private orphan/missing-info fns for the shared module (behavior unchanged).

NO file moved/renamed/split beyond the extraction.

### References

- Epic file: `epic-49-profile-gap-analysis.md` § "Story 49.2" + FR-GA4 + Design Principle 4.
- Previous story: `_bmad-output/implementation-artifacts/49-1-gapanalysisservice-deterministic-per-contact-gap-signals.md` (per-contact rules the aggregates must mirror).
- `crm-summary` primitives to extract: `src/mcp/plugins/maintenance/tools/crmSummary.ts` (`getOrphanCount`, `getMissingInfoCount`).
- Recency constant: `src/services/kg/integrations/SuggestionScoringService.ts` (`HALF_LIFE_DAYS`).
- Facade delegation pattern: `src/services/kg/IntelligenceServiceFacade.ts`.
- MEMORY → "single-row reads via all(...)[0]", "pragma simple → get() returns a row", "not every .db.db reach-through is a leak", "Fix shipped migrations forward" (n/a here — no migration).

## Open Questions for Architect (resolve before merging the story PR)

1. **Where should the shared SQL module live?** This story places `gapQueries.ts` under `src/services/kg/intelligence/` so the MCP tool imports _down_ into core (correct dependency direction). Confirm this over the alternative of a `src/services/kg/reporting/` home, given `crm-summary` also uses `getRelationshipCount` / `getTopTags` that are out of gap scope (leave those in `crmSummary.ts` unless you want a broader extraction).
2. **`contacts_missing_info` semantics.** `crm-summary` defines it as "missing BOTH email AND phone." The gap taxonomy has separate `missing_email` and `missing_phone`. Confirm `GapRollup` should expose the per-type counts (this story's choice) and leave the combined `contacts_missing_info` as a `crm-summary`-only metric, rather than adding a redundant combined field to `GapRollup`.
3. **Epic 48 detection mechanism.** Confirm the preferred capability probe (schema column check vs. a service-level `supportsProvenance()` flag) so 49.2 and any later provenance consumers detect it the same way.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
