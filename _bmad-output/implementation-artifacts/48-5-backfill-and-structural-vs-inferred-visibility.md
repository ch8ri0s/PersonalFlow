# Story 48.5: Backfill & Structural-vs-Inferred Visibility

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user with an existing contact base,
I want my existing relationships labelled by tier and a summary of how many are structural vs inferred,
so that the new provenance applies retroactively and I can gauge graph trustworthiness.

**Epic context:** Stories 48.1–48.4 apply the tier only to relations created AFTER the epic ships. Story 48.5 closes the gap: an idempotent, throttled backfill runs at app start and tags pre-existing relations with a tier — `'structural'` when `(from, to, type)` matches a deterministic structural rule and source, otherwise `'inferred'` or `'unknown'` where the source cannot be determined. It also exposes a structural-vs-inferred count to the relationship summary and to downstream consumers (Epic 49 gap analysis, MCP `gap-analysis` tool / Story 32.8).

**Audience:** Backend. New app-start service + summary/aggregate query extension. Renderer consumption of the counts is downstream (Epic 49); this story only exposes them.

**FRs covered:** FR-RT7 (backfill tags existing relations with a tier and exposes a structural-vs-inferred breakdown).
**Depends on:** Stories 48.1, 48.4.

## Acceptance Criteria

1. **AC1 — Backfill tags legacy relations by rule.** Given relations created before this epic shipped (no `tier` recorded), when the backfill runs at app start (idempotent, throttled), then relations whose `(from, to, type)` matches a deterministic structural rule and source are tagged `tier: 'structural'`, all remaining relations are tagged `tier: 'inferred'` or `tier: 'unknown'` where source cannot be determined, and the backfill is idempotent across restarts and never blocks app launch.

2. **AC2 — Structural-vs-inferred counts in the summary.** Given the backfill has completed, when I open the relationships summary (or `crm-summary` consumers), then I can see counts of structural vs inferred relations, and the breakdown is available to the gap-analysis surface (Epic 49) and the MCP `gap-analysis` tool (Story 32.8).

3. **AC3 — Error isolation, no retry storm.** Given a backfill error on a specific relation, when processing continues, then the failed relation is left untagged (not retried in a storm) and logged, and other relations are unaffected.

4. **AC4 — Idempotency seal.** Given the backfill runs, restarts, and runs again, when it re-scans, then already-tagged relations are excluded by the query (only rows with no `tier` are eligible), so the loop terminates naturally and no relation is re-tagged or double-counted.

5. **AC5 — Tagging rule correctness.** A legacy relation is tagged `'structural'` ONLY when BOTH (a) its `relation_type` is a structurally-owned type (`structuralRelationTypes()` from Story 48.1) AND (b) its `source` indicates an import/manual structural origin (e.g. `'linkedin-import'`, `'csv-import'`, `'apple-contacts'`, `'gmail-import'`, `'manual'`). A relation of a structurally-owned type with an inference source (e.g. `PROMOTED_RELATION_SOURCE`) is tagged `'inferred'`. A relation whose source is null/unrecognized is tagged `'unknown'`.

6. **AC6 — Non-blocking, low-priority, throttled.** The backfill yields between chunks and runs at low priority so foreground create/update events win; it does not block app launch (fire-and-forget with a caught rejection, mirroring `EmbeddingBackfillService`).

7. **AC7 — Build + tests gate.** `npm run typecheck`, `npm run lint`, and `npm run test:unit` all pass (0 errors, 0 warnings).

## Tasks / Subtasks

- [ ] **Task 1 — `RelationTierBackfillService`** (AC: 1, 3, 4, 5, 6)
  - [ ] 1.1 Create `src/services/kg/relations/RelationTierBackfillService.ts` modeled on `src/services/kg/embedding/EmbeddingBackfillService.ts` (idempotent, paginated, throttled, low-priority, not-auto-retried). Constructor takes narrow deps: a relation repository/reader that can page over relations lacking a tier, and the `structuralRelationTypes()` set. Public: `backfillAll(): Promise<void>`.
  - [ ] 1.2 Eligibility query: page over `relations` where `is_current`/not-deleted AND `properties` has no `tier` key (`json_extract(properties,'$.tier') IS NULL`). This natural-exclusion is the idempotency seal (AC4) — once a relation is tagged, it drops out of the eligible set. Follow the `EmbeddingBackfillService` chunked-cursor pattern; yield between chunks (`interChunkDelayMs`) so the UI is never blocked (AC6).
  - [ ] 1.3 Per relation, compute the tier via a pure classifier `classifyLegacyTier(relation): RelationTier` (AC5): structural iff `structuralRelationTypes().has(type)` AND `isStructuralSource(source)`; else inferred iff source is a known inference source OR type is an inference-only type (`met_at`, `reports_to`, `manages`, `colleague_of`); else `'unknown'`. Keep the source-classification list in one place (`structuralRelationRules.ts` or a sibling), not inlined.
  - [ ] 1.4 Write the tier into `properties.tier` (same storage as Story 48.1 — NO new column) via a targeted update that ONLY sets the tier key and does not clobber other properties (read-modify-write the properties JSON, or `json_set(properties,'$.tier', ?)`). Do NOT route through the full relation-create path (no new observation/audit per backfilled row — this is a silent tagging, not a create event). Confirm this with the architect (see Open Questions) — if provenance observations ARE wanted for backfilled rows, gate them behind a flag to avoid a write storm.
  - [ ] 1.5 Error isolation (AC3): wrap each relation's tagging in try/catch; on failure, `logger.warn` (counts only, no PII) and leave the relation untagged so it is NOT retried this run (it remains eligible next launch, but a persistent failure will not storm because the run is throttled and one-pass). Do NOT re-enqueue failed rows in a tight loop.
  - [ ] 1.6 Schedule at app start next to the embedding backfill in `src/electron/initialization/intelligence-services.ts` (~line 245): `void relationTierBackfill.backfillAll().catch((error) => logger.warn('Relation tier backfill failed', { error: … }));`. Fire-and-forget, caught rejection (AC6).

- [ ] **Task 2 — Structural-vs-inferred counts in the summary** (AC: 2)
  - [ ] 2.1 Add a `structuralCount` / `inferredCount` / `unknownCount` (and total) breakdown to the relationship aggregate. Extend the existing summary query in `src/services/kg/relationship/RelationshipQueryService.ts` (`getRelationshipStats` returns `{ total, byType, incoming, outgoing }`) OR add a dedicated `getTierBreakdown()` that counts via `json_extract(properties,'$.tier')`. Prefer a dedicated method to avoid widening `getRelationshipStats`'s contract for all its callers (MEMORY: "Narrow handler-service interfaces").
  - [ ] 2.2 Expose the breakdown through the metrics/summary handler (`src/electron/handlers/migrated/metricsHandlers.ts`) so `crm-summary` consumers can read it. Follow the existing IPC channel + preload transform pattern (snake→camel; counts are numbers so they survive, but the response key shape must match consumers — MEMORY: "client transform must match consumer key shape").
  - [ ] 2.3 Make the breakdown available to Epic 49 (profile gap analysis) and the MCP `gap-analysis` tool (Story 32.8). This is a consumer-exposure task: ensure the count-provider method is importable/callable from those surfaces (do NOT implement Epic 49/32.8 UI here — just make the data reachable, and note the integration point).

- [ ] **Task 3 — Tests** (AC: 1, 3, 4, 5)
  - [ ] 3.1 `tests/unit/services/kg/relations/RelationTierBackfillService.test.ts` — seed legacy relations (no tier) with varied `(type, source)`; assert: structurally-owned type + import source → `'structural'`; structurally-owned type + inference source → `'inferred'`; inference-only type → `'inferred'`; null/unknown source → `'unknown'`; already-tagged rows are skipped (AC4); a row that throws on update is left untagged and does not abort the run (AC3); properties other than `tier` are preserved (Task 1.4).
  - [ ] 3.2 `tests/unit/services/kg/relations/classifyLegacyTier.test.ts` — pure-function table test covering the full `(type, source)` matrix (AC5).
  - [ ] 3.3 **Idempotency-across-restarts test (AC4, non-negotiable):** run `backfillAll` twice against the same store; assert the second run tags zero rows and counts are stable. Mirror the seal MEMORY: "Backfill idempotency seal".
  - [ ] 3.4 `tests/unit/services/kg/relationship/getTierBreakdown.test.ts` — counts reflect seeded tiers including legacy `unknown`; the query uses `json_extract` and matches the tier written by Task 1.4 (regression guard against a JSON-path mismatch).
  - [ ] 3.5 Mock setup per `personalflow-testing` (SQLite `IDatabaseAccess`, no real DB in unit; use the seeder split — MEMORY: "Test seeders split SQLite write vs canonical types").

- [ ] **Task 4 — Verify** (AC: 7)
  - [ ] 4.1 `npm run typecheck` → 0 errors. `npm run lint` → 0 warnings. `npm run test:unit` → green (this is the epic's final verify gate, per epic Task 5.5).

## Dev Notes

### Previous Story Intelligence (Stories 48.1, 48.4)

- **48.1** — `tier` (`'structural'|'inferred'|'unknown'`) is stored in `properties.tier` JSON (NO `tier` column) and hydrated onto `Relation.tier` on read. `structuralRelationTypes()` returns the structurally-owned type set. **This story reuses BOTH: the JSON storage location for tagging, and the type set for classification.** The `'unknown'` literal was declared in 48.1 specifically for this backfill.
- **48.4** — created relations already carry tier + a `'relation_provenance'` observation. Backfill is for LEGACY rows only (created before the epic). Backfill does NOT re-create relations and (per Task 1.4 / Open Question) does not emit a provenance observation per row by default — it is a silent tagging, distinct from a create event, to avoid an observation-write storm over the whole existing graph.
- **Storage decision carried from 48.1 Open Question #1:** tier is JSON, counted via `json_extract(properties,'$.tier')`. If that count query is too slow at scale, THIS is the story where a generated `tier` column + index would be introduced (the backfill would then populate the column). Flagged below.

### Backfill pattern to mirror (do NOT reinvent)

`src/services/kg/embedding/EmbeddingBackfillService.ts` (Story 45.5) is the template:

- Runs once on app start, scheduled in `src/electron/initialization/intelligence-services.ts` (~line 245, `void backfill.backfillAll().catch(...)`).
- **Idempotent by natural exclusion:** the paginated eligibility query excludes already-processed rows (embedding: `findWithoutEmbeddings` excludes pending/ready/failed; here: exclude rows where `properties.tier` is set). The loop terminates as each chunk drains the eligible set.
- **Never blocks UI:** yields between chunks, low priority, foreground events win.
- **Not auto-retried on failure** to avoid storms (embedding excludes `status='failed'`; here, a failed tag stays eligible next launch but is not retried within the run).
- Narrow `EmbeddingEnqueuer` interface precedent → define an equally narrow reader/updater interface for relations so a future repo refactor trips the compiler at one call site.

### Tagging rule (AC5) — the classifier

`classifyLegacyTier(relation)`:

- `structural` iff `structuralRelationTypes().has(relation.relation_type)` AND `isStructuralSource(relation.source)` where structural sources are the import/manual set (`'linkedin-import'`, `'csv-import'`, `'apple-contacts'`, `'gmail-import'`, `'manual'`, and any additional connector sources from Story 48.2).
- `inferred` iff the source is a known inference source (`PROMOTED_RELATION_SOURCE` from co-attendance, or the Epic 11 inference source) OR the type is inference-only (`met_at`, `reports_to`, `manages`, `colleague_of`).
- `unknown` otherwise (null/unrecognized source on a non-inference-only type).

Keep the source lists co-located with the registry (`structuralRelationRules.ts`) so Story 48.2's connector `source` strings and this classifier cannot drift (MEMORY: "Grep on `from.*types/X` misses sibling `./X`" — single source of truth prevents silent divergence).

### Anti-patterns to avoid (MEMORY-derived)

- **"Backfill idempotency seal"** — the eligibility query IS the seal; do not add a separate "already ran" flag that could desync. Once `tier` is set, the row is excluded.
- **"Paginated backfill flips status BEFORE enqueue"** — analogue: write the tier as the terminal step per row; a crash mid-run leaves untagged rows eligible next launch (safe), never half-tagged.
- **"replace_all:true strips load-bearing assertions"** — when writing `tier` into properties, use `json_set`/read-modify-write; NEVER overwrite the whole `properties` blob (Task 1.4 explicitly preserves other keys — Test 3.1 guards it).
- **"Test-setup CREATE TABLE masks missing prod migrations"** — this story adds NO migration (JSON storage). If the architect chooses the generated-column route instead, that migration must be a real forward migration (MEMORY: "Fix shipped migrations forward, not in place").
- **"client transform must match consumer key shape"** — the tier-count response keys must match what Epic 49 / MCP gap-analysis read.

### What this story does NOT do

- ❌ No renderer UI for the counts — Epic 49 owns the gap-analysis surface; this story only exposes the data.
- ❌ No re-creation of relations, no per-row provenance observation by default (silent tagging).
- ❌ No new relation types, no change to structural wiring / inference gating / indicators.
- ❌ No schema migration (unless the architect elects the generated-column route — see Open Questions).

### Project Structure Notes

Files to CREATE:

- `src/services/kg/relations/RelationTierBackfillService.ts`
- `classifyLegacyTier` + `isStructuralSource` (in `structuralRelationRules.ts` or a sibling `structuralSources.ts`)
- `tests/unit/services/kg/relations/RelationTierBackfillService.test.ts`
- `tests/unit/services/kg/relations/classifyLegacyTier.test.ts`
- `tests/unit/services/kg/relationship/getTierBreakdown.test.ts`

Files to UPDATE:

- `src/electron/initialization/intelligence-services.ts` — schedule the backfill (~line 245, next to embedding backfill).
- `src/services/kg/relationship/RelationshipQueryService.ts` — add `getTierBreakdown()` (or extend stats).
- `src/electron/handlers/migrated/metricsHandlers.ts` — expose the breakdown to `crm-summary` / gap-analysis consumers.
- `src/services/kg/relations/structuralRelationRules.ts` — add the source-classification lists (single source of truth shared with Story 48.2 connector sources).

NO file should be moved, renamed, or split as part of this story.

### References

- Epic file: `_bmad-output/planning-artifacts/epics/epic-48-two-tier-relation-wiring.md` § "Story 48.5"
- Previous stories: `48-1-...md`, `48-4-...md`
- Backfill template: `src/services/kg/embedding/EmbeddingBackfillService.ts`; scheduling in `src/electron/initialization/intelligence-services.ts` (~line 245)
- Type set + JSON storage: `src/services/kg/relations/structuralRelationRules.ts`, `RelationshipService.types.ts` (48.1)
- Summary/stats: `src/services/kg/relationship/RelationshipQueryService.ts` → `getRelationshipStats`; `src/electron/handlers/migrated/metricsHandlers.ts`
- Inference source constant: `PROMOTED_RELATION_SOURCE` in `src/services/kg/relationship/RelationshipInferenceService.types.ts`
- Consumers: Epic 49 (`epic-49-profile-gap-analysis.md`), MCP `gap-analysis` Story 32.8 (`epic-32-mcp-server.md`)
- Relations schema: `src/database/migrations/20251001000000-create-kg-core-tables.ts`
- Testing skill: `.claude/skills/personalflow-testing`
- CLAUDE.md → "Soft Delete" (is_current), "Database"

## Open Questions for Architect (resolve before merging the story PR)

1. **JSON `properties.tier` vs. generated `tier` column.** This story tags into `properties.tier` and counts via `json_extract` (no migration, consistent with 48.1). If the structural-vs-inferred count must be indexed/fast over a large graph, introduce a generated `tier` column + index HERE and have the backfill populate it. Confirm which — it changes Task 1.4 and Task 2.1.
2. **Provenance observation for backfilled rows?** Default is silent tagging (no per-row observation) to avoid a write storm over the entire existing graph. If NFR-RT4 is read to require an observation for EVERY structural/inferred relation (including retroactively tagged ones), gate it behind a batched/throttled write. Confirm the intended reading.
3. **Ambiguous legacy sources.** Some legacy relations may have `source: 'manual'` on a structurally-owned type that was actually hand-created in the UI (genuinely structural) vs. `source: null` on an old import. Confirm the `'unknown'` fallback is acceptable for null-source rows rather than a best-effort structural guess (guessing risks a false "verified" badge from Story 48.4).

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

Ultimate context engine analysis completed - comprehensive developer guide created.

### File List
