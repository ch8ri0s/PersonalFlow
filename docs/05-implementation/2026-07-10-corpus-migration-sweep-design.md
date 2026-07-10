# Corpus Migration + Historical Dedup Sweep — Design (Story 52.7, finale)

**Status:** Proposed (design gate). Data-safety-critical (touches the real corpus once). Backend/data-migration + batch sweep.

## Split (why)
Umzug wraps `up()` in one BEGIN/COMMIT (no nested tx / per-batch commit inside a migration). So:
- **Migration** = idempotent, atomic, reversible **bulk backfill** of `contact_source_records` (INSERT…SELECT).
- **Sweep** = separate **batched, resumable** service (`HistoricalDedupSweep`) — the O(n×k) matcher work.

## Phase A — backfill migration `20260711000000-backfill-source-records.ts`
`up()` (pure `db.exec`/`prepare().run`, NO tx): one `INSERT INTO contact_source_records (id, entity_id, connector, remote_id, payload, provenance, observed_at, created_at, updated_at) SELECT … FROM entities e WHERE e.type='Contact' AND e.is_current=1 AND NOT EXISTS (SELECT 1 FROM contact_source_records csr WHERE csr.entity_id = e.id)` — **`NOT EXISTS(entity_id)` guard = idempotency** (not `ON CONFLICT`, which misfires on NULL remote_id).
- **connector inference (CASE, never guessed):** `apple_sync_state.contact_id` present → `'apple'`; else map `COALESCE(json_extract(e.properties,'$.source'), e.source)`: `'linkedin'→linkedin`, `'gmail'→gmail`, `'apple_contacts'→apple`, `'manual'→manual`; else if an `observations` row of type `linkedin_diff_*` exists for the entity → `'linkedin'`; **else `'unknown'`**.
- **remote_id:** `'apple'`→`apple_sync_state.apple_identifier`; `'linkedin'`→`json_extract(properties,'$.linkedin_url')`; else `e.id` (non-null, stable — avoids the NULL-uniqueness pitfall).
- **payload:** `e.properties` (the contact's current version). **provenance:** `json_object('method','backfill','inferred_from',<signal>,'observed_at',<ts>)` — `method='backfill'` marks migration-created rows for a reversible `down()`.
- **observed_at (ms) ladder:** `apple_sync_state.last_synced` → latest linkedin observation `observed_at` → `e.updated_at` → `e.created_at`. Documented per case; `updated_at` is a weak signal (Epic 55).
- **`down()`:** `DELETE FROM contact_source_records WHERE json_extract(provenance,'$.method')='backfill'` — removes only migration-created rows, restoring prior readable state (AC4). Genuinely reversible.
- Add `'unknown'` to `SourceConnector` + `isSourceConnector`/`VALID_SOURCE_CONNECTORS` (src/types/merge-source.ts) and to survivorship `DEFAULT_SOURCE_PRIORITY` as **last** (unknown never outranks a real connector). Two `unknown`s compare same-source → never auto-merge (AC3 unknown-never-auto-merge, free).
- Migration must defensively check `apple_sync_state`/`observations` exist (`sqlite_master`) like `20260214…` does.

## Phase B — `HistoricalDedupSweep` service + blocking-key backfill
New `src/services/kg/workflows/deduplication/HistoricalDedupSweep.ts`. Reuses `UnifiedDedupMatcher` (52.4), `BlockingKeyService` (52.3), `DuplicateGroupRepository` (52.2 queue), `EntityMergeService` (auto-merge → 52.2 keep_together tap). **`runFullScan` is NOT reused** (grounding: wrong output/blocking/no-auto-merge).
1. **Blocking-key backfill:** for every Contact lacking a `contact_blocking_keys` row, `BlockingKeyService.upsertForEntity(entityId, contactData)` (batched) — else `getCandidates` returns nothing for pre-52.3 contacts.
2. **Sweep (batched, resumable):** iterate contacts in id-ordered batches; per contact, `BlockingKeyService.getCandidates` → for each candidate pair (dedupe by ordered id-pair, process each once): `UnifiedDedupMatcher.scorePair(a,b,{aId,bId,aSource,bSource})`:
   - `keepSeparate` → skip (52.2 honored).
   - `band==='auto' && !sameSource` (disjoint) → `EntityMergeService.mergeEntities({primary_entity_id, duplicate_entity_ids:[other], merge_strategy:'confidence'})` (writes keep_together). **Everything else → queue**: `DuplicateGroupRepository.create({id, entity_type:'Contact', confidence_score: overall, detection_method:'fuzzy', status:'pending'})` + `addMember(groupId, aId, fieldScores, true)` + `addMember(groupId, bId, fieldScores, false)`.
   - **Idempotent/resumable:** guard each pair with `findPendingGroupByEntityIds([a,b])` (skip if already queued) + skip already-merged (soft-deleted) entities. Re-run does not double-create groups (AC6). A `settings` flag `historical_dedup_sweep_completed_at` marks one-shot completion (mirrors the gmail-deep-scan flag pattern); trigger = a service/handler method (no job registry exists) — wire a light prelude/handler, note fuller scheduling as follow-up.
3. **AC7 survivorship coherence:** single-source contacts’ golden view (52.5) is unchanged (their one source record’s payload == their properties); assert no value flips. Auto-merged pairs recompute via survivorship.

## Tests
- Migration up/down/idempotency (unit): up creates one row/contact with correct inferred connector (apple/linkedin/source/unknown) + observed_at ladder; re-run inserts no dupes (NOT EXISTS); down deletes only backfill rows.
- **5k-corpus integration (AC5 — the gate):** seed 5k contacts (mix of sources incl. unknown + known duplicates incl. same-source LinkedIn extension dupes) via `seedEntities`; run migration + sweep; assert **zero data loss** (every original readable, counts reconcile: in ≈ out − auto-merges), same-source dupes → **review queue not auto-merged** (AC3), disjoint high-score → auto-merged + reversible (keep_together exists), re-run idempotent, `down()` restores reads, legacy `merge_history` undo still works.

## Decisions (Open Qs)
- `observed_at` ladder: apple sync → linkedin obs → updated_at → created_at.
- Trigger: on-demand service method + a `settings` one-shot flag (no scheduler exists); background scheduling = follow-up.
- **`unknown` never auto-merges** (same-source-with-itself); confirmed safest.
- Same-source LinkedIn×LinkedIn extension dupes → **review** (same-source rule), user-confirmed. Intended.

## Out of scope
- ❌ No new matching/survivorship logic (runs 52.3/52.4/52.5). ❌ No live-write changes. ❌ No UI (surfaces via 52.6 panel / review queue). ❌ Does not delete old dedup-key/merge tables (additive). ❌ No generic job-scheduler infra (follow-up).
