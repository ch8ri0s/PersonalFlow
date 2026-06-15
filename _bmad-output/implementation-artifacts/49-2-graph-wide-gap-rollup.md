# Story 49.2: Graph-Wide Gap Rollup

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want a single summary of how many contacts have each kind of gap,
so that I can see the overall health of my contact base at a glance.

**Epic:** 49 — Profile Gap Analysis ("Honest about absence"; "reuse, don't duplicate").
**FRs covered:** FR-GA4 · **NFRs:** NFR-GA1/NFR-GA3 (additive) / NFR-GA4 (snake_case) / NFR-GA5 (on-device).
**Depends on:** **Story 49.1** (must be implemented first — this story reuses its `GapType` enum, the `STALE_INTERACTION_WINDOW_DAYS` constant, and the dual-storage decision table). Also reconciles with Epic 32 Story 32.4 `crm-summary`.
**Scope:** Backend only — add `gapRollup()` to `InsightsService` + facade, plus a shared count-primitives module. NO IPC channel, NO React UI, NO i18n (those are Stories 49.3/49.5). The "What to Fix" surface that *consumes* this is Story 49.5 — do not build it here.

## Acceptance Criteria

1. **Counts per gap_type** — Given a contact base with mixed completeness, when `gapRollup()` is computed, then it returns a count for every `GapType` (e.g., `missing_email: 42`, `orphan: 7`, `stale_interaction: 18`).

2. **Reconciliation with crm-summary (no divergent definition)** — The `orphan` count and a `contacts_missing_info` figure are **sourced from the same query primitives** as Epic 32 `crm-summary` (`orphan_contacts`, `contacts_missing_info`). Counts MUST match across the rollup, `crm-summary`, and the MCP `gap-analysis` rollup (Story 32.8). There is exactly one definition of each, shared.

3. **Consistency with per-contact analysis** — Each per-`gap_type` count equals the number of contacts for which Story 49.1 `gapAnalysis` would emit that `gap_type`, over the same data (verified by a reconciliation test). The aggregate predicates mirror 49.1's dual-storage decision table (properties OR relations).

4. **Performance via aggregate queries** — Given a 1,000-contact base, `gapRollup()` completes in under 500ms. It MUST use aggregate SQL `COUNT` queries (one per gap_type), **not** a loop calling `gapAnalysis` per contact. (A naive loop at ~300ms each = ~300s — explicitly forbidden.)

5. **Relation-provenance (feature-detected, currently a no-op)** — When an Epic 48 (Story 48.5) structural-vs-inferred relation breakdown is available, the rollup MAY include relation-provenance counts. This is **feature-detected with no hard dependency** — Epic 48 is not built, so the field is omitted cleanly today and nothing in this story implements Epic 48 behavior.

6. **Shape & exposure** — `gapRollup()` returns `ServiceResult<GapRollup>` with snake_case fields (NFR-GA4), exposed on `InsightsService` and surfaced unchanged through `IntelligenceServiceFacade`. Additive only (NFR-GA3).

7. **Determinism (no AI)** — No LLM/AI provider is invoked. Pure aggregate graph reads (NFR-GA5).

## Tasks / Subtasks

- [ ] **Task 1: Define the `GapRollup` type** (AC: 1, 5, 6)
  - [ ] 1.1 In `src/services/kg/IntelligenceService.types.ts`, add:
    `export interface GapRollup { counts: Record<GapType, number>; contacts_missing_info: number; total_contacts: number; relation_provenance?: { structural: number; inferred: number; unknown: number }; }` (snake_case; `GapType` from Story 49.1).
  - [ ] 1.2 Add `gapRollup(): Promise<ServiceResult<GapRollup>>;` to the `IntelligenceService` interface.
- [ ] **Task 2: Extract shared count primitives (single source of truth)** (AC: 2)
  - [ ] 2.1 Create `src/services/kg/intelligence/gapQueries.ts` exporting pure functions that take the raw `BetterSqlite3.Database` and return a number: `countOrphanContacts(db)`, `countContactsMissingInfo(db)`, plus one `count<GapType>(db)` per gap_type (see §3). Lift the EXACT SQL from `crm-summary` for orphan + missing-info.
  - [ ] 2.2 Refactor `src/mcp/plugins/maintenance/tools/crmSummary.ts` so `getOrphanCount`/`getMissingInfoCount` delegate to `countOrphanContacts`/`countContactsMissingInfo` (pass `services.db.db`). Behavior/output unchanged — the existing `crmSummary.test.ts` must still pass (it mocks `db.db.prepare`).
- [ ] **Task 3: Implement `gapRollup()` on `InsightsService`** (AC: 1, 3, 4, 7)
  - [ ] 3.1 Add `async gapRollup(): Promise<ServiceResult<GapRollup>>` wrapped in `safeExecute(...)`. Access the DB via `(this.db as IDatabaseAccess).db` (raw better-sqlite3) — same pattern crm-summary uses.
  - [ ] 3.2 Compute each per-`gap_type` count by calling the shared `gapQueries` functions (aggregate COUNT — no per-contact loop). Build `counts: Record<GapType, number>`.
  - [ ] 3.3 Compute `contacts_missing_info` via the shared `countContactsMissingInfo` (crm-summary parity) and `total_contacts` (reuse `entityService.queryEntities({ entity_types:['Contact'], limit:1, include_count:true })` like crm-summary, or `SELECT COUNT(*)`).
  - [ ] 3.4 For `stale_interaction`, reuse the `STALE_INTERACTION_WINDOW_DAYS` constant from Story 49.1 (import it — do NOT redefine) and the same `participated_in`/`has_note` → `Meeting`/`Call`/`Note` recency predicate, expressed as an aggregate query.
- [ ] **Task 4: Feature-detect Epic 48 relation provenance** (AC: 5)
  - [ ] 4.1 Add a guarded check for an Epic 48 tier breakdown (e.g., a `relations.tier` column / a `RelationTierBackfillService` summary). If unavailable (it is today), omit `relation_provenance` entirely. Do NOT implement Epic 48. One short comment documenting the detection point is enough.
- [ ] **Task 5: Surface via the facade** (AC: 6)
  - [ ] 5.1 Add a `gapRollup()` delegate to `src/services/kg/IntelligenceServiceFacade.ts` calling `this.insightsService.gapRollup()` (mirror the `gapAnalysis`/`generateInsights` delegates).
- [ ] **Task 6: Tests** (AC: 1–4, 7)
  - [ ] 6.1 Unit tests in `tests/unit/services/kg/intelligence/InsightsService.test.ts`: rollup returns a count for every gap_type; counts reflect seeded/mocked data.
  - [ ] 6.2 **Reconciliation test** (the key guardrail): seed a small known dataset; assert `gapRollup().counts.orphan === countOrphanContacts(db)` AND `gapRollup().contacts_missing_info === countContactsMissingInfo(db)` AND, for each gap_type, the rollup count equals the number of contacts for which `gapAnalysis` (49.1) emits that gap. This locks the aggregate and per-contact definitions together.
  - [ ] 6.3 Regression: run the existing `tests/unit/mcp/plugins/maintenance/tools/crmSummary.test.ts` — must still pass after the Task 2 refactor.
  - [ ] 6.4 Perf test (prefer `tests/integration/kg/`): seed ~1,000 contacts; assert `gapRollup()` < 500ms.
  - [ ] 6.5 Determinism: assert no AI path is touched.
  - [ ] 6.6 Run `npm run typecheck`, `npm run lint` (`--max-warnings=0`), affected tests — all pass before marking review.

## Dev Notes

> **The dev agent will have ONLY this file.** Read §2 and §3 carefully — they are the source-of-truth and the perf trap that this story lives or dies on.

### 0. Previous-story intelligence (Story 49.1 — its sibling)

This story is the graph-wide aggregate counterpart of the per-contact `gapAnalysis` you (or a prior run) built in **Story 49.1**. From 49.1 you inherit and MUST reuse:
- `GapType` enum + `GapSignal` interface in `src/services/kg/IntelligenceService.types.ts`.
- The dual-storage **decision table** (a gap is real only when data is absent in BOTH `entity.properties` AND graph relations).
- The exported constant `STALE_INTERACTION_WINDOW_DAYS` (default 90) and the canonical recency predicate (`participated_in`/`has_note` → `Meeting`/`Call`/`Note`, `MAX(created_at)`).
Do not redefine any of these. If 49.1 is not yet merged, implement against its committed story spec (`_bmad-output/implementation-artifacts/49-1-gap-analysis-service-deterministic-per-contact-gap-signals.md`). [Source: that story file]

### 1. Architecture compliance (non-negotiable)

- New method on `InsightsService`, surfaced via `IntelligenceServiceFacade`; `ServiceResult<GapRollup>` via `safeExecute`; snake_case payload; additive only. Same rules as 49.1. [Source: CLAUDE.md; src/services/kg/IntelligenceServiceFacade.ts:365-388]
- DB access: `InsightsService` extends `BaseService`, which stores `this.db` (type `DbParam = IDatabaseAccess | DatabaseService`). For raw aggregate SQL use `(this.db as IDatabaseAccess).db.prepare(sql).get(params)` (synchronous better-sqlite3) — the exact pattern `crm-summary` uses. [Source: src/services/BaseService.ts:52-68; src/types/IDatabaseAccess.ts:20-47; src/mcp/plugins/maintenance/tools/crmSummary.ts:13-23]

### 2. ⚠️ CRITICAL: ONE definition, shared (AC2/AC3 — "reuse, don't duplicate")

Both Epic 49 and Epic 32 mandate a single source of truth. `crm-summary` (Story 32.4, shipped) already defines `orphan` and `contacts_missing_info` as private SQL functions. Do NOT copy that SQL into a second place — **extract it** into `src/services/kg/intelligence/gapQueries.ts` and have BOTH `crm-summary` and `gapRollup` import it.

`crm-summary`'s current definitions (lift verbatim into the shared module):
- **orphan** = `Contact`, `is_current=1`, whose `id` is in NO relation (NOT IN `from_entity_id` ∪ `to_entity_id` of current relations). [Source: src/mcp/plugins/maintenance/tools/crmSummary.ts:26-44]
- **contacts_missing_info** = `Contact`, `is_current=1`, missing BOTH email and phone, read from `properties.emails`/`properties.phones` JSON arrays. [Source: crmSummary.ts:47-65]

The Task 2 refactor is test-safe: the existing `crmSummary.test.ts` mocks `services.db.db.prepare(...).get()`. As long as the shared functions receive `services.db.db` and call `.prepare(sql).get()`, the mock still intercepts and the test passes unchanged. **Run it to prove it.** [Source: tests/unit/mcp/plugins/maintenance/tools/crmSummary.test.ts:17-43]

Note the two distinct metrics (don't conflate them):
- `counts.orphan` and `counts.missing_email`/`counts.missing_phone` are **per-gap_type** counts (the latter two consider properties OR relations, per 49.1's table).
- `contacts_missing_info` is the **crm-summary parity** figure = contacts missing BOTH email AND phone (properties-based). It is intentionally the same metric crm-summary reports, kept for cross-tool reconciliation — NOT the same number as `missing_email + missing_phone`. Document this in a comment so future readers don't "fix" a non-bug.

### 3. ⚠️ CRITICAL: aggregate queries, not a loop (AC4)

The rollup is a set of aggregate `COUNT` queries — one per gap_type — whose predicates mirror 49.1's per-contact decision table (so AC3 reconciles). Sketch (adapt to the live schema; all over `entity_type='Contact' AND is_current=1`):

| `gap_type` | Aggregate predicate (count contacts where…) |
| --- | --- |
| `missing_email` | no `has_email` relation AND no `properties.emails[]` (non-empty) AND no `properties.email` |
| `missing_phone` | no `has_phone` relation AND no `properties.phones[]` (non-empty) AND no `properties.phone` |
| `missing_company_relation` | HAS a role (`properties.job_title`/`current_position`/`title`) AND no `works_at` relation AND no `properties.company`/`company_id` |
| `incomplete_role` | no role AND no company (relation nor property) |
| `missing_linkedin` | no `has_social_profile` relation AND no `properties.linkedin`/`linkedin_url` |
| `stale_interaction` | `MAX(created_at)` over `participated_in`/`has_note` → `Meeting`/`Call`/`Note` is older than `now − STALE_INTERACTION_WINDOW_DAYS`, or there is none |
| `orphan` | in NO relation (reuse shared `countOrphanContacts`) |

- Relation presence: use `NOT IN (SELECT from_entity_id FROM relations WHERE relation_type='…' AND is_current=1)` style sub-queries, mirroring crm-summary's orphan pattern (UNION for both directions where relevant). JSON fields via `json_extract` / `json_array_length` like crm-summary's missing-info query.
- Keep predicates aligned with 49.1 EXACTLY — the reconciliation test (Task 6.2) will fail if they drift. That test is the whole point of "no divergent definition".
- Performance: ~9 indexed COUNT queries over 1,000 contacts is well within 500ms. Stay on aggregate SQL; do not materialize per-contact `GapSignal[]`.

### 4. Feature-detection for Epic 48 (AC5) — do NOT build Epic 48

Epic 48 (two-tier relation wiring) is **not implemented** (no `tier`/provenance column or service exists; it is absent from sprint-status). So today there is nothing to detect — omit `relation_provenance`. Write a small guarded check (e.g., does a `tier` column exist on `relations`, or is a tier-summary service present?) that returns the breakdown only when present, else leaves the field undefined. This satisfies "feature-detected, no hard dependency" without creating an Epic 48 dependency. [Source: _bmad-output/planning-artifacts/epics/epic-48-two-tier-relation-wiring.md#Story 48.5 — "expose the breakdown to Epic 49 consumers"; epic-48 status: draft/unbuilt]

### 5. Reuse existing primitives — do NOT reinvent

- `crm-summary` orphan/missing-info SQL (extract & share — §2).
- `entityService.queryEntities({ entity_types:['Contact'], include_count:true })` for `total_contacts` (crm-summary uses this exact call). [Source: crmSummary.ts:98-117]
- 49.1's `STALE_INTERACTION_WINDOW_DAYS` + recency predicate; `EntityCacheService.recalculateActivityFields` remains the canonical recency definition. [Source: src/services/kg/cache/EntityCacheService.ts ~L217-248]

### 6. Downstream contract

- **MCP Story 32.8** `gap-analysis` (no `contact_id`) returns the graph-wide rollup "reusing the same primitives as `crm-summary` so figures reconcile across tools" — it will call `gapRollup()`. Keep `GapRollup` snake_case and stable; ensure it works headlessly (no Electron-only globals; only `this.db` + `entityService`). [Source: _bmad-output/planning-artifacts/epics/epic-32-mcp-server.md#Story 32.8 L442-466]
- **Story 49.5** "What to Fix" surface and **Story 49.3** IPC/UI consume this via the facade. Don't reshape `GapRollup` for UI here — that's their job. [Source: epic-49-profile-gap-analysis.md]

### 7. Testing standards

- Vitest; unit tests under `tests/unit/services/kg/intelligence/` (extend `InsightsService.test.ts`). For DB-backed aggregate assertions, a real seeded SQLite in `tests/integration/kg/` is cleaner than mocking `prepare().get()` for every query — prefer integration for the reconciliation + perf tests, unit for shape.
- The **reconciliation test (6.2) is mandatory** — it is the contract that AC2/AC3 depend on. Seed contacts with known, varied gaps; cross-check rollup vs `crm-summary` primitives vs aggregated per-contact `gapAnalysis`.
- Regression-run `crmSummary.test.ts` after the Task 2 refactor (6.3).

### Project Structure Notes

- New symbols + one new pure-helper module (`gapQueries.ts`); a behavior-preserving refactor of `crmSummary.ts`. No migrations, no new deps. Aligns with the 7-service-facade + repository architecture. [Source: CLAUDE.md#Architecture]
- The `crmSummary.ts` refactor crosses the `src/mcp` → `src/services/kg` boundary by importing a pure helper. This is acceptable (the tool already deep-accesses `services.db.db`); keep the helper dependency-free (just SQL over a `Database`). Do not import `InsightsService` into the MCP tool.
- `'Call'` is a valid runtime entity type (used by the recency predicate) though absent from `ENTITY_KINDS`; match by string. Out of scope to change `entityType.ts`.

### Git Intelligence

- Branch `claude/zen-mccarthy-v2qr7b`. Epic 49 authored in commit `4e01a98`. Immediately prior work in this branch: Story 49.1 (`9b495ab`) created the per-contact `gapAnalysis` foundation this story aggregates. No other 49.x implementation exists.
- Model your code/tests on: Story 49.1 (`InsightsService.gapAnalysis`), the MCP `crm-summary` tool (Story 32.4) and its test, and `EntityCacheService` recency. All cited above.

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-49-profile-gap-analysis.md#Story 49.2] — story definition, ACs, FR/NFR map.
- [Source: _bmad-output/implementation-artifacts/49-1-gap-analysis-service-deterministic-per-contact-gap-signals.md] — `GapType`/`GapSignal`, decision table, `STALE_INTERACTION_WINDOW_DAYS`, recency predicate.
- [Source: src/mcp/plugins/maintenance/tools/crmSummary.ts:26-65,98-136] — orphan/missing-info SQL to extract & share; `total_contacts` pattern.
- [Source: tests/unit/mcp/plugins/maintenance/tools/crmSummary.test.ts] — refactor-safety contract (mocks `db.db.prepare`).
- [Source: src/services/kg/IntelligenceService.types.ts] — where `GapRollup` + interface method go.
- [Source: src/services/kg/intelligence/InsightsService.ts] — host service; `safeExecute`/`ServiceResult` usage; `this.db` access.
- [Source: src/services/kg/IntelligenceServiceFacade.ts:365-388] — delegate pattern.
- [Source: src/types/IDatabaseAccess.ts:20-47] — DB query API (`.db`, `.prepare`, `.all`, `.get`).
- [Source: src/services/BaseService.ts:52-68] — `this.db` field + `DbParam` type (cast needed for raw access).
- [Source: _bmad-output/planning-artifacts/epics/epic-32-mcp-server.md#Story 32.8] — downstream rollup consumer + reconciliation requirement.
- [Source: _bmad-output/planning-artifacts/epics/epic-48-two-tier-relation-wiring.md#Story 48.5] — relation-provenance breakdown (feature-detected; unbuilt).
- [Source: CLAUDE.md] — naming, architecture, soft-delete, options-object/max-params, verify-before-done.

## Dev Agent Record

### Agent Model Used

{{agent_model_name_version}}

### Debug Log References

### Completion Notes List

### File List
