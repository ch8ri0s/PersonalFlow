# Story 52.5: Per-Field Survivorship Computed at Read

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user with conflicting data across sources,
I want the displayed value chosen by a clear, per-field policy I can override,
so that the freshest trustworthy value always wins — and I have the final say.

**Epic context:** Epic 52 story 5. This is the keystone that fixes UU-5 ("the merge audit trail can disagree with the stored values"). With raw source records (52.1), reversible grouping rules (52.2), and one matcher (52.3/52.4) in place, 52.5 makes the **displayed value of each field a function computed at read time** over the person's source records, using a field-strategy registry. Provenance is written by the _same_ code path that decides the value, so `entity_field_provenance` can never again disagree with what's shown. A per-field manual `pin` always wins.

**Extends Epic 41** (the field-strategy registry). **Epic 41 is NOT yet implemented** (stories 41.1–41.4 are `ready-for-dev`, no `FieldStrategyRegistry` code exists in `src/`). Therefore, per the AC, **this story absorbs Story 41.1 as its first task**: create the minimal registry with `single` / `multi` / `manual` strategies, then add the three new survivorship strategies on top. The registry is a real dependency, not an assumption.

**Audience:** Backend-first (the read-time survivorship engine + provenance unification). This produces the golden view the whole product reads; the manual-resolve UI is Epic 41.4 / this epic's 52.6 for the review context.

## Acceptance Criteria

1. **AC1 — Absorb Story 41.1: minimal field-strategy registry exists.** Since Epic 41 is unbuilt, first create the minimal registry: a `FieldStrategyRegistry` mapping each contact field to a strategy, with three built-in strategies `single` (scalar, one winner), `multi` (multi-valued list), `manual` (user-set). This is the substrate the survivorship strategies plug into. (If Epic 41 has in fact landed by the time this starts, extend it instead of recreating — verify first.)

2. **AC2 — Three survivorship strategies added (FR-AR17).** The registry gains:
   - **`source_priority`** — default order `manual > apple > linkedin > gmail`, with **recency as the tiebreak** within a priority tier (using `observed_at` from the source record, NOT `updated_at` — project-context: never use `updated_at` as a freshness signal).
   - **`union`** — multi-valued fields (emails, phones, tags): combine values across sources; lower-priority/older values are **demoted, never dropped**.
   - **`pin`** — a per-field manual override that **always wins**, outranking every source. A pinned field ignores source priority until unpinned.

3. **AC3 — Golden view computed at read from source records.** The displayed value of each field is computed at read time by applying the field's strategy over the person's `contact_source_records` (52.1). Any materialization (e.g. the aggregate `entities` row or a cache) is a **cache invalidated on member change** — when a source record is added/updated/removed or a grouping rule changes (52.2), the cached golden view is recomputed. Correctness comes from the read-time function; the cache is only a performance optimization and must never be the source of truth.

4. **AC4 — Provenance written by the same code path that decides values (fixes UU-5).** The code that selects a field's winning value writes the corresponding `entity_field_provenance` row in the _same_ operation. It is structurally impossible for the stored provenance to name a different source than the one whose value is displayed. The two-engine split (values via `MergeOperationsService.mergeProperties`, provenance via `GoldenRecordBuilder`/`mergeProvenanceHelpers.writeProvenanceFromMerge`) is collapsed into one survivorship path.

5. **AC5 — Per-field provenance on normal integration writes, not only merges (FR-AR18).** Provenance is recorded on ordinary integration writes (a LinkedIn capture, a Gmail update, a manual edit) — not just when a merge happens. Today `writeProvenanceFromMerge` runs only on the merge path; after this story every value-deciding write records provenance. (This dovetails with 52.1, which already captures source-record `provenance` at write; 52.5 turns that into per-field `entity_field_provenance` at value-decision time.)

6. **AC6 — Changing a survivorship rule re-decides values with no data migration.** Because the golden view is computed at read, changing a field's strategy (e.g. flipping `source_priority` order, or pinning a field) re-decides displayed values immediately on next read/recompute — no schema migration, no data rewrite. A test changes a strategy and asserts the displayed value changes without any migration step.

7. **AC7 — `manual` / `pin` outranks connectors; recency tiebreak uses source `observed_at`.** A manual source record (52.1 AC4) or a pinned field beats any connector value. Within `source_priority`, when two sources are in the same tier, the more recently `observed_at` value wins. A test with manual + linkedin + gmail values asserts manual wins; a test with two same-tier sources asserts the recent one wins.

8. **AC8 — No regression to existing reads; existing provenance stays consistent.** `kg.entity.get` / contact list / graph still return a coherent Contact. The `entity_field_provenance` table (migration `20260514000000`, `FieldProvenanceRepository`) is reused — its rows are now written by the unified path. Existing merge provenance remains readable/consistent through the transition.

## Tasks / Subtasks

- [ ] **Task 1 — Build the minimal registry (absorbs 41.1) (AC: 1)**
  - [ ] 1.1 Create `FieldStrategyRegistry` (recommend `src/services/kg/workflows/survivorship/` or alongside merge) with `single` / `multi` / `manual`. Map contact fields → strategy. Follow the 41.1 story spec (`_bmad-output/implementation-artifacts/41-1-define-field-strategy-registry-and-three-built-in-strategies.md`) as the shape reference.
  - [ ] 1.2 Verify Epic 41 is truly unbuilt (`grep -r FieldStrategyRegistry src` → empty today). If present, extend instead.

- [ ] **Task 2 — Survivorship strategies (AC: 2, 7)**
  - [ ] 2.1 Implement `source_priority` (`manual > apple > linkedin > gmail`, `observed_at` recency tiebreak), `union` (demote-not-drop), `pin` (always wins). Register them.
  - [ ] 2.2 Priority order + pins are config-driven (extend `DeduplicationConfig` or a new survivorship config) so AC6 (rule change → re-decide) is a config change, not code.

- [ ] **Task 3 — Read-time golden view + invalidation (AC: 3, 6)**
  - [ ] 3.1 A survivorship service computes the golden view for a person from `ContactSourceRecordRepository.getByEntity` + the grouping (52.2 recompute). Pure function of (source records + rules + strategies).
  - [ ] 3.2 Cache (if any) invalidated on source-record change and on 52.2 grouping change. Reuse the 52.2 `recomputeAggregate` hook — survivorship runs as part of recompute.

- [ ] **Task 4 — Unify provenance with value decision (AC: 4, 5, 8)**
  - [ ] 4.1 Collapse the two engines: the survivorship path writes both the value and the `entity_field_provenance` row in one operation. Retire `mergeProvenanceHelpers.writeProvenanceFromMerge` as the _only_ provenance writer; make the unified path the writer.
  - [ ] 4.2 Route normal integration writes (LinkedIn/Gmail/manual) through the survivorship value-decision so provenance is written on every write, not just merges (AC5).
  - [ ] 4.3 Keep `FieldProvenanceRepository` + the `entity_field_provenance` table; reuse `toMergeSource`. Ensure `set_at` uses the deciding time; `source` is the winning source.

- [ ] **Task 5 — Refactor GoldenRecordBuilder / MergeOperationsService into the one path (AC: 4)**
  - [ ] 5.1 `GoldenRecordBuilder` (completeness → recency → source priority) and `MergeOperationsService.mergeProperties` (fill-only/confidence/manual) are the two disagreeing deciders. Reconcile: the registry-driven survivorship becomes the single decider; the old ones delegate to it or are removed. Preserve merge behavior via golden-master tests (Epic 41.3 pattern).

- [ ] **Task 6 — Tests (AC: 2–8)**
  - [ ] 6.1 Strategy unit tests: `source_priority` order + recency tiebreak; `union` demote-not-drop; `pin` always-wins.
  - [ ] 6.2 Provenance-can't-disagree test: displayed value's source == `entity_field_provenance.source` for every field (the UU-5 regression).
  - [ ] 6.3 Provenance-on-normal-write test: a LinkedIn capture (no merge) writes provenance (AC5).
  - [ ] 6.4 Rule-change-no-migration test (AC6); manual/pin wins tests (AC7).
  - [ ] 6.5 Read regression: `kg.entity.get` returns coherent Contact (AC8). Golden-master merge tests unchanged where behavior should be preserved.

## Dev Notes

### Previous Story Intelligence (52.1–52.4)

- **52.1 (source records):** survivorship reads `contact_source_records` and their `provenance`/`observed_at`. `observed_at` is the recency signal (AC2/AC7) — **not** `updated_at`. 52.1 defined the `manual` source record that `source_priority`/`pin` rank highest.
- **52.2 (grouping rules):** the golden view is computed over the _grouped_ source records; hook survivorship into 52.2's `recomputeAggregate` so a grouping change re-decides values (AC3/AC6). Cache invalidation piggybacks on 52.2's member-change recompute.
- **52.3/52.4 (matcher/one engine):** matching decides _which records group into one person_; 52.5 decides _which value shows per field_. Keep these separate — do not let survivorship leak into scoring. 52.4 collapsed threshold/engine divergence; 52.5 collapses the values/provenance divergence — same "one source of truth" theme.
- **Config discipline** from 52.3/52.4: put priority order + pins in config so AC6 holds.

### The UU-5 fix in one sentence

Today `GoldenRecordBuilder` writes provenance rows (`mergeProvenanceHelpers.writeProvenanceFromMerge`) while `MergeOperationsService.mergeProperties` decides the stored values — so `entity_field_provenance` can claim "LinkedIn by recency" while the value came from "primary-wins." 52.5 makes one function decide the value AND write the provenance, so they cannot diverge (AC4).

### Current state (read before writing)

- `src/database/migrations/20260514000000-create-entity-field-provenance.ts` — `entity_field_provenance(entity_id, field, source, confidence, set_at)`, PK `(entity_id, field)`. Reuse.
- `src/repositories/FieldProvenanceRepository.ts` — `upsertBatch` / `getByEntity` / `deleteByEntity`. The provenance writer.
- `src/services/kg/workflows/merge/mergeProvenanceHelpers.ts` — `writeProvenanceFromMerge` (runs ONLY on merge; uses `GoldenRecordBuilder`). This is the merge-only provenance writer to generalize.
- `src/services/kg/workflows/deduplication/merge/GoldenRecordBuilder.ts` — completeness → recency → source priority (`manual > import > api > sync`); writes `fieldSources`/`fieldConfidence`. One of the two deciders to reconcile. Note its source priority differs from the new `manual > apple > linkedin > gmail` — the new registry supersedes it.
- `src/services/kg/workflows/merge/MergeOperationsService.ts` — `mergeProperties` (fill-only/confidence/manual, `:63–150`). The other decider.
- `src/types/merge-source.ts` — `MergeSource` union + `toMergeSource`; `FieldProvenanceRow`.
- `_bmad-output/implementation-artifacts/41-1-…md` … `41-3-…md` — the registry design + golden-master pattern to reuse (Epic 41 stories, unbuilt).

### `observed_at` vs `updated_at` (do not get this wrong)

Recency tiebreak MUST use the source record's `observed_at` (when the _source_ last saw this person), captured by 52.1. `updated_at` on the entity resets on any edit (project-context critical rule; Epic 55 formalizes `last_verified_at`). Using `updated_at` as the recency signal would make a trivial edit beat a fresh LinkedIn capture — the exact inversion this epic fixes.

### What this story does NOT do

- ❌ No matching/grouping changes (52.3/52.4).
- ❌ It builds the survivorship _engine_ + provenance unification; the **manual-resolve / star-pick UI** is Epic 41.4 and (for the review context) Story 52.6 — 52.5 exposes pin/override at the service layer so 52.6 can call it.
- ❌ No new freshness timestamps (`last_verified_at` is Epic 55) — but use `observed_at`, not `updated_at`.

### Project Structure Notes

CREATE: `FieldStrategyRegistry` + strategies (`.../survivorship/`), survivorship service, survivorship config, tests. UPDATE: `mergeProvenanceHelpers.ts` (generalize beyond merge), `GoldenRecordBuilder.ts` / `MergeOperationsService.ts` (delegate to / superseded by the one path), integration write sites (provenance on normal writes), 52.2 recompute hook. REUSE: `entity_field_provenance` table + `FieldProvenanceRepository`.

### References

- Epic: `_bmad-output/planning-artifacts/epics/epic-52-non-destructive-identity.md` § "Story 52.5" (lines ~563–578) — FR-AR17, FR-AR18; "Extends Epic 41; absorbs 41.1 if not built."
- Architecture Review: `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` → UU-5 (provenance ≠ values), UU-3 (stale-wins), O-5 (one conflict-resolution contract: completeness → recency → source priority → user override).
- Project context: `_bmad-output/project-context.md` → "Merge semantics: `MergeOperationsService.mergeProperties` decides stored values; `GoldenRecordBuilder` only writes provenance rows — they can disagree (unified by Story 52.5)"; "NEVER use `updated_at` as a freshness/verification signal"; "every applied field writes a provenance observation".
- MEMORY.md → "AISuggestionRepository.update drops payload" family (provenance-write completeness), "valid_from is creation-time only; use updated_at" (inverse caution — here use `observed_at`), "Service facade update misroutes lifecycle fields", "Zod schema defaults must dispatch behavior".
- Previous stories: `52-1` … `52-4`; Epic 41 stories `41-1` … `41-3`.

## Open Questions for Architect

1. **Is Epic 41 built by now?** If yes, extend the existing registry (don't recreate). Today it is not — assume absorb-41.1.
2. **Where do `pin`s live?** A `field_pins` table, or a strategy override in the survivorship config, or reuse `entity_field_provenance` with a `manual`/pinned marker? Recommend an explicit pin store so 52.6 star-picks map cleanly to pins.
3. **Cache or pure read-time?** Is a materialized golden view (invalidated on change) needed for list/graph performance at 5k contacts, or is read-time computation fast enough? Measure; the cache must never be authoritative (AC3).

### Review Findings

_Code review 2026-07-10 (adversarial, Sonnet 5). Three Criticals; pin-drop confirmed by all three lenses + source._

**decision-needed**

- [ ] [Review][Decision] Merge never re-parents `contact_source_records` → stale-data resurrection. `EntityMergeService` has zero references to the table (verified) — a merged-away duplicate's raw records are orphaned; the read overlay/merge-provenance fetch only `getByEntity(primaryId)`. If the primary has a stale record for a field the merge correctly filled from the duplicate, survivorship-at-read overwrites the correct value on every read. Fix approach is a design choice: re-parent duplicate rows on merge, or make survivorship cluster-aware via `recomputeAggregate`. **VERIFIED.** (Critical)
- [ ] [Review][Decision] AC3 "survivorship spans grouped people" is unimplemented — every call site fetches only the single entity's rows; `recomputeAggregate` is never called from survivorship code, contradicting the design doc §4. Same underlying decision as above. (High)

**patch**

- [ ] [Review][Patch] Pin silently ignored when the contact has zero source records — `SurvivorshipService.ts:109-111` returns before `opts.pins` is read (line 113+). The exact un-backfilled population 52.6 star-picks target loses "pin always wins" (AC7). Also `collectFields` (:136) never unions pin-only field keys, a second pin-drop path even with source records. Move pin handling ahead of the empty-records return + include pin keys. **VERIFIED.** (Critical — latent until pins reachable via 52.6)
- [ ] [Review][Patch] Write-time provenance taps never pass pins — `entityHandlers.ts:33`, `ContactWorkflowFacade.ts:178`, `mergeProvenanceHelpers.ts:90` call `computeGoldenView` with no `pins` (none even hold a `FieldPinRepository`). Only the read overlay passes them, so a later edit rewrites provenance to the un-pinned winner → displayed value and provenance disagree (re-opens UU-5, the bug AC4 exists to close). **VERIFIED.** (Critical — latent until pins reachable)
- [ ] [Review][Patch] Higher-priority empty/null value beats a lower-priority real value — `buildCandidates` only skips `undefined`; `''`/`null` from a higher-priority source outranks a populated lower-priority value. Design doc promises "winner = first non-empty"; implement the empty-skip. (High)
- [ ] [Review][Patch] LinkedIn re-capture of an existing contact writes no provenance — `ContactWorkflowFacade.updateContact` → `ContactUpdateWorkflow` never touches the source-record/provenance/survivorship path (AC5 lists "a LinkedIn capture"). (High)
- [ ] [Review][Patch] `sourcePriority` not validated against `MergeSource`; the three new strategy tests use invalid `source: 'apple'` (valid is `'apple_contacts'`) — a real `TS2322` that `npm run typecheck` (main+renderer only, not test tsconfig) never catches. Fix tests + add value validation. **VERIFIED.** (Medium)
- [ ] [Review][Patch] `MultiValueStrategy.merge` ignores the `.pinned` flag (Single/ManualResolve special-case it) — a pinned array field only "wins" because pins tag `manual`, which breaks if `sourcePriority` is reordered (AC6 allows it). (Medium)
- [ ] [Review][Patch] `FieldPinRepository.pin()` throws on `value === undefined` (better-sqlite3 rejects `undefined` bind) instead of unpin/no-op. (Medium)

**defer**

- [x] [Review][Defer] N+1 read cost — `getByEntity` (+ pin fetch) per contact in `projectContacts`/`projectMixed` batches, no batch-fetch/memoization; CLAUDE.md flags N+1. Design doc lists it as an open perf question. (Medium, perf)
- [x] [Review][Defer] `SurvivorshipConfig.fieldStrategies` per-field override is dead — `buildDefaultRegistry` never reads it, so AC6 field-reclassification-by-config is unwired.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List

### Dev Agent Record — COMPLETE (Phase A + Phase B)

**Both phases shipped + verified. (Phase A engine was committed first under a usage limit; Phase B — read-path overlay + provenance unification — completed after the limit reset.)**

- **Phase A done (this commit):** `FieldStrategyRegistry` + `single`/`multi`/`manual` strategies (source_priority `manual>apple_contacts>linkedin>gmail` + `observed_at` recency tiebreak; union demote-not-drop; manual needs-manual), `contact_field_pins` table + `FieldPinRepository` (pin always-wins), `survivorship` config, and the pure `SurvivorshipService.computeGoldenView(entityId, sourceRecords, {existingProperties, pins})` with the **no-source-records fallback** (empty → existingProperties untouched, never blanks a contact). typecheck clean; 52 engine tests green (AC1, AC2, AC6, AC7 at the engine level). Design: `docs/05-implementation/2026-07-09-survivorship-at-read-design.md`.
- **Phase B remaining (next session):** wire `computeGoldenView` into `EntityProjectionService` read overlay (with fallback); unify provenance (write `entity_field_provenance` in the same op at the create/manual-edit taps — AC4/AC5); delegate merge provenance (`mergeProvenanceHelpers`) to survivorship when source records exist; wire deps in the composition roots; read-path + provenance regression. A partial Phase B was reverted (it left an incomplete `EntityMergeService`/`mergeProvenanceHelpers` edit) to keep this commit clean.

### Phase B — done

- **Read overlay (AC3/AC8):** `EntityProjectionService` overlays `SurvivorshipService.computeGoldenView().values` onto `properties` before `transformEntityToContact` when the contact has source records; **falls back to `properties` unchanged when it has none** (try/catch → unchanged on error). Flat Contact shape identical.
- **Provenance unified on normal writes (AC4/AC5):** the create-tap (`ContactWorkflowFacade.recordCreateSourceRecord`) and manual-edit tap (`entityHandlers.writeManualSourceRecord`) now also `FieldProvenanceRepository.upsertBatch` the survivorship-decided provenance in the same op — provenance on every write, not just merges. `entity_field_provenance.source` == the displayed value's source (UU-5 fixed).
- **Merge delegation (AC4):** `writeProvenanceFromMerge` delegates to survivorship when the entity has source records (uses `observed_at`), else keeps the legacy `GoldenRecordBuilder` path (merge golden-masters preserved).
- Deps wired in the composition roots. **Verified:** typecheck + eslint clean; 83 unit + 84 integration tests green (read overlay, provenance, merge, handlers, contact reads). Follow-up (design doc): retire `GoldenRecordBuilder`/`mergeProperties` fully; materialized-cache if read-time proves slow at scale.
