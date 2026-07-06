# Story 53.6: Retire the AppleScript Scan — Cutover and State Migration

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a macOS user on the existing Apple integration,
I want the old scan replaced without losing my sync state,
so that the upgrade is invisible except for the speedup.

**Epic context:** The final story of Epic 53. The engine (53.1), conflicts (53.2), contract proof (53.3), native change-history addon (53.4), and the dark-launched Apple connector (53.5) are all in place. Story 53.6 **flips the switch**: migrate legacy `apple_sync_state` rows into engine `sync_status` rows (hash tokens discarded; first run is a clean resync via 53.3's proven path), remove the AppleScript full-scan and the `MacContactsChangeDetector` hash fallback, route the existing `WriteBackQueue` through the engine's upload path, add a minimal per-connector sync-health readout (last sync, token state, pending conflicts — the seed of UX-DR5), and prove existing users' contacts survive cutover with **zero duplicates** (integration test on a seeded legacy-state fixture). After this story the epic delivers full user value: instant O(changes) Apple sync, non-destructive, conflict-aware.

**Audience:** Backend (migration + wiring + dead-code removal) plus a small renderer sync-health readout. macOS-focused; the migration itself is platform-agnostic SQL.

## Acceptance Criteria

1. **AC1 — `apple_sync_state` rows migrate into `sync_status` rows.** A migration maps each legacy `apple_sync_state` row (`apple_identifier`, `contact_id`, `sync_status`, `metadata.field_snapshot`, hash `change_token`) into an engine `sync_status` row (`source='apple'`, `ident=<per-container identifier>`, `remote_ref`, `local_version`/`content_hash_local` derived from the current KG contact, `content_hash_remote` left null so the first run reconciles). **Hash `change_token` values are discarded** — the first post-cutover run is a **clean resync** via 53.3's path (empty CN history token → DropEverything → full enumeration). Migration is reversible (`migration:down`).

2. **AC2 — AppleScript scan + hash fallback removed.** The AppleScript full-scan path (`MacContactsBridgeAppleScript.ts`) and the `MacContactsChangeDetector` hash-based fallback (SHA-256-masquerading-as-`change_token`, `metadata.field_snapshot` field-diffing) are **removed** — not left as dead code (project-context/MEMORY.md: dead code is an audit smell). All call sites are re-pointed to the engine-based `AppleSyncConnector` (53.5). The `ChangeQueueRepository`/`detected_changes` legacy change-review path is removed or re-pointed to the 53.2 conflict path (decide per Open Questions).

3. **AC3 — `WriteBackQueue` routes through the engine's upload path.** The existing `WriteBackQueueService`/`WriteBackQueueRepository` (field-level write-back to Apple) now feeds the engine's `upload`/`deleteRemote` via `AppleSyncConnector` (53.5) — which sets `transactionAuthor: "PersonalFLOW"` (echo suppression). Queued write-backs no longer bypass the engine. The queue's retry/backoff semantics are preserved.

4. **AC4 — Minimal per-connector sync-health readout (seed of UX-DR5).** A small readout exposes, per connector: **last sync** (display timestamp — display-only, never a decision input), **token state** (present / expired / resync-pending), and **pending conflicts** count (open `sync_conflicts` from 53.2). Surfaced in the existing settings/diagnostics surface (reuse the Apple Contacts settings panel; do NOT build a new diagnostics framework — that's the full UX-DR5 story later). i18n keys, `aria-label`, non-color-only status (UX-DR6).

5. **AC5 — Existing users survive cutover with zero duplicates (integration test).** On a **seeded legacy-state fixture** (populated `apple_sync_state` + KG contacts + write-back queue as an existing user would have), running the migration + first engine sync yields: every existing contact preserved, **zero duplicate entities**, no data loss, local-only KG data intact, and the write-back queue drained through the engine. This is the epic's cutover safety proof — an integration test on the seeded fixture.

6. **AC6 — Cutover is invisible except for the speedup.** No user-facing regression: the Apple Contacts settings/status UI, import flow, and conflict review behave the same or better. The auto-sync scheduler now wakes on the 53.4 `CNContactStoreDidChange` ping and runs O(changes). No re-authorization prompt, no re-import storm.

7. **AC7 — Legacy tables/columns handled honestly.** `apple_sync_state`, `detected_changes`, and the hash-token column are either dropped (if fully superseded) or clearly retained-with-rationale. No orphaned schema, no half-migrated state. The `down()` path restores the pre-cutover state for a clean rollback.

8. **AC8 — Full-suite green + no dead code.** After cutover, `npm run typecheck && npm run lint` (`--max-warnings=0`) pass, the 53.3 contract suite stays green, removed modules have their tests removed/re-pointed (no orphan test files), and `.sentrux` ratchets (cycle cap 21, god-file cap 30) are not regressed.

## Tasks / Subtasks

- [ ] **Task 1 — State migration `apple_sync_state` → `sync_status`** (AC: 1, 7)
  - [ ] 1.1 `npm run migration:create cutover-apple-sync-state-to-sync-status`. In `up()`: read each `apple_sync_state` row, derive `ident` (per-container identifier — see Open Q#2), write a `sync_status` row (`source='apple'`) with `content_hash_local` from the current KG contact and `content_hash_remote=NULL` (forces first-run reconcile). **Discard** hash `change_token`. Idempotent + reversible `down()`.
  - [ ] 1.2 Do NOT edit shipped migrations — this is a new forward migration (MEMORY.md). Use `db.exec()` for DDL, prepared statements for row copies.
  - [ ] 1.3 Drop/retain `apple_sync_state`, `detected_changes`, hash-token column per AC7 decision (Open Q#3).

- [ ] **Task 2 — Flip the connector on; remove the AppleScript scan + hash fallback** (AC: 2, 6, 8)
  - [ ] 2.1 Register/wire `AppleSyncConnector` + engine (53.5) as the live Apple sync path (remove the 53.5 dark-launch guard).
  - [ ] 2.2 Remove `MacContactsBridgeAppleScript.ts` (AppleScript full-scan) and `MacContactsChangeDetector.ts` (hash fallback / field-snapshot diffing). Re-point every caller (`AppleContactsSyncService`, `MacContactsChangeService`, plugin `index.ts`) to the engine path.
  - [ ] 2.3 Remove or re-point `ChangeQueueRepository`/`detected_changes` consumers to the 53.2 conflict path.
  - [ ] 2.4 Delete/re-point orphaned tests for removed modules (no dead test files — AC8).

- [ ] **Task 3 — Route `WriteBackQueue` through the engine** (AC: 3)
  - [ ] 3.1 Change `WriteBackQueueService`/`AppleContactsWriteBack` processing to call the engine `upload`/`deleteRemote` via `AppleSyncConnector` (sets `transactionAuthor`). Preserve queue schema, retry/backoff, and `getQueueStats`.
  - [ ] 3.2 Ensure written-back changes do NOT re-import as remote changes (echo suppression) — reuse the 53.5 round-trip test at the queue level.

- [ ] **Task 4 — Sync-health readout** (AC: 4)
  - [ ] 4.1 Add a `getSyncHealth(source)` service method returning `{ last_sync, token_state, pending_conflicts }`. `pending_conflicts` = open `sync_conflicts` count (53.2). `token_state` from the connector token store (53.5).
  - [ ] 4.2 Surface it in the existing Apple Contacts settings/diagnostics panel. i18n keys; `aria-label`; non-color-only status (UX-DR6). Do NOT build a new diagnostics framework (full UX-DR5 is a later story).
  - [ ] 4.3 Thin IPC to fetch the readout (new `kg:*` channel → fix the contract-integrity snapshot + registration-count tests in the same PR).

- [ ] **Task 5 — Cutover integration test on a seeded legacy fixture** (AC: 5, 6)
  - [ ] 5.1 `tests/integration/apple-sync-cutover.test.ts` — seed a legacy fixture: populated `apple_sync_state` (with hash tokens + field_snapshot metadata), matching KG contacts, and a non-empty `write_back_queue`. Run migration + first engine sync (mock bridge).
  - [ ] 5.2 Assert: zero duplicate entities, every contact preserved, local-only KG data intact, write-back queue drained via engine, conflicts (if any) surfaced not silently merged, `down()` restores pre-cutover state.
  - [ ] 5.3 Scale check: seed ~5k contacts; assert cutover completes without data loss (mirrors 52.7's 5k-corpus discipline).

- [ ] **Task 6 — Verify green + ratchets** (AC: 8)
  - [ ] 6.1 `npm run typecheck && npm run lint`; affected unit + the 53.3 contract suite + the cutover integration test all green.
  - [ ] 6.2 Confirm `.sentrux` cycle cap (21) and god-file cap (30) not regressed by the rewiring; removing modules should reduce, not add, coupling.

## Dev Notes

### Cutover philosophy: clean resync beats token translation

AC1 deliberately **discards** the legacy hash `change_token` and starts from an empty CN history token → the first run is a full resync via 53.3's proven path (DropEverything → full enumeration → upsert-by-per-container-id + guarded mark-and-sweep → zero dup / zero loss). This is safer than trying to translate a SHA-256 hash into a valid CN history token (impossible — they're unrelated). The resync is O(store) exactly once, at cutover; every run after is O(changes). The seeded-fixture integration test (AC5) is the proof this is safe.

### What gets removed (dead-code hygiene)

- `src/plugins/apple-contacts/native/MacContactsBridgeAppleScript.ts` — the AppleScript full-scan (its `TODO: Implement delta sync` at line 489 is now fulfilled by 53.4/53.5).
- `src/plugins/apple-contacts/services/MacContactsChangeDetector.ts` — hash-based field-diff fallback over `apple_sync_state.metadata.field_snapshot`.
- Likely `ChangeQueueRepository` + `detected_changes` table (legacy change-review), superseded by 53.2 conflicts. Confirm no other consumer before removal.

Removing these should reduce coupling (helps `.sentrux` ratchets). Delete their tests too — orphan test files are an AC8 failure. project-context/MEMORY.md: dead code + orphaned artifacts are audit triggers; remove, don't stub.

### WriteBackQueue re-routing (AC3)

The existing `WriteBackQueueService.enqueue` looks up `apple_identifier` from `apple_sync_state` — after cutover that lookup must resolve from the new source records / `sync_status`. Processing must call the engine's `upload`/`deleteRemote` (which set `transactionAuthor`) instead of directly hitting `MacContactsBridge.update`. Preserve the queue table + retry semantics; only the drain target changes. The echo-suppression round-trip (53.5 AC3) must hold at the queue level too, or user edits ping-pong.

### Sync-health readout is a SEED, not the full UX-DR5

AC4 is explicitly "minimal ... the seed of UX-DR5". Do not build the full diagnostics panel (extraction-source share, selector-failure rate, offline-queue overflow) — that's the dedicated Freshness/Diagnostics epic. Here: last sync (display-only), token state, pending-conflict count, in the existing settings panel. Timestamps are display-only — never feed `last_sync` back into a sync decision (project-context no-wall-clock rule).

### Reuse, don't rebuild

- Conflict count comes from 53.2's `SyncConflictRepository.listOpen` — don't re-implement.
- Token state comes from 53.5's token store.
- The settings surface is the existing Apple Contacts panel (`AppleContactsSyncPanel` and friends) — extend it.
- The auto-sync scheduler already exists (`AppleContactsAutoSyncScheduler`) — 53.5 wired the `CNContactStoreDidChange` ping into it; 53.6 just ensures it drives the engine path.

### Naming / conventions

- Migration: EUPL-1.2 (schema), forward-only, reversible. snake_case columns.
- New `kg:*` channel for the health readout → three synchronized mirrors (preload/handler/renderer client) + two red contract tests fixed in the same PR (project-context).
- Renderer: i18n keys, `DialogDescription`/`aria-label`, non-color-only status (UX-DR6). Don't run `--coverage` on the blocking renderer suite.

### Testing strategy

- The cutover integration test is the centerpiece (AC5) — seed a realistic legacy fixture (populated `apple_sync_state` + field_snapshot metadata + write-back queue + matching KG contacts). Use the mock bridge (native-module-free). Assert zero-dup/zero-loss + reversible `down()`.
- Keep the 53.3 contract suite green — it must not need edits (ADR-E2). If it does, something in the cutover leaked provider specifics into the engine — stop and fix at the connector.
- Removed-module tests: delete or re-point; no orphans (AC8). Verify with `npm run lint` (unused imports) + a grep for references to deleted files.

### What this story does NOT do

- ❌ No full UX-DR5 diagnostics panel — only the minimal seed readout.
- ❌ No Outlook connector — Epic 54.
- ❌ No engine changes (ADR-E2) — if cutover needs one, escalate.
- ❌ No new survivorship logic — 52.5 owns the read-time golden view.

### Project Structure Notes

Files to CREATE:

- `src/database/migrations/<timestamp>-cutover-apple-sync-state-to-sync-status.ts` (EUPL-1.2, reversible)
- `tests/integration/apple-sync-cutover.test.ts`
- Sync-health readout: service method + thin IPC handler + preload + typed client + settings-panel section
- Health-readout tests (service + renderer)

Files to UPDATE:

- `src/plugins/apple-contacts/index.ts` — flip connector/engine live; drop 53.5 dark-launch guard; unregister removed services.
- `src/plugins/apple-contacts/services/AppleContactsSyncService.ts` + `MacContactsChangeService.ts` — re-point to the engine path.
- `src/plugins/apple-contacts/services/WriteBackQueueService.ts` / `AppleContactsWriteBack.ts` — drain through the engine `upload`/`deleteRemote`.
- Apple Contacts settings panel (`AppleContactsSyncPanel*`) — add the sync-health readout.

Files to REMOVE (with their tests):

- `src/plugins/apple-contacts/native/MacContactsBridgeAppleScript.ts`
- `src/plugins/apple-contacts/services/MacContactsChangeDetector.ts`
- Likely `src/plugins/apple-contacts/repositories/ChangeQueueRepository.ts` + `detected_changes` migration/table (confirm no other consumer).

### References

- Epic source: `_bmad-output/planning-artifacts/epics.md` § "Story 53.6" (lines 689–702), FR-AR21/23/24, NFR-AR4/AR5, UX-DR5 (163), UX-DR6 (164).
- Cutover safety pattern (5k corpus, reversible, zero loss): `_bmad-output/planning-artifacts/epics.md` § "Story 52.7" (594–607).
- Legacy tables to migrate/remove: `src/database/migrations/20251004120000-create-apple-sync-state-table.ts`, `20260308000000-create-detected-changes-table.ts`, `20260309000000-create-write-back-queue-table.ts`.
- Legacy code to remove: `src/plugins/apple-contacts/native/MacContactsBridgeAppleScript.ts` (line 489 TODO), `src/plugins/apple-contacts/services/MacContactsChangeDetector.ts`, `src/plugins/apple-contacts/repositories/ChangeQueueRepository.ts`.
- Write-back to re-route: `src/plugins/apple-contacts/services/WriteBackQueueService.ts`, `AppleContactsWriteBack.ts`, `repositories/WriteBackQueueRepository.ts`.
- Connector/engine to go live: `_bmad-output/implementation-artifacts/53-5-apple-connector-on-the-engine-o-changes-sync.md`; conflicts count source: `53-2-...md`.
- Project rules: `_bmad-output/project-context.md` (dead code is an audit smell; `.sentrux` ratchets cycle 21 / god-file 30; new `kg:*` = two red tests; no wall-clock; timestamps display-only; typecheck+lint before done).
- Readiness note (do not ship Epic 53 partially; user value lands 53.5→53.6): `_bmad-output/planning-artifacts/implementation-readiness-report-2026-07-03.md` (line 180).

## Previous Story Intelligence (from 53.1 → 53.5)

- **53.5 built everything dark; 53.6 flips it.** 53.5 AC8 explicitly kept the old AppleScript path live behind a guard so nothing broke pre-migration. 53.6's Task 2.1 removes that guard and Task 2.2 deletes the old path. Order matters: migrate state (Task 1) before flipping the connector (Task 2).
- **Clean resync at cutover is the sanctioned strategy.** 53.3 proved DropEverything/empty-token resync produces zero dup / zero loss; 53.6 relies on it (discard hash tokens, start fresh). The seeded-fixture test (AC5) re-proves it on realistic legacy data.
- **Echo suppression already round-trips (53.5 AC3).** Re-routing the write-back queue (AC3) must preserve it — reuse the 53.5 round-trip assertion at the queue level.
- **Per-container identity is the new `ident` (53.4/53.5).** The migration (AC1) must derive `sync_status.ident` from the per-container identifier, not the legacy unified `apple_identifier`. Verify the mapping exists (Open Q#2).
- **Conflicts + inbox already exist (53.2).** The health readout's `pending_conflicts` reads 53.2's `SyncConflictRepository`; no new conflict plumbing.
- **Engine stays frozen (ADR-E2).** 53.3 contract suite must remain green through cutover. If cutover tempts an engine edit, the leak is in the connector/migration — fix there.
- **`AppleSyncStateRepository` conventions + migration discipline** (Zod-validated, forward-only, reversible, `db.exec` for DDL, no test-setup CREATE TABLE shortcut) carry from 53.1's repo work and MEMORY.md.

## Open Questions for Architect (resolve before merging the story PR)

1. **`detected_changes` / `ChangeQueueRepository` fate.** Fully remove (superseded by 53.2 conflicts) or retain for historical review? Confirm no non-Apple consumer. (Recommended: remove — it's the hash-fallback's review queue, now dead.)
2. **Deriving `sync_status.ident` for legacy rows.** Legacy `apple_sync_state.apple_identifier` is the **unified** card id (from `shouldUnifyResults=true`); the new ident is the **per-container** identifier. Can the migration map old→new deterministically, or does the first resync simply re-key everything by per-container id (making the legacy ident advisory only)? (Recommended: don't try to translate — let the first resync establish per-container idents; migrate only enough state to avoid re-import duplicates via stable KG contact matching.)
3. **Drop vs. retain `apple_sync_state` after migration.** Dropping is cleanest (AC7) but irreversible-feeling; retaining risks orphaned schema. (Recommended: drop in `up()`, recreate in `down()` from the migrated `sync_status` rows for a clean rollback.)
4. **Health-readout channel placement.** New `kg:*` channel vs. extending an existing Apple status channel (`kg:*` apple status). (Recommended: extend the existing Apple status/health channel to avoid a new contract-snapshot entry if a suitable one exists; otherwise a new channel with both red tests fixed in-PR.)

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
