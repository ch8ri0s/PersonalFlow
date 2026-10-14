# Story 55.1: last_verified_at — a Real Verification Timestamp

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user maintaining contact freshness,
I want each contact to carry when its data was last verified against a source,
so that staleness reflects reality, not the last time I fixed a typo.

**Epic context:** Epic 55 "Freshness Cockpit" makes staleness visible and actionable — never a silent edit. Story 55.1 is the **foundation column** the rest of the epic reads: a new `last_verified_at` timestamp on the `entities` table, distinct from `updated_at`, written **only** by real verification events (embedded-tab LinkedIn checks, extension capture applies, explicit user "mark verified"). Everything downstream — the reconnect ranker (55.2), the staleness sort/tile/re-check-queue and the outdated-info insight (55.3) — keys off this field. If it gets bumped by unrelated edits, the entire epic measures "last touched" instead of "last verified," which is exactly the bug this story exists to prevent.

**Audience:** Backend-heavy. One migration, one Entity type field, one Contact-projection mapping, three verification write-sites, and (optionally) a thin "mark verified" IPC channel + button. No new scan pipeline.

**The single load-bearing invariant (non-negotiable):** `last_verified_at` MUST move independently of `updated_at`. Editing a note, tag, headline, embedding, or any generic property MUST NOT touch `last_verified_at`. A regression test proving the two move independently is an acceptance criterion, not a nice-to-have. This is enforced structurally by keeping `last_verified_at` **out of** the generic entity-update SET clauses and giving it a dedicated write path.

## Acceptance Criteria

1. **AC1 — `last_verified_at` column added to `entities`.** A new forward migration adds `last_verified_at DATETIME` (nullable, no default) to the `entities` table. Latest existing migration is `20260609000000-fix-contact-list-cache-triggers.ts`; the new file MUST sort strictly after it (e.g. `20260706000000-add-entity-last-verified-at.ts`). Migrations are auto-discovered by glob in filename order (`src/database/migrationConfig.ts`) — no index/registration file to edit. `down()` drops the column (SQLite: table-rebuild pattern, or documented no-op if the codebase's other `down()`s omit column-drops — match the prevailing convention in `src/database/migrations/`). (FR-AR25)

2. **AC2 — Backfill from existing LinkedIn-diff observations.** The same migration backfills initial values: for each entity, set `last_verified_at` to the most-recent `observed_at` (verify the actual timestamp column — see Dev Notes) of its `observation_type IN ('linkedin_diff_checked', 'linkedin_diff_applied')` observations. Entities with no such observation stay `NULL` (correctly "never verified"). Single UPDATE…SELECT, no per-row loop. (FR-AR25)

3. **AC3 — Embedded-tab check writes it (change AND no-change).** Both LinkedIn embedded-tab paths that already record observations now also stamp `last_verified_at = now` on the contact:
   - No-change path: `recordNoChangesObservation()` in `src/electron/services/linkedinTabDiff.ts` (writes `linkedin_diff_checked`).
   - Applied path: `src/electron/services/linkedinTabDiffRelationApply.ts` and `src/electron/services/linkedinTabDiffContactScalars.ts` (write `linkedin_diff_applied`).
     The stamp happens in the same transaction as the observation write, using the same `now` value already computed there. A profile checked with no changes still counts as verified. (FR-AR25)

4. **AC4 — Extension capture apply writes it.** When an extension/embedded capture applies field changes to a contact (the diff/apply path), `last_verified_at` updates to the capture time. This is covered by AC3's applied paths if the extension routes through the same diff engines; if a separate apply path exists, it stamps too. (FR-AR25)

5. **AC5 — Explicit "mark verified" user action writes it.** A user can mark a contact verified without changing any field. This sets `last_verified_at = now` and nothing else — no `updated_at` bump beyond what the dedicated write requires, no observation-of-edit noise. Exposed via a new IPC channel under an already-whitelisted prefix (see Dev Notes) and a small affordance on the contact detail surface (i18n key + `aria-label`).

6. **AC6 — Independence regression test (the core proof).** A test asserts: (a) a generic property/note/tag update bumps `updated_at` but leaves `last_verified_at` unchanged; (b) a verify event (embedded-tab check, apply, or mark-verified) bumps `last_verified_at`; (c) the two timestamps can hold different values on the same row simultaneously. This test is the guardrail that keeps the whole epic honest. (FR-AR25)

7. **AC7 — snake_case → camelCase through the IPC transform.** `last_verified_at` (backend) surfaces to the renderer as `lastVerifiedAt`. Because the Contact projection is an **explicit field-by-field builder** (`src/services/transformers/entityToContact.ts`), the field MUST be added there — the generic recursive camelCase transform alone will NOT carry it for Contacts (the projection drops unmapped fields). Add `lastVerifiedAt?: string` to the `Contact` interface and map it from `entity.last_verified_at`. (FR-AR25, NFR-AR6)

8. **AC8 — Entity type carries it.** Add `last_verified_at?: string;` to `interface Entity` in `src/types/kg/entity.types.ts` (Audit block, next to `updated_at`). Do NOT add it to `EntityUpdateData` (that would invite it into the generic update allowlist — see AC6/Dev Notes).

## Tasks / Subtasks

- [ ] **Task 1 — Migration: add column + backfill** (AC: 1, 2)
  - [ ] 1.1 Create `src/database/migrations/20260706000000-add-entity-last-verified-at.ts` (SPDX `EUPL-1.2` header, `up(db)`/`down(db)` signature matching sibling migrations, `import type Database from 'better-sqlite3-multiple-ciphers'`).
  - [ ] 1.2 `up()`: `ALTER TABLE entities ADD COLUMN last_verified_at DATETIME;`
  - [ ] 1.3 `up()`: backfill — `UPDATE entities SET last_verified_at = (SELECT MAX(o.observed_at) FROM observations o WHERE o.entity_id = entities.id AND o.observation_type IN ('linkedin_diff_checked','linkedin_diff_applied')) WHERE EXISTS (…);` **First verify** which observations column holds the verify timestamp (`observed_at` vs `created_at` vs parsing `content`) — see Dev Notes / Open Questions.
  - [ ] 1.4 Optional index: `CREATE INDEX IF NOT EXISTS idx_entities_last_verified ON entities(last_verified_at);` (staleness sort in 55.3 will need it; adding it here is cheap and forward-compatible — but 55.3 may add it with its filter predicate, so avoid a duplicate — coordinate via the index name).
  - [ ] 1.5 `down()`: mirror the prevailing convention (column-drop via table rebuild, or documented no-op).
- [ ] **Task 2 — Entity type + Contact projection** (AC: 7, 8)
  - [ ] 2.1 `src/types/kg/entity.types.ts` — add `last_verified_at?: string;` to `interface Entity` audit block. Do NOT touch `EntityUpdateData`.
  - [ ] 2.2 `src/services/transformers/entityToContact.ts` — add `lastVerifiedAt?: string` to `interface Contact`; map `lastVerifiedAt: entity.last_verified_at` in the explicit builder.
- [ ] **Task 3 — Dedicated verify write path** (AC: 3, 4, 5, 6)
  - [ ] 3.1 Add a narrow repository method (e.g. `EntityCRUDRepository.markVerified(id, at)` / or a `stampVerifiedAt`) that issues `UPDATE entities SET last_verified_at = ? WHERE id = ?` — **separate from** the generic `update()` allowlist (`src/repositories/entity/EntityCRUDRepository.ts` L155-161) and `EntityUpdateService.performUpdate` SET clause. This method is the ONLY writer of the column at runtime.
  - [ ] 3.2 Call it from the three observation-writing sites: `linkedinTabDiff.ts` (no-change), `linkedinTabDiffRelationApply.ts` and `linkedinTabDiffContactScalars.ts` (applied) — inside their existing transactions, reusing their `now`.
  - [ ] 3.3 Do NOT let the contact-scalar apply's existing `entityService.updateEntity(contactId, { properties })` be the verify-stamp vehicle (it bumps `updated_at`); stamp via the dedicated method so the two timestamps stay decoupled and the stamp still fires on the no-change path.
- [ ] **Task 4 — "Mark verified" IPC + UI** (AC: 5)
  - [ ] 4.1 Add channel (e.g. `kg:entity:markVerified` — reuses the already-whitelisted `kg:entity:` prefix, avoiding the three-mirror prefix dance) via the handler factory: Zod schema `{ id: string }`, rateLimit, handler calling the Task 3.1 method, returns `{ success, data: { lastVerifiedAt } }`.
  - [ ] 4.2 Broadcast `kg:change` after the write so open list/detail views refresh (MEMORY: mutations must broadcast `kg:change`).
  - [ ] 4.3 Renderer: a small "Mark verified" affordance on the contact detail surface — i18n key (`en.json` + `fr.json`), `aria-label`, uses the existing entity mutation hook pattern.
- [ ] **Task 5 — Tests** (AC: 1, 2, 3, 6)
  - [ ] 5.1 Migration test: column exists after `up`; backfill sets the MAX observation timestamp for a seeded contact with two diff observations; a contact with none stays NULL. (Real in-memory SQLite — no mocks, per project convention.)
  - [ ] 5.2 **Independence test (AC6):** seed a contact; update a property → `updated_at` changes, `last_verified_at` unchanged; call markVerified → `last_verified_at` changes, `updated_at` not bumped by the verify path; assert both can differ.
  - [ ] 5.3 Embedded-tab test: no-change check stamps `last_verified_at`; apply stamps it.
  - [ ] 5.4 Handler/contract: if a new channel prefix were introduced it would need the three-mirror update + snapshot — using `kg:entity:` avoids that; still regenerate the ipc-contract snapshot if the channel list changes (`tests/unit/architecture/ipc-contract-integrity.test.ts`).

## Dev Notes

### Why this is the foundation

Same shape as Story 46.1: a thin, regression-free contract that every later story in the epic depends on. The product-review evidence (`docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md`, UU-6 and O-3) is explicit: today the one freshness signal (`InsightsService.generateOutdatedInfoInsight`, 365-day) keys off `updated_at`, "which any trivial edit resets — so it measures 'last touched,' not 'last verified.'" And `linkedin_diff_checked_at` observations are "written on every no-change check but never read back or surfaced anywhere." This story turns that write-only signal into a first-class, readable column.

### Current state of the code you are changing (READ FIRST)

- `src/database/migrations/20251001000000-create-kg-core-tables.ts` — `entities` table (audit cols `created_at`, `updated_at`, `deleted_at`, temporal `valid_from`/`valid_to`/`is_current`) and `observations` table (base columns `id, entity_id, observed_at, observer_type, observation_type, data JSON, confidence, created_at`). **Note a schema drift:** `ObservationRepository.create()` writes `category`, `content`, `properties`, `source` — columns added by a later migration, not present in the base file. The `linkedin_diff_checked` observation stores its timestamp both as a row column AND inside `content: 'linkedin_diff_checked_at = <ISO>'`. For backfill, prefer the row timestamp column over string-parsing `content`.
- `src/repositories/entity/EntityCRUDRepository.ts` — `update(id, data)` has an **allowlist** `{'name','properties','confidence','source','embedding'}` (L155-161) and unconditionally stamps `updated_at = new Date().toISOString()` (L208-214). This is exactly why a generic update must NOT be the verify vehicle. Add a sibling method; do not widen the allowlist.
- `src/services/kg/crud/EntityUpdateService.ts` — `performUpdate` also stamps `updated_at` unconditionally (L124-164). Same caution.
- `src/electron/services/linkedinTabDiff.ts` — `recordNoChangesObservation()` (L167-183), `OBSERVATION_TYPE_DIFF_CHECKED='linkedin_diff_checked'` (L164). No-change entry: `runApplyDiff` → `isNoChangesRequest` branch. Stamp here.
- `src/electron/services/linkedinTabDiffRelationApply.ts` (L48 `linkedin_diff_applied`) and `src/electron/services/linkedinTabDiffContactScalars.ts` (L61 `linkedin_diff_applied`, `emitContactScalarObservation` L104-120; contact write via `entityService.updateEntity(contactId, { properties })` L185-187) — the two applied paths. Deps wiring: `src/electron/services/linkedinTabDiffDeps.ts`.
- `src/services/kg/EntityProjectionService.ts` → `src/services/transformers/entityToContact.ts` (`interface Contact` L52-79, explicit builder L138-163). Adding a field to `Entity` is invisible to the renderer unless mapped here.
- IPC camelCase transform is generic/whitelist-free (`src/renderer/src/ipc/transforms.ts`), so once the projection maps `lastVerifiedAt` it flows through automatically.

### What must be preserved (regression surface)

- Existing `linkedin_diff_checked` / `linkedin_diff_applied` observation writes stay exactly as-is — you are ADDING a column stamp beside them, not replacing them (Epic 56 / audit trail still reads observations).
- `updated_at` semantics for all existing edit paths are unchanged.
- Cache triggers (`20260401000000-add-entity-update-cache-triggers.ts`, `20260609000000-fix-contact-list-cache-triggers.ts`) key off `updated_at`/property changes — the new column is orthogonal; do not make triggers fire on it.

### There is no existing "mark verified" concept

Grep confirms: no `last_verified` / `markVerified` anywhere. Existing `is_verified`/`isVerified` hits are unrelated per-email verification flags (`src/renderer/src/components/ContactModal/*`, `contactTransformers.ts`). You are introducing the concept — do not overload the email flag.

### Naming conventions

- Backend column + repo method params: `snake_case` (`last_verified_at`). Repo method name: `camelCase` TS (`markVerified`).
- Frontend / Contact value object: `lastVerifiedAt` (camelCase).
- Migration filename: `YYYYMMDDHHMMSS-kebab-slug.ts`.

### Testing standards

- Vitest + real in-memory SQLite (no DB mocks) — project convention (`architecture.md` §Testing). Seed via the existing test seeders.
- The independence test (AC6) is non-negotiable — pin it.

### What this story does NOT do

- ❌ No staleness sort/filter, no dashboard tile, no re-check queue — those are 55.3.
- ❌ No reconnect ranker — that's 55.2 (which will read this column).
- ❌ No Gmail/Calendar interaction timestamps — 55.4.
- ❌ Does NOT change `InsightsService` (55.3 repoints the insight to this column).
- ❌ No new scan pipeline, no LLM.

### Project Structure Notes

Files to CREATE:

- `src/database/migrations/20260706000000-add-entity-last-verified-at.ts`
- Test(s) under `tests/unit/` and/or `tests/integration/` for migration + independence + embedded-tab stamp.

Files to UPDATE:

- `src/types/kg/entity.types.ts` (Entity audit block)
- `src/services/transformers/entityToContact.ts` (Contact interface + builder)
- `src/repositories/entity/EntityCRUDRepository.ts` (dedicated `markVerified`/`stampVerifiedAt`)
- `src/electron/services/linkedinTabDiff.ts`, `linkedinTabDiffRelationApply.ts`, `linkedinTabDiffContactScalars.ts` (stamp in existing tx)
- A handler file for `kg:entity:markVerified` (extend `entityHandlers.ts` under `src/electron/handlers/migrated/`) + its Zod schema
- Renderer contact-detail affordance + `en.json`/`fr.json`

### References

- Epic: `_bmad-output/planning-artifacts/epics/epic-55-freshness-cockpit.md` § "Story 55.1" (L773-786) and FR-AR25 (L74).
- Architecture review (primary motivation): `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` UU-6, O-3, Appendix ("Write-only freshness stamp: `linkedinTabDiff.ts:164-183,241-251`").
- Naming: `docs/04-specification/patterns/naming-conventions.md`; `CLAUDE.md` → Critical Rules.
- MEMORY.md → "mutations must broadcast kg:change"; "kg:entity:update double-observation guard" (avoid creating an edit-observation on mark-verified); "new prefix = three synchronized updates" (avoided by reusing `kg:entity:`).

## Open Questions for Architect (resolve before merging the story PR)

1. **Observations timestamp column for backfill.** Confirm whether `observed_at` is populated by `ObservationRepository.create()` for the LinkedIn-diff observations (the create call in `linkedinTabDiff.ts` does not pass `observed_at` explicitly). If it defaults or is null, backfill from `created_at`, or parse the ISO out of `content`. Pick the column that is reliably populated on existing user DBs.
2. **`down()` column drop.** Does this codebase drop columns in `down()` (SQLite table-rebuild) or leave them as documented no-ops? Match the prevailing sibling-migration convention rather than inventing one.
3. **Index ownership.** Should the `last_verified_at` index live here or in 55.3 (where the staleness filter predicate is known)? Avoid shipping two indexes on the same column — agree the name/owner now.
4. **Mark-verified scope.** Contact-only, or any entity type? The epic is contact-centric; recommend gating the UI affordance to Contacts while leaving the column/method entity-generic.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
