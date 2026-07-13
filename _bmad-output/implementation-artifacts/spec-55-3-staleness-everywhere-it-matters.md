---
title: 'Story 55.3 — Staleness Everywhere It Matters (Option A: live query path)'
type: 'feature'
created: '2026-07-13'
status: 'done'
baseline_revision: '1022e2d304d6a203dda4031bf94cf43a5f87061d'
final_revision: '4a5a76937c667cab8ed1ed77418684e1375544e3'
review_loop_iteration: 0
followup_review_recommended: true
context:
  - '{project-root}/_bmad-output/implementation-artifacts/55-3-staleness-everywhere-it-matters.md'
  - '{project-root}/_bmad-output/implementation-artifacts/bmad-dev-auto-result-55-3-staleness-everywhere-it-matters.md'
warnings:
  - oversized
---

<intent-contract>

## Intent

**Problem:** `entities.last_verified_at` exists (55.1) but is invisible — the contact list can't sort/filter by verification staleness, no dashboard tile surfaces it, and the outdated-info insight keys off `updated_at` (which any edit resets, so it measures "last touched", not "last verified").

**Approach (Option A — user-decided):** Surface verification staleness on the **LIVE query path** the real contact list uses (`kg:entity:getByType` → `EntityQueryBuilder` over the `entities` table), NOT the `contact_list_cache` (which is wired to no IPC channel — a dead path). Add a staleness sort, an "unverified 6+ months" filter, a dashboard count tile, a re-check queue view, and repoint the insight to `last_verified_at`.

## Boundaries & Constraints

**Always:**

- Target the LIVE path: `kg:entity:getByType` handler (`src/electron/handlers/migrated/systemHandlers.ts`, schema `entityGetByTypeSchema` in `src/electron/validation/systemSchemas.ts`) → `EntityServiceFacade.queryEntities` → `EntityQueryBuilder`. Do NOT implement on `contact_list_cache` or `ContactListService`, and do NOT use `kg:entity:query` (its sort is dead code).
- Staleness sort = `order_by: 'verification_staleness'`, added to `EntityQueryBuilder.ALLOWED_ORDER_COLUMNS` AND handled by a DEDICATED branch in `buildOrderClause` (it can't be a `SORT_FIELD_MAP` entry — that path always appends the direction). Emit a portable **never-verified-FIRST** (NULL = most stale, consistent with the filter/tile/insight) ordering: `ORDER BY (CASE WHEN last_verified_at IS NULL THEN 0 ELSE 1 END), last_verified_at ASC, name ASC` (do NOT rely on `NULLS LAST` syntax — no existing code uses it; the CASE form is version-safe). [Corrected from NULL-last during review — see Spec Change Log.]
- Filter "unverified ≥ 6 months (incl. never-verified NULL)": add a field to `EntityQueryFilter` (`src/types/kg/entity.types.ts`), a WHERE branch in `EntityQueryBuilder.buildWhereClause` emitting `(last_verified_at IS NULL OR last_verified_at < ?)`, AND explicitly destructure+forward the new filter param in the `getByType` handler (it currently drops `params.filters` — mirror the existing `sortField`/`sortDirection` forwarding; do NOT rely on the generic `filters` bag, it's dead).
- Add `idx_entities_last_verified ON entities(last_verified_at)` in a NEW migration timestamped after `20260713030000` (55.1 deliberately skipped this index; NFR-AR5 needs it for <200ms @ 5k).
- One threshold source of truth: create an exported `STALE_AFTER_MONTHS = 6` constant; the filter, tile count, and insight all use it (no third scale). Align with 55.2's stalest-first ranking semantics.
- NULL = most stale everywhere (tile, filter, insight, sort) — consistent across all four surfaces.
- Insight repoint: `InsightsService.generateOutdatedInfoInsight` switches `entity.updated_at` → `entity.last_verified_at` (NULL ⇒ treat as never-verified/max-stale). Update threshold + description + evidence key to "verification" semantics.
- No new `kg:*` IPC channel — extend the existing `getByType` schema/handler (the Zod `sort.field` regex already accepts `verification_staleness`/`last_verified_at`). A new channel would turn the contract-integrity snapshot + handler-count tests red.
- i18n en.json + fr.json for all new strings; a11y — staleness conveyed by text/icon + `aria-label`, NEVER color alone; controls keyboard-operable.
- Mutations/queries that change visible KG state broadcast `kg:change` where applicable (read paths don't).

**Block If:**

- `EntityProjectionService.projectContacts` (the projector invoked by `getByType`) does NOT carry `last_verified_at → lastVerifiedAt` to the renderer AND cannot be extended without a new channel — verify first; if it needs a new channel to surface the field, HALT.
- AC4's re-check queue is found to REQUIRE building the deep-link-to-LinkedIn-tab navigation plumbing (ContactDetail `activeTab` is local `useState`, not URL-driven — same gap 55.6 deferred). It must NOT — scope AC4 to navigate-to-contact (see Never); if a task can't be done without that plumbing, defer that sub-part.

**Never:**

- No `contact_list_cache` denormalization / trigger / `ContactListService` changes (that was the dead-path plan).
- No new deep-link-to-LinkedIn-tab navigation plumbing in v1 (deferred, consistent with 55.6). AC4's queue rows navigate to the contact profile (existing contact navigation); the user opens the LinkedIn tab there.
- No batch auto-re-check. Does NOT create `last_verified_at` (55.1) or interaction data (55.4). No new IPC channel.

## I/O & Edge-Case Matrix

| Scenario              | Input / State                                            | Expected Output / Behavior                                                                                  | Error Handling |
| --------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | -------------- |
| Sort by staleness     | `getByType(contact, sort=verification_staleness)`        | rows ordered stalest-first, never-verified (NULL) FIRST (most stale), then oldest-verified, then `name ASC` | No error       |
| Filter unverified 6mo | filter `verification_stale=true`                         | only contacts with `last_verified_at < now-6mo` OR NULL                                                     | No error       |
| Index used            | staleness sort/filter query                              | EXPLAIN QUERY PLAN uses `idx_entities_last_verified` (not a full scan)                                      | No error       |
| Dashboard count       | live count of unverified 6mo set                         | `total` from a filtered `getByType` query; matches the filter exactly                                       | No error       |
| Tile click            | click the tile                                           | navigates to contact list pre-filtered to the unverified set                                                | No error       |
| Insight               | contact edited recently but verified long ago (or never) | outdated-info insight FIRES off `last_verified_at` (not `updated_at`)                                       | No error       |
| Re-check queue row    | click a queue row                                        | navigates to that contact's profile (existing nav)                                                          | No error       |
| No contacts stale     | none over threshold                                      | tile shows 0, queue empty, no error                                                                         | No error       |

</intent-contract>

## Code Map

- `src/services/kg/query/EntityQueryBuilder.ts` -- `ALLOWED_ORDER_COLUMNS` (L57-64) + `buildOrderClause` (L222-231, add the `verification_staleness` branch) + `buildWhereClause` (L160-220, add the staleness predicate).
- `src/types/kg/entity.types.ts` -- `EntityQueryFilter` (L110-120, add `verification_stale`/`verification_stale_before`).
- `src/electron/handlers/migrated/systemHandlers.ts` -- `kg:entity:getByType` handler (L150-289): destructure+forward the new filter to `queryEntities`'s filter arg (currently drops `params.filters`).
- `src/electron/validation/systemSchemas.ts` -- `entityGetByTypeSchema` (L12-29): accept the new filter field (sort.field regex already accepts the new order_by).
- `src/database/migrations/20260713040000-add-entities-last-verified-index.ts` -- NEW: `CREATE INDEX idx_entities_last_verified ON entities(last_verified_at)`.
- `src/services/.../EntityProjectionService.ts` -- VERIFY/ensure `projectContacts` carries `last_verified_at → lastVerifiedAt` (getByType's projector; may differ from `entityToContact.ts:168`).
- `src/services/kg/intelligence/InsightsService.ts` -- `generateOutdatedInfoInsight` (L378-404): `updated_at`→`last_verified_at`; verify the entity loader feeding `generateInsights` selects `last_verified_at`.
- `src/services/kg/staleness/stalenessConstants.ts` (or similar) -- NEW `STALE_AFTER_MONTHS = 6` + a helper `stalenessCutoffIso(now)`.
- Renderer: `useContactsLogic.ts` / `useUnifiedData.ts` (`useContacts` sort/filter forward), `useContactTableColumns.tsx` (staleness sort option/column), `Dashboard.tsx` (3rd StatCard, `useRecentEntities`-style filtered `.total`), a re-check queue view + entry, `en.json`/`fr.json`.

## Tasks & Acceptance

**Execution:**

- [x] `src/database/migrations/20260713040000-add-entities-last-verified-index.ts` -- create `idx_entities_last_verified` on `entities(last_verified_at)`; `down()` drops it.
- [x] `src/services/kg/staleness/stalenessConstants.ts` -- export `STALE_AFTER_MONTHS = 6` + `stalenessCutoffIso(now: Date)`; used by filter, tile, insight.
- [x] `src/services/kg/query/EntityQueryBuilder.ts` -- add `'last_verified_at'`+`'verification_staleness'` to `ALLOWED_ORDER_COLUMNS`; `buildOrderClause` branch for `verification_staleness` → `ORDER BY (CASE WHEN last_verified_at IS NULL THEN 1 ELSE 0 END), last_verified_at ASC, name ASC`; `buildWhereClause` staleness predicate `(last_verified_at IS NULL OR last_verified_at < ?)` gated by the new filter field.
- [x] `src/types/kg/entity.types.ts` + `src/electron/validation/systemSchemas.ts` + `src/electron/handlers/migrated/systemHandlers.ts` -- add the filter field to `EntityQueryFilter` + Zod schema, and destructure+forward it in the `getByType` handler.
- [x] `EntityProjectionService.projectContacts` -- ensure `lastVerifiedAt` is projected (verify; add if missing).
- [x] `src/services/kg/intelligence/InsightsService.ts` -- repoint `generateOutdatedInfoInsight` to `last_verified_at` (NULL ⇒ max-stale), update threshold/description/evidence; verify the entity loader selects `last_verified_at`.
- [ ] Renderer sort + filter -- add "least recently verified" sort option (forwarded as `verification_staleness`) and an "unverified 6+ months" filter control through `useContactsLogic`/`useUnifiedData`/`useContactTableColumns`; i18n + a11y (text/label, not color).
- [ ] Renderer dashboard tile -- 3rd `StatCard` "N unverified 6+ months" fed by a filtered live count (`.total`); click navigates to the pre-filtered contact list; `data-testid`, i18n, `aria`.
- [ ] Re-check queue view -- lists stalest contacts (staleness sort + limit) with per-row navigate-to-contact; entry point (nav item or from the tile). i18n + a11y (list semantics, keyboard). (LinkedIn-tab deep-link deferred — Never.)
- [x] `tests/unit/...` -- migration/index present; sort orders stalest-first NULL-last + EXPLAIN uses `idx_entities_last_verified`; filter matches definition; live count matches filter; insight fires off `last_verified_at` not `updated_at` (edited-recently-but-verified-long-ago flags stale); a11y staleness indicator carries text/`aria-label`.

**Acceptance Criteria:**

- Given a contact list sorted by `verification_staleness`, when queried via `getByType`, then rows are stalest-first with never-verified (NULL) last, and EXPLAIN QUERY PLAN uses `idx_entities_last_verified`.
- Given the "unverified 6+ months" filter, when applied, then only contacts with `last_verified_at` older than `STALE_AFTER_MONTHS` or NULL are returned, via the live path (no `contact_list_cache`).
- Given the dashboard, when it loads, then a tile shows the live count of the unverified set (same definition as the filter), and clicking it navigates to the pre-filtered list.
- Given a contact edited recently but verified long ago (or never), when insights generate, then the outdated-info insight fires based on `last_verified_at`, not `updated_at`.
- Given the re-check queue, when it renders, then it lists the stalest contacts and each row navigates to the contact profile (no LinkedIn-tab deep-link in v1).
- Given all new UI, when inspected, then strings are i18n keys (en+fr) and staleness is conveyed by text/icon + `aria-label`, never color alone; no new IPC channel is added (contract-integrity snapshot unchanged).

## Spec Change Log

### 2026-07-13 — NULL ordering corrected (review finding, HIGH)

- **Triggering finding:** the staleness sort ranked never-verified (NULL) LAST, contradicting this spec's own invariant "NULL = most stale everywhere" and truncating never-verified contacts (the highest re-check priority) off the bottom of the limited re-check queue.
- **Amended:** Always constraint + I/O matrix now specify never-verified FIRST (`CASE WHEN last_verified_at IS NULL THEN 0 ELSE 1 END`). Avoids the known-bad state where the re-check queue lists fresh contacts while omitting never-verified ones.
- **KEEP:** the portable CASE-based ordering (no `NULLS LAST`), the parameterized filter cutoff, and the single `stalenessCutoffIso` threshold source — all worked and must survive.

### 2026-07-13 — Index-serves-filter clarification

- The `idx_entities_last_verified` index accelerates the FILTER/count path (`last_verified_at IS NULL OR < ?`), which is the NFR-AR5-critical surface (the "unverified" filter + dashboard tile). The staleness SORT's leading CASE expression forces a temp b-tree (fine at 5k); the EXPLAIN test asserts index usage on the filter query, not the sort. AC index expectation reads accordingly.

## Review Triage Log

### 2026-07-13 — Review pass

- intent_gap: 0
- bad_spec: 1: (high 1)
- patch: 7: (high 1, medium 1, low 5)
- defer: 2: (medium 1, low 1)
- reject: 0
- addressed_findings:
  - `[high]` `[bad_spec]` Re-check queue applied no staleness filter AND the sort ranked never-verified (NULL) last → queue listed fresh contacts and truncated the never-verified (stalest) ones. Corrected the spec invariant to NULL-first, flipped the `buildOrderClause` CASE, and added `{ verification_stale: true }` to the queue query; empty-state now means "no stale contacts". (Spec Change Log entry 1.)
  - `[high]` `[patch]` `generateOutdatedInfoInsight` emitted "never verified" for EVERY entity type (companies never get `last_verified_at`) and for brand-new contacts — gated to contact-type entities and suppressed NULL until `created_at` is older than the cutoff.
  - `[medium]` `[patch]` Insight computed its cutoff with local-time `setMonth` (a divergent third scale) → now uses the shared UTC `stalenessCutoffIso`.
  - `[low]` `[patch]` `verification_stale_before` schema tightened to `z.string().datetime()`.
  - `[low]` `[patch]` Month-end rollover (Aug 31 − 6mo) clamped in both backend + renderer cutoff helpers.
  - `[low]` `[patch]` Dashboard tile ignored the count hook's `error` (rendered a misleading "0") → neutral `—` fallback with aria-label.
  - `[low]` `[patch]` Two new SQLite test files' DB-type mismatches fixed; added a `countEntities` filtered-count test proving tile==filter parity.

## Design Notes

**Why Option A (user-decided):** `contact_list_cache` is wired to no IPC channel; the live list renders via `kg:entity:getByType` over `entities`. Implementing on the cache would be a dead feature. Option A adds the sort/filter/tile/insight on the live path where the user actually sees them. (See `bmad-dev-auto-result-55-3-*.md`.)

**Portable NULL-last ordering:** `(CASE WHEN last_verified_at IS NULL THEN 1 ELSE 0 END), last_verified_at ASC, name ASC` — avoids `NULLS LAST` (unused elsewhere in the codebase, version-dependent). The index `idx_entities_last_verified` still serves the range/order.

**AC4 scoping:** the "one-click open in LinkedIn tab" needs deep-link nav plumbing (ContactDetail `activeTab` is local state) — the same gap 55.6 deferred. v1: the queue lists stalest contacts and navigates to each contact; opening the LinkedIn tab is the user's next step there. Deferred: the auto-open-LinkedIn-tab deep-link (couple it with 55.6's deferred nav work).

**Two verify-before-relying hops:** `EntityProjectionService.projectContacts` must carry `lastVerifiedAt` (the getByType projector may differ from `entityToContact.ts`); the insight's entity loader must select `last_verified_at`. Both are explicit implementation checks, not assumptions.

## Verification

**Commands:**

- `npm run typecheck` -- expected: passes.
- `npm run lint` -- expected: 0 warnings on changed files.
- `npm run test:unit` scoped to EntityQueryBuilder, the staleness constant, InsightsService, the new migration, and the renderer sort/tile tests -- expected: green; EXPLAIN test proves index usage; insight test proves the updated_at→last_verified_at fix.
- `npm run test:unit -- ipc-contract-integrity` -- expected: UNCHANGED (no new channel).

## Auto Run Result

Status: done

**Summary:** Implemented Story 55.3 on the LIVE query path (Option A, user-decided). Verification staleness now surfaces across four surfaces via `kg:entity:getByType` → `EntityQueryBuilder` over `entities` (NOT the dead `contact_list_cache`): a `verification_staleness` sort (never-verified first = most stale), an "unverified 6+ months" filter (incl. NULL), a dashboard count tile, a re-check queue view (navigate-to-contact; LinkedIn-tab deep-link deferred, consistent with 55.6), and the outdated-info insight repointed from `updated_at` to `last_verified_at`. New `idx_entities_last_verified` index (serves the filter/count — NFR-AR5), a single `STALE_AFTER_MONTHS = 6` / `stalenessCutoffIso` threshold source shared by filter, tile, and insight. No new IPC channel (extends `getByType`); contract-integrity snapshot unchanged; en/fr i18n parity validated.

**Files changed:** migration `20260713040000-add-entities-last-verified-index`; `stalenessConstants.ts`; `EntityQueryBuilder.ts` (sort branch + filter predicate); `entity.types.ts` + `systemSchemas.ts` + `systemHandlers.ts` (filter forward); `InsightsService.ts` (repoint + contact gating); renderer `useContactsLogic`/`useContactTableColumns`/`useUnifiedData` wiring, `staleness.ts` util, `useStaleContactsCount` hook, `Dashboard.tsx` tile, `ReCheckQueue.tsx` + route/nav, `en.json`/`fr.json`; plus tests.

**Review findings:** Blind + Edge Case Hunter (opus) → 1 bad_spec (NULL-ordering contradiction, corrected to NULL-first + queue filter) + 7 patches (insight spam gating, UTC threshold unification, schema `.datetime()`, month-end clamp, dashboard error fallback, test-type hygiene, filtered-count parity test). 2 deferred (pre-existing `company_id` drop when composed with staleness; column sort-arrow direction no-op) → `deferred-work.md`. Reviewers verified: cutoff is a bound param (no injection); stored `last_verified_at` and `stalenessCutoffIso` share ISO-Z format (comparison sound); tile count == filtered list set (same `buildWhereClause`, both include NULL); `lastVerifiedAt` reaches the renderer via `entityToContact`/`EntityMapperHelper`; boundaries respected.

**Verification:** `npm run typecheck` pass (main+renderer, and tsconfig.test.json clean); changed source lint 0 warnings; `npm run validate:i18n` parity (en/fr 3037); 63 unit tests green across the 8 relevant files incl. never-verified-first sort, filter==count parity, insight fires off last_verified_at (edited-recently-but-verified-long-ago) and does NOT spam companies/new-contacts, EXPLAIN uses `idx_entities_last_verified` on the filter, a11y text/aria (not color). `ipc-contract-integrity` UNCHANGED.

**Residual risks:** (1) `company_id` + staleness filter composition is still broken on this live path (pre-existing; deferred). (2) The re-check queue's "one-click open in LinkedIn tab" (AC4) is scoped to navigate-to-contact in v1 — the auto-open-LinkedIn-tab deep-link is deferred (couple with 55.6's deferred nav). (3) `followup_review_recommended: true` — the review changed core sort/queue/insight semantics.
