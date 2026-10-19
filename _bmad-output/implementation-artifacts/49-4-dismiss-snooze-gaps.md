# Story 49.4: Dismiss / Snooze Gaps

Status: done

Amended 2026-10-15: re-derived from the amended epic (`epics/epic-49-profile-gap-analysis.md` § "Story 49.4" and § "49.1 as shipped"), after the Epic 49 review (PR #955, `epic-49-review-2026-10-15.md` D7–D10). Code references were re-verified against `origin/dev` at `6c62c99b5`. Changes from the 2026-07-06 draft: audit-log writing is removed (out of scope until Epic 40); un-dismiss and un-snooze are in scope as reversing observations; snooze is bounded to 1–365 days; the continuity rule replaces "dismiss suppresses while present"; `gap_disposition` is excluded from observation filters and counts; dispositions are inherited on merge; suppression is applied through an injected `GapDispositionReader` with an `include_dismissed` option, so the panel, MCP and the rollup all see the same list.

Decided 2026-10-15 (Olivier, after a `bmad-review` of this story's continuity proposal: adversarial and edge-case lenses): the continuity rule is **option D, per-type evidence** (AC2), replacing the recommended `updated_at` proxy, which background writers would have broken. Dismissing `orphan` also hides the field gaps grouped under it (AC13). This story owns the rollup's `open` count (AC8). Open Question 2 (merge) remains.

## Story

As a user,
I want to dismiss or snooze a gap I can't act on right now,
so that the Profile Gaps panel stays a useful to-do list instead of nagging me.

**Epic context:** Stories 49.1 and 49.3 surface per-contact gaps that are recomputed from live graph state. This story adds user intent on top. A dismissal hides a gap while it stays continuously present. A snooze hides it until a chosen window elapses. Both are stored as immutable `gap_disposition` observations, which are the provenance record. Suppression happens inside `GapAnalysisService`, so every reader of gaps (the Electron panel, the MCP `gap-analysis` tool from Story 32.8, and the 49.2 rollup's `open` count) applies it the same way. Dispositions never invent data (Design Principle 1). They only hide a gap that is still true.

**Audience:** Full stack. Persistence plus the suppression pass in `GapAnalysisService`, an IPC write channel, and dismiss, snooze and undo controls on 49.3's `ProfileGapsPanel`.

**Binding rules from 49.1 (do not re-decide):** gap types, presence predicates (`gapPresence.ts`), recency sources, the 90-day `RECENCY_HALF_LIFE_DAYS` window, and the error contract (an unknown, soft-deleted or non-Contact id fails; `success: true, data: []` only means a real contact with nothing missing). See the epic's "49.1 as shipped".

## Acceptance Criteria

1. **AC1 — Dismiss is an immutable `gap_disposition` observation.** Dismissing a gap appends an observation with `observation_type: 'gap_disposition'` to the contact, recording `gap_type`, `action: 'dismiss'`, the timestamp, and an optional `reason`. Nothing is updated or deleted.

2. **AC2 — Continuity rule for a dismissal (option D, per-type evidence).** A dismissed gap stays hidden while it is continuously present; evidence that it was absent after the dismissal ends the dismissal, so a gap that later recurs is shown again. `analyze` is a pure read, so "absent after the dismissal" is established from data, per gap type, and **never from `entities.updated_at`** (embedding writes, dedupe-key rewrites, every relation write and the merge itself bump it with no user edit):

   | `gap_type`                                    | The dismissal ends when                                                                                                                                                                                                                                                                       |
   | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | `stale_interaction`                           | the latest interaction (the 49.1 recency sources, within the 49.1 future horizon) is at or after the dismissal time minus `RECENCY_HALF_LIFE_DAYS`. This covers an interaction recorded later but dated before the dismissal (a Gmail backfill), which "newer than the dismissal" would miss. |
   | `missing_email`                               | a `has_email` relation from the contact has a write timestamp (`created_at`, `updated_at` or `deleted_at`) after the dismissal                                                                                                                                                                |
   | `missing_phone`                               | the same, for `has_phone`                                                                                                                                                                                                                                                                     |
   | `missing_linkedin`                            | the same, for a LinkedIn `has_social_profile` (per `gapPresence`)                                                                                                                                                                                                                             |
   | `missing_company_relation`, `incomplete_role` | the same, for `works_at`, including a properties-only update that ends the job (`end_date`, `is_current`)                                                                                                                                                                                     |
   | `orphan`                                      | any relation in either direction has a write timestamp after the dismissal                                                                                                                                                                                                                    |

   Relation evidence includes ended and soft-deleted rows and excludes rows a merge copied onto the survivor: the live merge (`MergeOperationsService`) re-creates relations without a marker, so the reader ignores survivor relation writes stamped within a non-undone merge of that survivor (and any legacy `merged_from_%` source). Property-only data has no history: if a user types a value and later clears it, the dismissal stays. That is a documented deviation from the epic's rule, recorded in the epic. A snooze is purely time-based (AC3) and ignores continuity.

3. **AC3 — Snooze for 1–365 days.** Snoozing for a chosen window between 1 and 365 whole days appends a `gap_disposition` observation with `action: 'snooze'` and `snooze_until` (now plus the window). The gap is hidden until `snooze_until` and reappears afterwards if still unresolved. A window outside 1–365, or one that is not an integer, is rejected with a validation error and nothing is written.

4. **AC4 — Latest wins; undo appends.** When several dispositions exist for the same contact and `gap_type`, the latest one decides, ordered by `observed_at` then `rowid`, both descending. Un-dismiss and un-snooze append a reversing observation (`action: 'clear'`, carrying `reverts_id`) rather than deleting anything. A `clear` skips the disposition it reverts, so undoing a dismiss that replaced a still-active snooze restores the snooze.

5. **AC5 — Resolution beats any disposition.** If the underlying data is filled (for example, an email is added), `gapAnalysis` no longer emits that gap at all, whatever its disposition. The disposition stays in history.

6. **AC6 — Merge inheritance.** When a contact with dispositions is merged into a survivor, the survivor inherits the loser's dispositions that still apply (an active dismissal or an unexpired snooze for a `gap_type`, where the survivor has no later disposition of its own for that type). Inheritance is read-through (Open Question 2): nothing is written on merge, and an undone merge drops out of the ancestry, so the survivor stops inheriting and the restored loser keeps its own dispositions.

7. **AC7 — Dispositions don't change other features.** `gap_disposition` observations are excluded wherever other features filter or count observations: the `has_observations` query filter (both branches) and the per-entity observation counts in the delete-impact paths. Dismissing a gap never changes which contacts match a `has_observations` filter, nor the "N observations" shown in the delete dialog.

8. **AC8 — One suppression for every reader.** Suppression is applied inside `GapAnalysisService` through an injected, narrowed `GapDispositionReader`. Its constructor dependency is optional, mirroring `GapInteractionReader`, so the MCP container (Story 32.8) can construct it over its own database handle. A `GapAnalysisOptions.include_dismissed` flag returns the raw list, with each signal annotated `disposition: { action, until? } | null` so a reader can tell hidden from open. The reader reads disposition and relation timestamps straight from SQLite, never from `getEntity` (its 5-minute cache is not invalidated by relation hooks). **This story owns the 49.2 rollup's `open` count.** As shipped, 49.2 bulk-loads every contact's inputs in a constant number of queries and runs the shared `evaluateGaps` in JS (`src/services/kg/intelligence/gapRollup.ts`, `computeGapRollup`). Apply suppression there the same way: bulk-read the latest disposition per contact and `gap_type` and the per-type relation-write evidence (a constant number of added queries, never one per contact), then run the same TypeScript suppression function the per-contact path uses. `open` = emitted gaps whose latest active disposition is null (never `total` minus a disposition count). In SQL reads, compare timestamps with `julianday()` (stored formats mix ISO and zone-less SQLite values) and skip malformed `data` with `json_valid`. Parity test, Task 6.6.

9. **AC9 — IPC write channel.** One new channel, `kg:intelligence:gap-disposition`, with a Zod schema `{ entity_id, gap_type, action: 'dismiss' | 'snooze' | 'clear', snooze_days?, reason? }`, where `gap_type` is validated against the `GapType` union and `snooze_days` is required exactly when `action` is `'snooze'`. The handler validates that `entity_id` is a live Contact (same error contract as `gapAnalysis`) and broadcasts `kg:change` for the entity after a successful write. Renderer access goes through the typed IPC client with the snake_case-to-camelCase transform at the bridge.

10. **AC10 — Panel controls (i18n, a11y).** Each gap item on `ProfileGapsPanel` gets Dismiss and Snooze controls (snooze offers a window choice, for example 7, 30 or 90 days) and an Undo affordance right after the action. All labels use translation keys (`en.json`, `fr.json`). Icon-only controls have an `aria-label`; everything is keyboard-reachable; the change is announced through 49.3's `aria-live` region as a delta. A failed disposition write keeps the gap on screen and shows an error.

11. **AC11 — No migration; additive.** Dispositions reuse the `observations` table (`data` JSON column). No schema migration. `gapAnalysis`'s signature gains only the optional `include_dismissed` option. Audit-log entries are out of scope until Epic 40 ships; the observations are the provenance record.

12. **AC12 — A disposition targets a gap that is shown.** `dismiss` and `snooze` are rejected when `analyze` (with `include_dismissed`) does not currently emit that `gap_type` for the contact, so a dismissal cannot pre-hide a gap that does not exist yet. Recording a disposition never changes `entities.updated_at` or any relation timestamp. The handler validates the contact and writes in one transaction, so a concurrent merge cannot leave a disposition on a deleted loser.

13. **AC13 — Dismissing `orphan` hides its grouped gaps.** 49.3 groups a contact's field gaps under its `orphan` item. Dismissing `orphan` hides the group with it, and the field gaps reappear only if `orphan` resolves while they are still open; `aria-live` announces that as one change. Snoozing `orphan` behaves the same way for the window.

## Tasks / Subtasks

- [x] **Task 1 — Persist dispositions** (AC: 1, 3, 4, 11)
  - [x] 1.1 Define the convention: `observation_type: 'gap_disposition'`, `category: 'user_action'`, `source: 'gap_analysis'`, `confidence: 1.0`, `properties: { gap_type, action, snooze_until?, reason?, inherited_from? }`, `created_by` from the caller. Export the `'gap_disposition'` literal as a constant so the exclusion sites (Task 4) import it rather than repeat the string.
  - [x] 1.2 Add `recordGapDisposition({ entity_id, gap_type, action, snooze_days?, reason? })` (options object) on `InsightsService`, writing through `ObservationRepository.create` and wrapped in `safeExecute`. Validate the contact and the snooze bounds before writing.
  - [x] 1.3 Facade delegate on `IntelligenceServiceFacade`.

- [x] **Task 2 — Read path and suppression** (AC: 2, 3, 4, 5, 8)
  - [x] 2.1 Add a read-only method to `ObservationRepository` (today it has only `create()`), for example `findByEntityAndType(entity_ids: string[], observation_type)`, returning parsed `data` newest first. It takes several ids so merge inheritance (Open Question 2, option B) can read them in one query. No update or delete.
  - [x] 2.2 Define `GapDispositionReader` in `GapAnalysisService.ts` beside `GapInteractionReader`, and add it as an optional fourth constructor parameter. Wire it in `InsightsService`'s constructor.
  - [x] 2.3 Final pass in `analyze`: unless `include_dismissed`, drop a signal whose latest disposition is an active dismissal (per the continuity rule) or a snooze with `snooze_until > now`. One disposition read per call, not one per gap, to stay inside NFR-GA1 (300 ms).
  - [x] 2.4 `stale_interaction`: end the dismissal when `latestInteractionMs` is at or after the dismissal time minus `RECENCY_HALF_LIFE_DAYS` (AC2). Use the constant, never the per-call `staleness_days`.
  - [x] 2.5 Relation evidence: a read-only `latestRelationWriteMs(entity_id, relation_types | 'any', direction)` on the disposition reader, over all relation rows including ended and soft-deleted ones, excluding `merged_from_%` sources, as `MAX(julianday(...))`. Built on a bare `IDatabaseAccess` so it works on the read-only MCP handle. Pin the per-type table from AC2 in a code comment.
  - [x] 2.6 Ignore a stored disposition whose `gap_type` is no longer in the `GapType` union; clamp a disposition timestamp in the future (clock skew) to its `created_at`.

- [x] **Task 2b — Rollup `open` count** (AC: 8)
  - [x] 2b.1 Extend `GapRollupRepository` with bulk reads (latest disposition per contact and `gap_type`; latest relation write per contact and relation type, including ended and soft-deleted rows, excluding `merged_from_%`), and apply the shared suppression function in `computeGapRollup`. Keep 49.2's 500 ms / 2 s budgets; if the `observations` scan is the cost, an index on `(entity_id, observation_type)` needs a migration, which is out of this story's scope, so raise it rather than add it.

- [x] **Task 3 — Merge inheritance** (AC: 6) — superseded by the read-through decision (Open Question 2, spec-49-4): nothing is written on merge, so 3.1 and 3.2 need no code; the reader follows `merge_history`.
  - [x] ~~3.1 Implement the option chosen in Open Question 2, inside the merge transaction.~~ Superseded: read-through, so the reader resolves `merge_history` ancestry and nothing changes in `EntityMergeService`.
  - [x] ~~3.2 Make sure `undoMerge` leaves the survivor without inherited dispositions.~~ Superseded: an undone merge (`is_undone = 1`) drops out of the ancestry, so the survivor stops inheriting and the restored loser keeps its own dispositions, with no undo code.

- [x] **Task 4 — Exclude `gap_disposition` from other features** (AC: 7)
  - [x] 4.1 `EntityQueryRepository.addObservationsFilter`: add `AND observation_type != 'gap_disposition'` to both the `EXISTS` and the `NOT EXISTS` subqueries.
  - [x] 4.2 `EntityLifecycleService` delete-impact counts (soft-delete path and `getCascadeImpact`): exclude `gap_disposition`. These feed `ContactDeleteDialog` and the MCP `deleteContact` tool's `observations_retained`.
  - [x] 4.3 Leave the global `storageStats` count unchanged (it measures storage, not features) and say so in the PR.

- [x] **Task 5 — IPC and panel** (AC: 9, 10)
  - [x] 5.1 Schema in `src/electron/validation/intelligenceSchemas.ts`; handler in `src/electron/handlers/migrated/intelligenceHandlers.ts` beside 49.3's `gap-analysis` channel, with the `kg:change` broadcast (same pattern as the existing broadcast in that file).
  - [x] 5.2 Typed client method in `src/renderer/src/ipc/operations/intelligenceOperations.ts` (and the preload surface in `src/main/preload/intelligence.ts` if 49.3 routed `gap-analysis` there), camelCase on the renderer side.
  - [x] 5.3 Controls on `ProfileGapsPanel` (dismiss, snooze window picker, undo), with i18n keys in `en.json` and `fr.json`, stable `gapType` React keys and `aria-live` deltas. The panel refreshes from `kg:change` rather than optimistic state alone.

- [x] **Task 6 — Tests** (AC: all)
  - [x] 6.1 Unit (`tests/unit/services/kg/intelligence/gapDisposition.test.ts`): dismiss hides only that `gap_type`; snooze hides until `snooze_until` and reappears after (fake timers); snooze bounds 0, 1, 365, 366 and a non-integer; latest wins; `clear` restores; `include_dismissed` returns the raw list.
  - [x] 6.2 Resolution (AC5): dismiss `missing_email`, add an email, and the gap is absent; the observation is still in history.
  - [x] 6.3 Continuity (AC2), one case per row of the table: dismiss, resolve through the matching relation, regress, and the gap reappears; `works_at` ended by a properties update; a backfilled interaction dated before the dismissal ends a `stale_interaction` dismissal. **Negative cases, which must keep the dismissal:** an embedding write, a dedupe-key rewrite, a note or `participated_in` relation (for every type except `orphan` and `stale_interaction`), a no-op contact update, a merge-copied relation, and the disposition write itself. Pin the accepted deviation: a property added then cleared keeps the dismissal.
  - [x] 6.3b Orphan grouping (AC13) and AC12 (rejecting a dismissal of a gap that is not emitted; tie order; `clear` restoring a replaced snooze).
  - [x] 6.4 Real-SQLite integration: `ObservationRepository` round-trip (`properties.gap_type` and `snooze_until` survive the `data` folding); `has_observations` filter and delete-impact counts unchanged by a disposition (AC7).
  - [x] 6.5 Merge (AC6, read-through): the survivor inherits an active dismissal and an unexpired snooze through a chain (A into B into C); an expired snooze and a cleared dismissal are not inherited; an undone merge contributes nothing; the survivor's own disposition outranks an inherited one at equal time; a relation a real merge transfers is not evidence.
  - [x] 6.6 Parity (AC8): the same seeded base gives the same suppressed list through `GapAnalysisService` directly, the IPC handler, and the 49.2 rollup's `open` count. The MCP side shipped with Story 32.8 (2026-10-16) as `tests/integration/mcp/mcp-gap-analysis.test.ts`: a `missing_phone` dismissed through `recordGapDisposition` is hidden from per-contact `gap-analysis` and from the rollup's `open`, while `total` still counts it.
  - [x] 6.7 Handler round-trip for `kg:intelligence:gap-disposition` (validation errors, non-Contact id, `kg:change` emitted); panel tests for the controls, i18n keys, keyboard access, `aria-live` deltas and the failed-write state.

## Dev Notes

### Verified code facts (`origin/dev` `6c62c99b5`)

- **`GapAnalysisService`** (`src/services/kg/intelligence/GapAnalysisService.ts`): `constructor(entityService: Pick<EntityService,'getEntity'>, relationshipService: Pick<RelationshipService,'getEntityRelations'>, interactionReader?: GapInteractionReader)`. `analyze(entityId, options?)` throws on bad input and is wrapped by `InsightsService.gapAnalysis` in `safeExecute`. Add `GapDispositionReader` as a fourth optional parameter in the same style.
- **Construction sites:** only `InsightsService`'s constructor (`new GapAnalysisService(entityService, relationshipService, new ContactInteractionRepository(db))`), built by `IntelligenceServiceFacade`. The MCP container (`src/mcp/headlessInit.ts`) does not construct `GapAnalysisService` yet; Story 32.8 will. Keep the reader constructible from a bare `IDatabaseAccess` so 32.8 can pass one. Note that the MCP database can be read-only (`db.isReadOnly()` in `headlessInit.ts`), so the suppression read path must never write.
- **`ObservationRepository`** (`src/repositories/ObservationRepository.ts`) has only `create()`. Table columns: `id, entity_id, observed_at, observer_type, observation_type, data, confidence, created_at`. `category`, `content`, `source`, `properties` and `created_by` are folded into `data`, so `gap_type` lives at `data.properties.gap_type`. `InsightsService` already holds an `ObservationRepository` (`this.observationRepo`).
- **Observation filter and counts:** `EntityQueryRepository.addObservationsFilter` (`src/repositories/entity/EntityQueryRepository.ts`) uses raw `EXISTS (SELECT 1 FROM observations WHERE entity_id = entities.id)`, with no `observation_type` filter. `EntityLifecycleService` counts every observation for the delete impact (soft-delete path and `getCascadeImpact`). No other feature reads `observations` today.
- **Merge does not touch observations today.** `EntityMergeService` transfers relations through `MergeOperationsService.transferEntityRelations` / `mergeRelationsSelectively`, then soft-deletes the duplicates through `entityService.deleteEntity`. Observations stay attached to the soft-deleted loser (the table cascades only on hard delete). `executeUndoMerge` restores entities from snapshots. So AC6 is new behaviour, not a reuse.
- **`ProfileGapsPanel`** and the `kg:intelligence:gap-analysis` channel don't exist yet; Story 49.3 creates them. This story extends whatever 49.3 lands.

### The continuity rule and the pure read path (decided: option D)

`analyze` is a pure read. It cannot record "the gap was absent at this recompute" without a write, and a write is impossible on the read-only MCP handle and would make every read path a writer. The rule therefore has to be established from data, or from a write on the resolving side. What the data offers per gap type:

- `stale_interaction`: fully computable. Any interaction newer than the dismissal ends it (the epic's own rule).
- Relation-backed presence (`has_email`, `has_phone`, `has_social_profile`, `works_at`, and every relation for `orphan`): partly computable. A relation created after the dismissal and since ended or deleted proves the gap was absent in between. This needs ended relations, which `getEntityRelations` (current relations only, as `loadCurrentRelations` uses it) does not return.
- Property-backed presence (`properties.emails`, `phone`, `linkedin_url`, `job_title`, `company`, and so on): not computable. Properties are written wholesale without history, and Epic 40 (the change log) isn't shipped.

So the epic's rule cannot be met exactly for property-backed gaps by a pure read. Decided 2026-10-15: option D (AC2) — per-type evidence for interaction- and relation-backed gaps, and an accepted, documented miss for a property added then cleared.

Why not the `updated_at` proxy first proposed: the review found these writers bump `entities.updated_at` with no user edit, so dismissals would end within seconds or days:

- background embedding (status and vector writes): `EntityEmbeddingHelper.ts:18-22`, `EntityEmbeddingRepository.ts:188-191, 246-252`, queued on create, on searchable-field updates and at app start (`EmbeddingBackfillService`)
- every relation write stamps both endpoints: `RelationshipEventEmitter.ts:162-176` (so notes and synced meetings would end every dismissal)
- every contact update, unconditionally, plus the dedupe-key rewrite after it: `EntityUpdateService.ts:42-90, 133-149`, `DedupeKeyService.ts:635`
- the merge itself (relations re-created with `created_at = now`, `source = merged_from_…`): `RelationshipHelperService.ts:380-399`, which would also have voided every inherited dismissal

Relation timestamps are mixed format: the merge insert omits `updated_at`, so it takes the zone-less `CURRENT_TIMESTAMP` default, while observations store ISO. Compare in `julianday()` (SQL) or `toMs()` (TypeScript), never as strings.

### Naming and conventions

- Disposition `properties` and the IPC payload into the handler are snake_case (`gap_type`, `snooze_until`, `snooze_days`); the renderer client is camelCase.
- `recordGapDisposition` takes an options object (ESLint `max-params`).
- License header EUPL-1.2 on new `src/` files.
- UI copy: never say "verified" or present the gap as the reconnect suggestion (epic "49.1 as shipped" → Not the reconnect definition).

### What this story does NOT do

- No new table and no migration.
- No audit-log entries (Epic 40).
- No base-wide review surface (Story 49.5) and no MCP tool registration (Story 32.8).
- No change to the gap rules themselves.

### Project Structure Notes

Files to create:

- `tests/unit/services/kg/intelligence/gapDisposition.test.ts`
- a real-SQLite integration suite under `tests/integration/kg/` (round-trip, exclusions, merge, parity)

Files to update:

- `src/repositories/ObservationRepository.ts` (read method)
- `src/services/kg/intelligence/GapAnalysisService.ts` (`GapDispositionReader`, suppression pass, `include_dismissed`)
- `src/services/kg/IntelligenceService.types.ts` (`GapAnalysisOptions.include_dismissed`, disposition types)
- `src/services/kg/intelligence/InsightsService.ts` and `src/services/kg/IntelligenceServiceFacade.ts` (wiring, `recordGapDisposition`)
- `src/repositories/entity/EntityQueryRepository.ts` (`addObservationsFilter`)
- `src/services/kg/crud/EntityLifecycleService.ts` (delete-impact counts)
- `src/services/kg/workflows/EntityMergeService.ts` and, depending on Open Question 2, `src/services/kg/workflows/merge/executeUndoMerge.ts`
- `src/electron/validation/intelligenceSchemas.ts`, `src/electron/handlers/migrated/intelligenceHandlers.ts`
- `src/renderer/src/ipc/operations/intelligenceOperations.ts` (and `src/main/preload/intelligence.ts` if 49.3 used it)
- `ProfileGapsPanel` and its hook (from 49.3); `en.json`, `fr.json`

### References

- Epic: `epics/epic-49-profile-gap-analysis.md` § "49.1 as shipped" and § "Story 49.4"; FR-GA6; Design Principles 1, 3 and 5.
- Review: `implementation-artifacts/epic-49-review-2026-10-15.md` (D7 suppression layer, D8 observation type and merge, D9 continuity, D10 audit).
- Previous stories: `49-1-*.md` (service, taxonomy, NFR-GA1), `49-3-*.md` (panel, IPC, `aria-live`), `49-2-*.md` (rollup `open` count).
- `src/services/kg/CLAUDE.md` (merge semantics: `MergeOperationsService` decides stored values).
- MEMORY: kg-change-broadcast-required, defer-noncritical-writes-post-commit (the inverse here: inheritance belongs in the merge transaction), feedback_interaction-recency-not-created-at, ipc-channel-name-pair-drift.

## Open Questions (resolve before implementation starts)

1. ~~How is "absent at a recompute" established?~~ **Decided 2026-10-15: option D** (AC2, Dev Notes). Rejected: A (`updated_at` proxy — background writers end dismissals), B (write-time hooks in every writer including MCP `updateContact` — exact but touches every write path), C (needs per-field history that does not exist before Epic 40).
2. ~~How do dispositions follow a merge?~~ **Decided 2026-10-16 (Olivier): read-through (option B).** The `GapDispositionReader` also reads the dispositions of every contact merged into the survivor, resolving merge ancestry transitively (A into B into C) over `merge_history` rows not undone, in both the per-contact reader and the rollup's bulk read. Nothing is written on merge, and undoing a merge restores the loser's own dispositions for free. At an equal timestamp the survivor's own disposition ranks above an inherited one. AC2's exclusion of `merged_from_%` relations is what keeps an inherited dismissal alive after the merge. Rejected: copying on merge (undo must append compensating `clear` entries) and dropping inheritance.
3. ~~Rollup parity~~ **Decided: this story owns the rollup's `open` count** (AC8, Task 2b), applied in `computeGapRollup` over bulk reads. 49.2 ships `open == total`.

## Dev Agent Record

### Agent Model Used

Claude Opus 5.5 (bmad-build, spec `spec-49-4-dismiss-snooze-gaps.md`)

### Debug Log References

- `SKIP_REBUILD=true npx vitest run tests/integration/kg/gapDisposition.test.ts` — 42 passed. Three seeded mutations (merge-copy filter removed, own/inherited tie order swapped, `has_observations` exclusion removed) each turned one test red.

### Completion Notes List

- Suppression is one TypeScript function, `applyGapSuppression` (`gapDisposition.ts`), fed by `readDispositionContexts` over a `GapDispositionReader` (three queries: dispositions, merge ancestry, relation-write evidence). `analyze` calls it per contact; `computeGapRollup` calls it per contact over one bulk read, so `open` adds three queries in total.
- Merges are read-through: a recursive CTE over `merge_history` (`is_undone = 0`, `json_valid`) gives each survivor its losers transitively. No write on merge; undoing a merge needs no code. At an equal `observed_at`, a contact's own disposition outranks an inherited one, then `rowid`.
- `clear` carries `reverts_id`, computed server-side as the disposition in force (own or inherited), so the IPC payload stays `{ entity_id, gap_type, action, snooze_days?, reason? }`.
- Continuity evidence (AC2) reads relation `created_at` / `updated_at` / `deleted_at` through `julianday`, including ended and soft-deleted rows, excluding `merged_from_%` and any write within 60 s of a non-undone merge into the contact (the live merge re-creates relations through plain `createRelation`). LinkedIn profiles use the same test as `gapPresence`. A `clear` must target an active disposition.
- `gapAnalysis` gained `include_dismissed` on the IPC schema too: the panel asks for the raw list so it can say "No open gaps" with a hidden count instead of "Profile is complete" when every gap is dismissed or snoozed. The live region names the disposition (dismissed / snoozed / shown again) and announces an orphan change as one change.
- `GAP_ORDER` and `toMs` moved to a leaf `gapPrimitives.ts` (re-exported from `GapAnalysisService`) to keep the new module out of an import cycle.
- `storageStats` still counts every observation (it measures storage); only `has_observations` and the two delete-impact counts exclude `gap_disposition`.
- Channel name is `kg:intelligence:gapDisposition` (camelCase like its siblings), as the spec decided over AC9's kebab spelling.

### File List

- src/repositories/ObservationRepository.ts
- src/repositories/GapDispositionRepository.ts (new)
- src/repositories/RepositoryManager.ts
- src/repositories/index.ts
- src/repositories/entity/EntityQueryRepository.ts
- src/services/kg/crud/EntityLifecycleService.ts
- src/services/kg/IntelligenceService.types.ts
- src/services/kg/IntelligenceServiceFacade.ts
- src/services/kg/intelligence/gapPrimitives.ts (new)
- src/services/kg/intelligence/gapDisposition.ts (new)
- src/services/kg/intelligence/GapDispositionRecorder.ts (new)
- src/services/kg/intelligence/GapAnalysisService.ts
- src/services/kg/intelligence/gapRollup.ts
- src/services/kg/intelligence/InsightsService.ts
- src/electron/validation/intelligenceSchemas.ts
- src/electron/handlers/migrated/intelligenceHandlers.ts
- src/main/preload/intelligence.ts
- src/renderer/src/ipc/operations/intelligenceOperations.ts
- src/renderer/src/types/kg-api-domains.d.ts
- src/renderer/src/components/ContactIntelligence/ProfileGapsPanel.tsx
- src/renderer/src/components/ContactIntelligence/ProfileGapItem.tsx
- src/renderer/src/components/ContactIntelligence/ProfileGapDispositionControls.tsx (new)
- src/renderer/src/components/ContactIntelligence/GapDispositionNotice.tsx (new)
- src/renderer/src/components/ContactIntelligence/hooks/useProfileGaps.ts
- src/renderer/src/components/ContactIntelligence/hooks/useGapDispositions.ts (new)
- src/renderer/src/i18n/locales/en.json, fr.json
- tests/integration/kg/gapDisposition.test.ts (new)
- tests/unit/services/kg/intelligence/gapDisposition.test.ts (new)
- tests/unit/repositories/GapDispositionRepository.test.ts (new)
- tests/unit/components/ContactIntelligence/ProfileGapsPanel.dispositions.test.tsx (new)
- tests/unit/repositories/ObservationRepository.test.ts, tests/unit/components/ContactIntelligence/useProfileGaps.test.ts, ProfileGapsPanel.test.tsx, tests/unit/handlers/intelligenceHandlers.test.ts, tests/unit/services/kg/intelligence/GapAnalysisService.test.ts, tests/unit/services/kg/IntelligenceService.test.ts, tests/unit/pages/ContactDetail.test.tsx, tests/helpers/gapRollupTestDb.ts, tests/unit/architecture/**snapshots**/ipc-contract-integrity.test.ts.snap
