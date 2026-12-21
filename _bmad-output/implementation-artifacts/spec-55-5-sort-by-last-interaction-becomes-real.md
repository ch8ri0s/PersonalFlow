---
title: 'Story 55.5 — Sort by Last Interaction Becomes Real (Option A: live query path)'
type: 'feature'
created: '2026-07-13'
status: 'done'
baseline_revision: 'e77b304668fd974b763bb43d6720505468940687'
final_revision: '8f870ed897754c9c95aa0013a6321419def3ec32'
review_loop_iteration: 0
followup_review_recommended: true
context:
  - '{project-root}/_bmad-output/implementation-artifacts/55-5-sort-by-last-interaction-becomes-real.md'
warnings:
  - oversized
---

<intent-contract>

## Intent

**Problem:** Story 55.4 records durable interactions (`contact_interactions`: Gmail email + Calendar meeting), but there is NO way to sort the live contact list by interaction recency — the live list uses `kg:entity:getByType` → `EntityQueryBuilder` over `entities`, which has no interaction column (an unrecognized `order_by` silently falls back to `created_at DESC`). The `contact_list_cache.last_interaction_date` the SM story targets is the dead path (no IPC reader).

**Approach (Option A — consistent with 55.3):** Denormalize the most-recent interaction onto `entities` (`last_interaction_at` + `last_interaction_type`), maintained by a single MAX-guarded `UPDATE` inside 55.4's `recordInteraction` and backfilled from `contact_interactions`; add a `last_interaction` sort (never-interacted last) + index to the live path; surface `lastInteractionAt`/`lastInteractionType` through the projection to a new sortable contact-list column; and repoint 55.2's reconnect ranker to the new column. Do NOT touch `contact_list_cache`.

## Boundaries & Constraints

**Always:**

- Denormalize onto `entities`: new migration (after `20260713040000`) adds `last_interaction_at TEXT` + `last_interaction_type TEXT`, backfills each contact's MAX `occurred_at` + that row's `interaction_type` from `contact_interactions`, and adds `idx_entities_last_interaction ON entities(last_interaction_at)`.
- Incremental maintenance in ONE place: inside `ContactInteractionRepository.recordInteraction`, AFTER the existing `INSERT … ON CONFLICT DO NOTHING`, run `UPDATE entities SET last_interaction_at = ?, last_interaction_type = ? WHERE id = ? AND is_current = 1 AND (last_interaction_at IS NULL OR last_interaction_at < ?)` using the SAME canonical-UTC `iso` — but ONLY when the INSERT actually inserted a row (`info.changes > 0`). [Corrected during review from "run unconditionally" — a re-seen ref that no-ops the INSERT must NOT bump entities, or a rescheduled-to-later meeting would diverge entities from `contact_interactions`; see Spec Change Log.] This makes entities mirror `contact_interactions` exactly (first-write-wins per ref) so backfill == incremental; an older interaction never moves it back (AC3). Both Gmail + Calendar paths flow through this one method — no per-call-site changes, no `contact_list_cache` writes.
- Sort: add `'last_interaction'` to `EntityQueryBuilder.ALLOWED_ORDER_COLUMNS` and a DEDICATED `buildOrderClause` branch (mirroring the `verification_staleness` branch): `ORDER BY (CASE WHEN last_interaction_at IS NULL THEN 1 ELSE 0 END), last_interaction_at DESC, name ASC` — most-recent first, NEVER-interacted LAST (AC2). Portable CASE form; do NOT use `NULLS LAST`.
- Surface to renderer: add `lastInteractionAt` + `lastInteractionType` to `entityToContact.ts` (the `getByType` projector) and the `Contact` type(s). `EntityQueryBuilder` does raw `SELECT *`, so the columns flow through automatically at the query layer.
- Renderer: add a "Last interaction" sortable column (mirror the 55.3 `verification_staleness`/"Last verified" column in `useContactTableColumns.tsx`) showing the date + type; sort id `last_interaction`. i18n en+fr; a11y — text/`aria-label`, never color alone.
- 55.2 ranker repoint: `EngagementSuggestionService.loadCandidates` reads the interaction signal from `entities.last_interaction_at` instead of `contact_list_cache.last_interaction_date` (drop the `clc.last_interaction_date` reference; keep the rest of its query). Update the `WHERE` to `e.last_verified_at IS NOT NULL OR e.last_interaction_at IS NOT NULL`.
- `last_interaction_type` uses 55.4's vocabulary (`'email'` / `'meeting'`), matching the `contact_interactions.interaction_type` values.
- No new `kg:*` IPC channel (extend the existing `getByType` sort — the Zod `sort.field` regex already accepts `last_interaction`). Contract-integrity snapshot must stay unchanged.

**Block If:**

- The `entityToContact.ts`/`EntityProjectionService.projectContacts` projection cannot surface `last_interaction_at` without a new channel — verify; if so, HALT.
- Repointing 55.2's ranker to `entities.last_interaction_at` is found to break its existing behavior in a way that needs a product decision (e.g. it fundamentally depends on the cache's Notes+Meetings semantics) — then scope the ranker repoint OUT and leave it reading the cache, noting the deferral (do NOT block the rest of 55.5).

**Never:**

- No `contact_list_cache` / `ContactListService.refreshContactCache` / `EntityCacheService.recalculateActivityFields` / trigger changes — that is the dead path the SM story targeted.
- Does NOT include manually-logged NOTES in `last_interaction_at` for v1 (`contact_interactions` holds only email+meeting; notes are a `has_note` relation). There is no live last-interaction baseline today that included notes, so this is a scoping choice, not a regression — document the deferral. Do NOT add a note-write hook.
- Does NOT create interaction data (55.4 owns `contact_interactions`). No new sort option beyond `last_interaction`. No new IPC channel. No job-change work (55.6).

## I/O & Edge-Case Matrix

| Scenario                 | Input / State                                          | Expected Output / Behavior                                                        | Error Handling |
| ------------------------ | ------------------------------------------------------ | --------------------------------------------------------------------------------- | -------------- |
| Backfill                 | existing `contact_interactions` rows                   | each contact's `entities.last_interaction_at`/`_type` = its MAX `occurred_at` row | No error       |
| Record newer interaction | `recordInteraction` with occurred_at newer than stored | `entities.last_interaction_at`/`_type` updated to the new one                     | No error       |
| Record older interaction | occurred_at older than stored                          | no change (MAX-guard)                                                             | No error       |
| Re-process seen ref      | same (contact,source,source_ref)                       | INSERT no-ops; UPDATE MAX-guard no-ops                                            | No error       |
| Sort last_interaction    | `getByType(contact, sort=last_interaction)`            | most-recent first, never-interacted (NULL) LAST, then `name ASC`                  | No error       |
| Type label               | latest row is email vs meeting                         | `last_interaction_type` = `'email'` / `'meeting'`                                 | No error       |
| Never-interacted contact | no `contact_interactions` rows                         | `last_interaction_at` NULL → sorts last; column shows "no interaction"            | No error       |
| 55.2 ranker              | contact with a recent email interaction                | ranker reads `e.last_interaction_at` (not the dead cache)                         | No error       |

</intent-contract>

## Code Map

- `src/database/migrations/20260713050000-add-entities-last-interaction.ts` -- NEW: add `last_interaction_at`/`last_interaction_type` to `entities`, backfill from `contact_interactions` (MAX per contact + its type), `idx_entities_last_interaction`; `down()`.
- `src/repositories/ContactInteractionRepository.ts` -- `recordInteraction`: add the MAX-guarded `UPDATE entities …` after the INSERT (single maintenance choke point).
- `src/services/kg/query/EntityQueryBuilder.ts` -- `ALLOWED_ORDER_COLUMNS` + `buildOrderClause` dedicated `last_interaction` branch (NULL last, DESC).
- `src/services/transformers/entityToContact.ts` -- add `lastInteractionAt`/`lastInteractionType` (mirror `lastVerifiedAt` L168); `Contact` type + renderer `types/domain/contact.ts`.
- `src/renderer/src/components/ContactTable/useContactTableColumns.tsx` -- "Last interaction" sortable column (id `last_interaction`), date+type display, icon+text+aria.
- `src/renderer/src/i18n/locales/en.json` + `fr.json` -- new keys.
- `src/services/kg/relationship/EngagementSuggestionService.ts` -- `loadCandidates` SQL: read `e.last_interaction_at`, drop `clc.last_interaction_date`, update WHERE.
- Backfill/index migration must sort after `20260713040000` (latest).

## Tasks & Acceptance

**Execution:**

- [x] `src/database/migrations/20260713050000-add-entities-last-interaction.ts` -- `ALTER TABLE entities ADD COLUMN last_interaction_at TEXT` + `last_interaction_type TEXT`; backfill `UPDATE entities SET (last_interaction_at, last_interaction_type) = (SELECT ci.occurred_at, ci.interaction_type FROM contact_interactions ci WHERE ci.contact_id = entities.id ORDER BY ci.occurred_at DESC LIMIT 1) WHERE EXISTS(…)`; `CREATE INDEX idx_entities_last_interaction ON entities(last_interaction_at)`; `down()` drops index + columns.
- [x] `src/repositories/ContactInteractionRepository.ts` -- add the MAX-guarded `UPDATE entities` in `recordInteraction` (same `iso`, `input.contact_id`, `input.interaction_type`); keep tx-participating (no swallow).
- [x] `src/services/kg/query/EntityQueryBuilder.ts` -- add `'last_interaction'` to `ALLOWED_ORDER_COLUMNS`; `buildOrderClause` branch → `ORDER BY (CASE WHEN last_interaction_at IS NULL THEN 1 ELSE 0 END), last_interaction_at DESC, name ASC`.
- [x] `src/services/transformers/entityToContact.ts` (+ `Contact` types) -- project `lastInteractionAt`/`lastInteractionType`.
- [x] `src/renderer/src/components/ContactTable/useContactTableColumns.tsx` (+ i18n) -- sortable "Last interaction" column (date + type), a11y.
- [x] `src/services/kg/relationship/EngagementSuggestionService.ts` -- repoint interaction signal to `e.last_interaction_at` (Block-If escape if it breaks the ranker's semantics).
- [x] `tests/unit/...` -- backfill correctness; recordInteraction denormalize (newer bumps, older/seen no-op); sort order (recent-first, NULL last) + EXPLAIN uses the index where applicable; type label email/meeting; ranker reads the new column; a11y column label.

**Acceptance Criteria:**

- Given existing `contact_interactions`, when the migration runs, then each contact's `entities.last_interaction_at`/`_type` equals its most-recent interaction; never-interacted contacts stay NULL.
- Given `recordInteraction` with a newer `occurred_at`, when called, then `entities.last_interaction_at`/`_type` update; with an older or already-seen ref, they do not change (idempotent, no full rebuild).
- Given `getByType(contact, sort=last_interaction)`, when queried, then rows are most-recent-first with never-interacted last, and the query uses the live `entities` path (no `contact_list_cache`).
- Given the latest interaction is an email vs a meeting, then `last_interaction_type` is `'email'` vs `'meeting'`, surfaced to the renderer column.
- Given 55.2's reconnect ranker, when it loads candidates, then its interaction signal comes from `entities.last_interaction_at` (the fresh 55.4/55.5 data), not the dead cache field.
- Given the new UI, then strings are i18n keys (en+fr), the column conveys recency by text/`aria-label` not color, and no new IPC channel is added (contract snapshot unchanged).

## Spec Change Log

### 2026-07-13 — Incremental UPDATE gated on the INSERT (review finding)

- **Triggering finding:** the spec said run the entities `UPDATE` unconditionally after the INSERT. But 55.4's `INSERT … ON CONFLICT DO NOTHING` keeps the FIRST `occurred_at` for a re-seen `(contact,source,source_ref)`; a rescheduled-to-later calendar meeting would no-op the INSERT yet the unconditional `< iso` guard would bump `entities.last_interaction_at` past the true `MAX(contact_interactions)` — diverging the denormalized column from its source, and a backfill re-run would reset it.
- **Amended:** the UPDATE runs only when `info.changes > 0` (a row was actually inserted), and adds `AND is_current = 1`. Now entities mirrors `contact_interactions` exactly (first-write-wins per ref) → backfill == incremental. Avoids the divergence known-bad state.
- **KEEP:** the single-choke-point maintenance in `recordInteraction`, the canonical-UTC `iso` reuse, the MAX-guard `<` for genuine newer-wins, and the deterministic backfill tiebreak.

## Review Triage Log

### 2026-07-13 — Review pass

- intent_gap: 0
- bad_spec: 1: (medium 1)
- patch: 3: (medium 1, low 2)
- defer: 3: (medium 2, low 1)
- reject: 0
- addressed_findings:
  - `[medium]` `[bad_spec]` The unconditional entities UPDATE diverged the denormalized column from `contact_interactions` on a re-seen ref carrying a newer timestamp (rescheduled meeting) → gated the UPDATE on the INSERT's `changes > 0`; entities now mirrors the source, backfill == incremental. (Spec Change Log.)
  - `[medium]` `[patch]` The entities UPDATE could bump a soft-deleted/merged-away dead row → added `AND is_current = 1`.
  - `[low]` `[patch]` The backfill's `ORDER BY occurred_at DESC LIMIT 1` picked the type non-deterministically on exact-timestamp ties → added `, source DESC, id DESC` (single row-value subquery keeps date+type atomic).
  - `[low]` `[patch]` Stale `EngagementSuggestionService` doc comment ("Story 55.4 not yet landed") → updated for the `entities.last_interaction_at` repoint.

## Design Notes

**Why Option A:** the live contact list sorts via `kg:entity:getByType`/`EntityQueryBuilder` over `entities`; a cache-based fix (the SM story) would never reach it (dead path). Denormalizing onto `entities` mirrors 55.3's `last_verified_at` exactly and makes the sort real where users see it.

**Single maintenance choke point:** both ingestion paths (Gmail via `EmailMetadataTagWorkflow`, Calendar via `CalendarSyncService`) already call `ContactInteractionRepository.recordInteraction`. Putting the `entities` MAX-update there means one source of truth and automatic idempotency, with zero call-site changes.

**Notes deferred (documented decision):** `contact_interactions` is email+meeting only. The old cache design combined notes+meetings, but that path is dead and never surfaced a live last-interaction. v1 ships email+meeting recency (the highest-value signals); folding `has_note` in (with a note-write hook + combined backfill) is a clean follow-up.

**NULL direction is the mirror of 55.3:** verification staleness put never-verified FIRST (most stale); interaction recency puts never-interacted LAST (least recent). Same portable CASE idiom, flipped.

## Verification

**Commands:**

- `npm run typecheck` -- passes.
- `npm run lint` -- 0 warnings on changed files.
- `npm run test:unit` scoped to the migration, ContactInteractionRepository, EntityQueryBuilder, EngagementSuggestionService, and the renderer column -- green.
- `npm run validate:i18n` -- en/fr parity.
- `npm run test:unit -- ipc-contract-integrity` -- UNCHANGED.

## Auto Run Result

Status: done

**Summary:** Implemented Story 55.5 on the LIVE query path (Option A, consistent with 55.3). Denormalized the most-recent interaction onto `entities` (`last_interaction_at` + `last_interaction_type`), backfilled from 55.4's `contact_interactions` and maintained by a single MAX-guarded `UPDATE` inside `recordInteraction` (gated on the INSERT actually inserting, so entities mirrors `contact_interactions` — backfill == incremental). Added a `last_interaction` live sort (most-recent first, never-interacted LAST) + `idx_entities_last_interaction`; surfaced `lastInteractionAt`/`lastInteractionType` through the projection to a new sortable "Last interaction" contact-table column; and repointed 55.2's reconnect ranker from the dead `contact_list_cache.last_interaction_date` to `entities.last_interaction_at`. No `contact_list_cache` changes; no new IPC channel (contract snapshot unchanged); notes deferred for v1.

**Files changed:** migration `20260713050000-add-entities-last-interaction`; `ContactInteractionRepository` (denormalize UPDATE); `EntityQueryBuilder` (sort branch); `entityToContact` + `entity.types` + renderer `contact.ts` (projection); `useContactTableColumns` (column) + `en.json`/`fr.json`; `EngagementSuggestionService` (ranker repoint); plus tests.

**Review findings:** Blind + Edge Case Hunter (opus) → 1 bad_spec (unconditional UPDATE diverged entities from the source on rescheduled/re-seen refs → gated on `changes > 0`) + 3 patches (`is_current` guard, deterministic backfill tiebreak, stale doc comment). 3 deferred (merge re-parenting of interactions; ranker driving from the cache / notes; column sort-direction no-op) → `deferred-work.md`. Reviewers verified: canonical ISO-Z comparison sound; date+type move atomically; projection survives the live path; migration reversible + ordered; boundaries respected.

**Verification:** `npm run typecheck` clean (main+renderer); changed source lint clean (0 problems; a branch-wide stale-suppression notice is pre-existing/tolerated); 67 unit tests green across the 7 relevant files incl. divergence/idempotency, `is_current` guard, tie determinism, sort order, email/meeting type label, and the ranker repoint; `ipc-contract-integrity` UNCHANGED; `npm run validate:i18n` en/fr parity (3042 keys).

**Residual risks:** (1) merge re-parenting of interactions is unaddressed (deferred, shared with 55.4). (2) The reconnect ranker still drives from `contact_list_cache`, so contacts without a cache row aren't surfaced by the fresh signal (deferred 55.2 enhancement). (3) Notes are excluded from "last interaction" in v1 (documented scoping). (4) `followup_review_recommended: true` — the idempotency/divergence fix touches the shared 55.4 write path.
