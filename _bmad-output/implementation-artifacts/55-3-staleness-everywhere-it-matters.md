# Story 55.3: Staleness Everywhere It Matters

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want stale contacts visible in the list, on the dashboard, and as a work queue,
so that keeping data fresh becomes a routine, not an archaeology project.

**Epic context:** Epic 55 "Freshness Cockpit." With `last_verified_at` now a real column (Story 55.1), this story SURFACES staleness across three UI surfaces — contact-list sort/filter, a dashboard tile, and a re-check queue — and repoints the existing outdated-info insight from `updated_at` to `last_verified_at`. This is the visible payoff of the epic: freshness stops being a write-only backend fact and becomes a routine the user acts on.

**Audience:** Full-stack — a cache-denormalization migration, a service stat, an `order_by`/filter extension, an insight repoint, a dashboard tile, and a new re-check queue view. Performance-sensitive: the list sort must stay under 200 ms at 5k contacts.

**The load-bearing constraint:** staleness sort/filter runs over `contact_list_cache`, but `last_verified_at` lives on `entities`. To hit the <200 ms budget, denormalize `last_verified_at` into the cache with an index — do NOT join `entities` at query time for the list sort (NFR-AR5).

## Acceptance Criteria

1. **AC1 — `last_verified_at` denormalized into `contact_list_cache` + indexed.** A migration adds `last_verified_at TEXT` to `contact_list_cache`, backfills it from `entities.last_verified_at`, adds `idx_contact_cache_last_verified` (`last_verified_at ASC`), and maintains it going forward (trigger on `entities` update when `last_verified_at` changes, OR the 55.1 verify write-path also updates the cache row — Dev Notes). (FR-AR27, NFR-AR5)

2. **AC2 — Sort/filter by verification staleness.** `order_by` gains `'verification_staleness'` (`ORDER BY last_verified_at ASC NULLS LAST, name ASC` — never-verified last). A filter "unverified 6+ months" is available. The contact table exposes this as a sortable column/option and a filter control. Rendering stays **< 200 ms at 5k contacts** — verified by the index (EXPLAIN QUERY PLAN uses `idx_contact_cache_last_verified`, not a scan). (FR-AR27, NFR-AR5)

3. **AC3 — Dashboard tile "N contacts unverified for 6+ months".** A `StatCard` on the dashboard shows the count of contacts whose `last_verified_at` is older than 6 months (or NULL, per policy). Clicking it navigates to the contact list pre-filtered to that set. The count comes from a backend stat (extend `ContactListService.getContactListStats`), not a client-side scan. (FR-AR27, UX-DR4)

4. **AC4 — Re-check queue view.** A view lists the stalest contacts (verification staleness order) with a one-click "open in LinkedIn tab" action per row that drives the existing single-contact check-updates flow (`kg:linkedin-tab:*`). No batch auto-check — the user opens each and clicks check. (UX-DR4)

5. **AC5 — Outdated-info insight keys off `last_verified_at`.** `InsightsService.generateOutdatedInfoInsight` switches from `entity.updated_at` to `entity.last_verified_at` (with a documented fallback when NULL — treat as never-verified/max-stale or skip). Threshold and description updated to "verification" semantics. (FR-AR28)

6. **AC6 — i18n + a11y; staleness never color-alone.** All new strings via translation keys (`en.json` + `fr.json`). Sort/filter controls, the tile, and the queue meet the a11y checklist (`aria-label`, keyboard-operable, focus). Staleness is conveyed by **text/icon + label**, never color alone (a stale badge must carry a text label or `aria-label`, not just a red dot). (NFR-AR6)

## Tasks / Subtasks

- [ ] **Task 1 — Cache denormalization migration** (AC: 1, 2)
  - [ ] 1.1 New migration `src/database/migrations/20260707000000-add-last-verified-to-contact-cache.ts` (sorts after 55.1's `20260706…`). `ALTER TABLE contact_list_cache ADD COLUMN last_verified_at TEXT;`
  - [ ] 1.2 Backfill: `UPDATE contact_list_cache SET last_verified_at = (SELECT e.last_verified_at FROM entities e WHERE e.id = contact_list_cache.id);`
  - [ ] 1.3 `CREATE INDEX IF NOT EXISTS idx_contact_cache_last_verified ON contact_list_cache(last_verified_at);`
  - [ ] 1.4 Maintenance: add an `AFTER UPDATE ON entities WHEN NEW.last_verified_at IS NOT OLD.last_verified_at` trigger that updates the cache row — OR (preferred if simpler) have 55.1's dedicated verify write-path update the cache column in the same call. Pick ONE and document; do not do both.
  - [ ] 1.5 Also patch `ContactListService.refreshContactCache()` (the `INSERT…SELECT` rebuild) so a full rebuild derives `last_verified_at` from `entities` instead of dropping it (mirror how 55.5 fixes `last_interaction_date`).
- [ ] **Task 2 — Sort + filter** (AC: 2, 6)
  - [ ] 2.1 `src/types/kg/entity.types.ts:141` — extend `order_by` union with `'verification_staleness'`.
  - [ ] 2.2 `src/services/kg/contacts/ContactListService.ts` `buildOrderClause()` (L320-334) — add the case `ORDER BY last_verified_at ASC NULLS LAST, name ASC`. Add a filter predicate for "unverified ≥ 6 months" in `buildCountQuery`/where-clause (L300-314).
  - [ ] 2.3 Renderer: add the sort option/column in `useContactTableColumns.tsx` and a filter control; wire through `useContactsLogic.ts` → `useUnifiedData` `sort` → backend `order_by` (existing plumbing). i18n label + tooltip + `aria` per existing column patterns.
  - [ ] 2.4 EXPLAIN QUERY PLAN check: assert index usage for the staleness sort (a test asserting the plan mentions `idx_contact_cache_last_verified`).
- [ ] **Task 3 — Dashboard tile** (AC: 3, 6)
  - [ ] 3.1 Extend `ContactListService.getContactListStats()` (L146-187) with `unverified_count` (contacts with `last_verified_at < now-6mo` OR NULL — match the filter's definition exactly).
  - [ ] 3.2 `src/renderer/src/pages/Dashboard.tsx` — add a third `StatCard` (after Contacts/Companies, L52-67) fed from the metrics/stats hook; `onClick` navigates to `/contacts` with the staleness filter applied (query param or store state). `data-testid`, i18n label, `aria`.
- [ ] **Task 4 — Re-check queue view** (AC: 4, 6)
  - [ ] 4.1 New view/component listing the top-N stalest contacts (verification order) — reuse the contact-list query with the staleness sort + limit. Each row has an "open in LinkedIn tab" button.
  - [ ] 4.2 Wire the button to the existing single-contact flow: `attachLinkedInTab` / `kg:linkedin-tab:check-updates` (`src/renderer/src/ipc/operations/linkedinTabOperations.ts`, `useLinkedInTabCheckUpdates.ts`). No new backend — reuse `linkedinTabHandlers.ts`.
  - [ ] 4.3 i18n + a11y (list semantics, `aria-current`, keyboard). Route/entry point (nav item or dashboard-tile → queue).
- [ ] **Task 5 — Insight repoint** (AC: 5)
  - [ ] 5.1 `src/services/kg/intelligence/InsightsService.ts` `generateOutdatedInfoInsight` (L378-404): replace `entity.updated_at` (L383, L386, L396) with `entity.last_verified_at`; handle NULL (document: skip, or emit "never verified"). Update threshold semantics + description string + evidence key.
  - [ ] 5.2 Ensure the entity passed to the insight generator carries `last_verified_at` (it reads the raw entity — confirm the load path includes the new column).
- [ ] **Task 6 — Tests** (AC: 1, 2, 3, 5, 6)
  - [ ] 6.1 Migration test: cache column added, backfilled from entities, index present.
  - [ ] 6.2 Sort test: stalest-first ordering, NULLs last; EXPLAIN uses the index; timing sanity at scale (seed ~5k, assert well under budget — or assert index plan as the proxy).
  - [ ] 6.3 Stat test: `unverified_count` matches the filter definition on seeded data.
  - [ ] 6.4 Insight test: insight fires off `last_verified_at`, not `updated_at` (a contact edited recently but verified long ago now flags stale — the exact bug being fixed).
  - [ ] 6.5 a11y: staleness indicator carries text/`aria-label`, not color alone.

## Dev Notes

### Previous Story Intelligence (Stories 55.1, 55.2)

- **55.1** added `entities.last_verified_at` (nullable), the dedicated verify write-path, the `entityToContact.ts` projection mapping (`lastVerifiedAt`), and possibly `idx_entities_last_verified`. This story denormalizes that column into `contact_list_cache` for fast list queries. Coordinate index naming with 55.1 (cache index is a different table — `idx_contact_cache_last_verified` — so no collision, but confirm).
- **55.2** built the reconnect ranker reading `last_verified_at` + `last_interaction_date`. This story and 55.2 both define staleness/urgency cutoffs — **align them** (6-month unverified / 12-month outdated). Reuse the same day thresholds; don't invent a third scale.
- The `contact_list_cache` is trigger-maintained (`20260609000000-fix-contact-list-cache-triggers.ts`) and rebuilt by `ContactListService.refreshContactCache()` only when empty. Both paths currently ignore `last_verified_at` — you own maintaining it on both.

### Current state (READ FIRST)

- `src/services/kg/contacts/ContactListService.ts` — `refreshContactCache()` (L92-141) hardcodes many `NULL`s (the "simplified" rebuild); `buildOrderClause()` (L320-334) has cases `name`/`company`/`last_interaction`/`created_at`; `buildCountQuery`/where (L300-314) filters `search` + `company_id`; `getContactListStats()` (L146-187).
- `src/database/migrations/20251008000000-add-contact-list-cache.ts` — cache schema (already has `last_interaction_date/type`, `linkedin_url`, `current_company`, etc.; NO verification column) + indexes (L48-72).
- `src/types/kg/entity.types.ts:141` — `order_by` union.
- `src/renderer/src/pages/Dashboard.tsx` — `StatCard` grid (L52-67), two tiles, metrics hook.
- `src/renderer/src/components/molecules/StatCard` — the tile component.
- `src/renderer/src/components/ContactTable/VirtualizedContactTable.tsx` (`onSortChange`, L60-62/456), `useContactTableColumns.tsx` (sortable columns), `src/renderer/src/pages/contacts/useContactsLogic.ts` (sort state L104-144), `src/renderer/src/hooks/domain/useUnifiedData.ts` (forwards `sort`).
- `src/services/kg/intelligence/InsightsService.ts:378-404` — the insight (keys off `updated_at`).
- `src/renderer/src/ipc/operations/linkedinTabOperations.ts` (`checkUpdates: 'kg:linkedin-tab:check-updates'`, `attachLinkedInTab`), `src/renderer/src/components/ContactDetail/tabs/useLinkedInTabCheckUpdates.ts`, `src/electron/handlers/migrated/linkedinTabHandlers.ts` — the single-contact re-check primitives to batch.
- i18n: `src/renderer/src/i18n/locales/en.json` (existing `sort`, `sortBy`, `lastInteraction`, `aiVerified`) + `fr.json`.

### Why the insight repoint matters (evidence)

`docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` UU-6: the insight "keys off `updated_at`, which any trivial edit resets — so it measures 'last touched,' not 'last verified.'" The AC6.4 test (edited-recently-but-verified-long-ago flags stale) is the direct proof this is fixed.

### Performance (NFR-AR5)

Sort must not join `entities` at query time — that's why AC1 denormalizes. The staleness index is single-column ascending; NULLS LAST is handled by SQLite's default NULL ordering with `ASC` (NULLs sort first with ASC — so use `ORDER BY last_verified_at IS NULL, last_verified_at ASC` or `NULLS LAST` explicitly per the SQLite version's support; verify the codebase's existing `last_interaction` clause which uses `NULLS LAST` at L327 — mirror it).

### Naming / conventions

- Cache column: `last_verified_at` (snake_case, TEXT ISO like the sibling cache timestamps).
- `order_by` value: `'verification_staleness'`.
- Renderer strings: i18n keys only; color never the sole staleness signal.

### What this story does NOT do

- ❌ Does NOT create `last_verified_at` (55.1 owns it) or interaction data (55.4).
- ❌ Does NOT build a batch auto-re-check — the queue is one-click-per-contact into the existing flow.
- ❌ Does NOT implement the reconnect ranker (55.2).

### Project Structure Notes

CREATE:

- `src/database/migrations/20260707000000-add-last-verified-to-contact-cache.ts`
- Re-check queue view component under `src/renderer/src/...` (+ route/entry)
- Tests (migration, sort/plan, stat, insight, a11y)

UPDATE:

- `src/services/kg/contacts/ContactListService.ts` (order clause, filter, stat, rebuild SELECT)
- `src/types/kg/entity.types.ts` (order_by union)
- `src/renderer/src/pages/Dashboard.tsx` (tile) + metrics hook
- `src/renderer/src/components/ContactTable/useContactTableColumns.tsx` + `useContactsLogic.ts` (sort/filter UI)
- `src/services/kg/intelligence/InsightsService.ts` (insight repoint)
- `src/renderer/src/i18n/locales/en.json` + `fr.json`

### References

- Epic: `_bmad-output/planning-artifacts/epics/epic-55-freshness-cockpit.md` § "Story 55.3" (L803-817); FR-AR27 (L76), FR-AR28 (L77), NFR-AR5 (L127), UX-DR4 (L162).
- Architecture review: `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` UU-6, O-3.
- MEMORY.md → "mutations must broadcast kg:change"; "aria-label on non-interactive span needs tabIndex"; "Renderer caches are fast-path, not fetch gates"; "Test-setup CREATE TABLE masks missing prod migrations".

## Open Questions for Architect (resolve before merging the story PR)

1. **Cache maintenance mechanism.** Trigger on `entities.last_verified_at` change vs. 55.1's verify write-path updating the cache directly. Trigger is DB-authoritative (survives any writer); write-path is simpler but misses future writers. Recommend the trigger.
2. **NULL semantics for the tile/filter/insight.** Does "unverified 6+ months" INCLUDE never-verified (NULL) contacts? Recommend yes (NULL = most stale) — but confirm so tile count, filter, and insight all agree.
3. **Re-check queue location.** Standalone nav view, a dashboard sub-page, or a mode of the contact list? Recommend a dedicated view reachable from the dashboard tile.
4. **Threshold source of truth.** Where do the 6-month / 12-month constants live so 55.2, 55.3, and the insight share them? Recommend a single exported constant.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
