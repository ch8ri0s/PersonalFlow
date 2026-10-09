---
status: done
baseline_revision: 000a9379bc3a1e541d807c2b7993456809ee33ad
final_revision: 58661bfde7643ca7a17368e74b3cbaf0d744516b
followup_review_recommended: false
review_loop_iteration: 0
---

# Story 53.1: Two-Way Sync Engine with Base-Snapshot Status DB

Status: Done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user syncing contacts with external sources,
I want changes on either side detected and propagated correctly,
so that my local graph and my address books converge without surprises.

**Epic context:** Epic 53 ("Shared Sync Core + Apple Contacts Delta Rework") builds ONE vdirsyncer-style two-way sync engine that both the Apple connector (this epic, Stories 53.4/53.5) and the Outlook connector (Epic 54) run on. Story 53.1 is the **foundation**: the `sync_status` base-snapshot table, the complete vdirsyncer decision table, content-hash change detection, the StorageEmpty rail, and per-item commit/retry. It is provider-agnostic — driven entirely by an in-memory fake connector pair in unit tests. No Apple code, no Outlook code, no native modules in this story. Stories 53.2 (conflicts as data), 53.3 (contract fixtures), 53.4/53.5 (Apple), and Epic 54 (Outlook) all consume this engine without reopening it (ADR-E2).

**Audience:** Backend only (main process). No renderer, no IPC, no native modules. Pure TypeScript + SQLite over `IDatabaseAccess`.

**The single most important property:** the engine decides everything from **opaque version stamps + normalized-content hashes + a base snapshot** — NEVER wall-clock timestamps (NFR-AR3; project-context "No wall-clock comparisons in sync decisions"). If a future change tries to compare `updated_at` to pick a winner, it violates the contract. Timestamps are display-only.

## Acceptance Criteria

1. **AC1 — `sync_status` base-snapshot table (migration).** A new migration (`npm run migration:create sync-status`) creates `sync_status` with exactly these columns per FR-AR19: `source TEXT NOT NULL`, `ident TEXT NOT NULL`, `remote_ref TEXT`, `remote_version TEXT`, `local_version TEXT`, `content_hash_remote TEXT`, `content_hash_local TEXT`, `tombstoned_at DATETIME` plus `created_at`/`updated_at` (`DEFAULT CURRENT_TIMESTAMP`). PRIMARY KEY is `(source, ident)`. Index on `(source, tombstoned_at)` for GC scans. Migration ships forward-only (never edit shipped migrations — MEMORY.md); `down()` drops the table. License header `SPDX-License-Identifier: EUPL-1.2` (shared, not commercial — the engine is provider-agnostic).

2. **AC2 — Engine lives in shared EUPL space, not in a plugin.** The engine module tree is created under `src/services/kg/sync/` (EUPL-1.2). It MUST NOT live under `src/plugins/apple-contacts/` — the same engine is consumed by the Outlook plugin in Epic 54, so it cannot sit behind a commercial-license or Apple-specific boundary. The engine depends only on `IDatabaseAccess`, a `SyncStatusRepository`, and a provider-agnostic `SyncConnector` interface — never on Apple/Outlook internals.

3. **AC3 — `SyncConnector` interface (the only thing connectors implement).** Define `SyncConnector` in `src/services/kg/sync/SyncConnector.types.ts` (EUPL-1.2, zero implementation imports) exposing the minimum a connector must provide: (a) a `source` id string; (b) `listChanges(sinceToken?: string): AsyncIterable<ConnectorEvent>` yielding `{ kind: 'created' | 'updated' | 'deleted', ident: string, remoteRef?: string, remoteVersion?: string, payload?: RawRecord }` (deletes carry only `ident`); (c) `upload(ident, payload): Promise<{ remoteRef: string; remoteVersion: string }>`; (d) `deleteRemote(ident): Promise<void>`; (e) `getNewToken(): string | undefined`; (f) an optional `capabilities` object (e.g. `{ resyncFromEmptyToken: boolean }`). The local side is represented symmetrically by a `LocalStore` interface (read/write/tombstone by `ident`). Both are pure interfaces — the engine never imports a concrete connector.

4. **AC4 — Complete vdirsyncer decision table.** For every `ident` classified against the base snapshot, the engine implements ALL branches (FR-AR19; reference: `docs/05-implementation/2026-07-02-reference-implementations-contact-sync.md` §2):
   - one side changed, other unchanged → **copy** the change to the other side;
   - both changed, **equal** normalized-content hashes → **no-op** (converged; refresh version stamps only);
   - both changed, **different** content → emit a **conflict record** (handled by Story 53.2; in 53.1 the engine surfaces a `ConflictOutcome` — it never silently content-merges);
   - present-A / missing-B + A changed → **upload** (modified beats stale delete = **resurrection**);
   - present-A / missing-B + A unchanged → **propagate deletion** (tombstone);
   - both missing → GC the status row.
5. **AC5 — "Changed" = version AND content both differ.** An item counts as changed for a side ONLY when its version stamp differs from the base AND its normalized-content hash differs from the base. A version bump with an identical content hash (cosmetic provider rewrite, e.g. Apple re-serializing a phone number) causes NO write and NO conflict — it just refreshes the stored version stamp. This is the ping-pong killer; pin it with a test.

6. **AC6 — Normalized content hash is deterministic and stable.** A `contentHash(record: RawRecord): string` helper produces a SHA-256 over normalized, key-sorted fields (lowercased/trimmed emails, digit-only phones, sorted arrays — mirror the normalization already in `MacContactsChangeDetector.computeContactHash`, but as a provider-agnostic function over `RawRecord`). Same logical content → same hash regardless of field order or cosmetic whitespace. NO timestamps, NO provider version strings enter the hash.

7. **AC7 — StorageEmpty rail (NFR-AR4).** Before applying the decision table, if the prior `sync_status` for this `source` is **non-empty** (rows exist) and one side's current listing is **suddenly empty** (zero items), the run **aborts** with a typed `StorageEmptyAbort` result and writes nothing. This prevents an account glitch / de-auth from mass-deleting the other side. An empty-to-empty or first-ever run (no prior status) is NOT an abort.

8. **AC8 — Per-item commit with rollback; failures isolate.** Each `ident`'s status mutation commits **independently** (its own transaction via the existing `withTransaction`/`TransactionManager` pattern). A failure on one item rolls back only that item's status change, is logged, and the run continues; the failed item retries on the next run without blocking or corrupting others. The run returns a summary `{ applied, conflicts, skipped, failed, aborted }`.

9. **AC9 — No wall clocks in any decision (NFR-AR3).** No branch of the decision table, hashing, or change-detection reads `Date.now()`, `new Date()`, `updated_at`, or any wall-clock value to decide an outcome. Decisions use version stamps, content hashes, and presence/absence only. Add a test that runs the full engine with a frozen/forbidden clock (e.g. a `Date.now` spy that throws) and still converges.

10. **AC10 — Idempotent under replay and duplicate delivery (NFR-AR3).** Running the same change stream twice — or a stream containing duplicate/replayed events for the same `ident` — converges to the identical final state with zero extra writes on the second pass. Upserts key on `(source, ident)`; deletes are tombstone-idempotent.

11. **AC11 — Driven entirely by an in-memory fake connector pair in unit tests.** The engine is exercised end-to-end through an in-memory `FakeConnector` + `FakeLocalStore` (created in this story under `tests/unit/services/kg/sync/fakes/`). No native modules, no real Apple/Outlook, no wall-clock, no real DB required beyond the mockable `IDatabaseAccess` handle (project-context: unit tests are native-module-free; import `better-sqlite3` as type only, mock `{ pragma, prepare }`). These fakes are the seed that Story 53.3 grows into full provider-contract fixtures.

12. **AC12 — No renderer, no IPC, no conflict-UI in this story.** Story 53.1 stops at surfacing a `ConflictOutcome` object; storing conflicts as first-class data and the Review Inbox live in Story 53.2. No `kg:*` channel, no preload, no React. No Apple/Outlook wiring.

## Tasks / Subtasks

- [x] **Task 1 — `sync_status` migration** (AC: 1)
  - [x] 1.1 `npm run migration:create sync-status`; author `up()` with the exact FR-AR19 columns, PK `(source, ident)`, index `(source, tombstoned_at)`. License `EUPL-1.2`. Use `db.exec()` for the multi-statement DDL (MEMORY.md: exec for DDL, not prepare/run).
  - [x] 1.2 `down()` drops the table. Do NOT retro-fit onto `apple_sync_state` — that table is migrated into `sync_status` later, in Story 53.6.
  - [x] 1.3 Verify with `npm run migration:up` then `migration:down` round-trip; no test-setup `CREATE TABLE` shortcut (MEMORY.md: test-setup CREATE TABLE masks missing prod migrations).

- [x] **Task 2 — Provider-agnostic interfaces** (AC: 2, 3)
  - [x] 2.1 Create `src/services/kg/sync/SyncConnector.types.ts` (EUPL-1.2, ZERO implementation imports) with `SyncConnector`, `LocalStore`, `ConnectorEvent`, `RawRecord`, `SyncRunSummary`, `ConflictOutcome`, `StorageEmptyAbort`.
  - [x] 2.2 `RawRecord` is an opaque provider payload shape the engine only hashes and passes through — the engine never interprets fields. Keep it a `Record<string, unknown>`-style bag plus a required `ident`.
  - [x] 2.3 Re-export the public engine types from a leaf module (NOT a barrel — project-context: import leaf modules, not barrels).

- [x] **Task 3 — `SyncStatusRepository`** (AC: 1, 8, 10)
  - [x] 3.1 Create `src/services/kg/sync/SyncStatusRepository.ts` (EUPL-1.2) over `IDatabaseAccess`. Methods: `getBySource(source)`, `getOne(source, ident)`, `upsert(row)`, `tombstone(source, ident)`, `deleteRow(source, ident)`, `countBySource(source)`.
  - [x] 3.2 Single-row reads use `all(...)[0]` (MEMORY.md: IDatabaseAccess has no `get()` in some paths — but this codebase's `db.prepare(...).get()` IS available per `AppleSyncStateRepository`; match the existing repo's `this.db.prepare(sql).get(...)` style for consistency). Follow `AppleSyncStateRepository` conventions exactly (Zod-validate inputs, `logger` on error, snake_case columns).
  - [x] 3.3 Upsert is `INSERT ... ON CONFLICT(source, ident) DO UPDATE` — the `(source, ident)` PK provides the required UNIQUE constraint (MEMORY.md: ON CONFLICT needs a UNIQUE/PK).

- [x] **Task 4 — Content-hash + change-detection helpers** (AC: 5, 6, 9)
  - [x] 4.1 `src/services/kg/sync/contentHash.ts` — pure `contentHash(record): string` (SHA-256 over normalized, key-sorted content). Mirror normalization from `MacContactsChangeDetector.computeContactHash` (emails lowercased/trimmed, phones digit-only, arrays sorted) but generalized over `RawRecord`. NO timestamps in the hash.
  - [x] 4.2 `isChanged(base, current): boolean` — true only when version differs AND content hash differs (AC5). Pure function, unit-tested at the boundary values.

- [x] **Task 5 — The engine + decision table** (AC: 4, 5, 7, 8, 9, 10, 12)
  - [x] 5.1 `src/services/kg/sync/SyncEngine.ts` (EUPL-1.2). Constructor takes `{ statusRepo, localStore }`; `run(connector: SyncConnector): Promise<SyncRunSummary>`.
  - [x] 5.2 Phase 1 — build the current remote view by draining `connector.listChanges(token)` and the current local view from `localStore`; compute content hashes for changed items only.
  - [x] 5.3 Phase 2 — **StorageEmpty rail** (AC7): if `statusRepo.countBySource(source) > 0` and one side listed zero items, return `{ aborted: 'storage-empty' }` writing nothing.
  - [x] 5.4 Phase 3 — iterate the union of idents; apply the full decision table (AC4/AC5). Both-changed-different yields a `ConflictOutcome` into the summary (no store yet — 53.2). Modified-beats-stale-delete resurrection is explicit.
  - [x] 5.5 Phase 4 — per-item commit with rollback (AC8): wrap each item's status mutation in its own transaction; catch, log, count `failed`, continue.
  - [x] 5.6 Persist the connector's `getNewToken()` into the status layer for the source ONLY after a non-aborted run (token advances with the snapshot). Store the source-level token in `sync_status`? No — the per-source token is connector state; expose it back to the caller in the summary and let the connector story (53.5) persist it in its own state. In 53.1, keep the token in the summary; do not invent a new column beyond FR-AR19.

- [x] **Task 6 — In-memory fakes + tests** (AC: 4–11)
  - [x] 6.1 `tests/unit/services/kg/sync/fakes/FakeConnector.ts` + `FakeLocalStore.ts` — scriptable event streams, upload/delete capture, token control. Design them so Story 53.3 can extend to Graph-delta / Apple-change-history shapes.
  - [x] 6.2 `tests/unit/services/kg/sync/SyncEngine.decision-table.test.ts` — one test per decision-table branch (AC4), plus AC5 cosmetic-rewrite no-op, AC10 replay idempotency, AC10 duplicate-event idempotency.
  - [x] 6.3 `tests/unit/services/kg/sync/SyncEngine.storage-empty.test.ts` — prior-non-empty + side-empty aborts; empty-to-empty and first-run do NOT abort.
  - [x] 6.4 `tests/unit/services/kg/sync/SyncEngine.no-wall-clock.test.ts` — spy `Date.now`/`Date` to throw; engine still converges (AC9).
  - [x] 6.5 `tests/unit/services/kg/sync/SyncEngine.per-item-commit.test.ts` — inject a store that throws on one ident; assert that item is counted `failed`, others still applied, and a rerun retries the failed item (AC8).
  - [x] 6.6 `tests/unit/services/kg/sync/contentHash.test.ts` — order-independence, cosmetic-whitespace equality, no-timestamp-influence.

## Dev Notes

### Why this story is the foundation (and shaped like 46.1)

Like Story 46.1 introduced the `EmailHeaderEnvelope` contract that a whole epic depends on, 53.1 introduces the `SyncEngine` + `SyncConnector` contract that Stories 53.2–53.6 and all of Epic 54 depend on. Get the interfaces and the decision table right here, and everything downstream is connector translation + wiring. The engine must be **provably provider-agnostic** — the Story 53.3 contract fixtures exist precisely to prevent Epic 54 from having to reopen `SyncEngine.ts`.

### Where this lives and why (license boundary)

- **Engine + `sync_status` migration + interfaces + repo: `src/services/kg/sync/` and `src/database/migrations/`, `EUPL-1.2`.** This is the shared core; both the Apple plugin (commercial) and the Outlook plugin translate events into it. This mirrors the 46.1/46.3 rule: shared workflow lives in EUPL space because it depends only on a plugin-agnostic contract, never on plugin internals.
- **Do NOT** put any engine file under `src/plugins/apple-contacts/` (commercial license) — that would make it un-consumable by the Outlook plugin and violate the shared-core intent (ADR-E2).

### The vdirsyncer algorithm — authoritative source

`docs/05-implementation/2026-07-02-reference-implementations-contact-sync.md` §2 ("The shared core: vdirsyncer's algorithm") is the spec. The four cross-cutting invariants there are non-negotiable: tombstones everywhere; no wall clocks; idempotent full-resync as a first-class path (built out in 53.3); echo suppression in both directions (Apple side, 53.5). The `status` table in that doc uses per-side `href/hash/etag`; FR-AR19 renames these to `remote_ref / content_hash_* / remote_version|local_version` — use the **FR-AR19 column names exactly** (they are the checkpoint's contract).

### Reuse vs. reinvent — what already exists

- **Reuse the normalization logic** in `src/plugins/apple-contacts/services/MacContactsChangeDetector.ts` (`computeContactHash`: emails lowercased/trimmed, phones `\D` stripped, arrays sorted, SHA-256 over a key-sorted JSON). Lift that pattern into the provider-agnostic `contentHash()` — do NOT import the Apple class into the engine (license + coupling). Copy the algorithm, generalize the shape.
- **Follow `AppleSyncStateRepository.ts` conventions** for the new `SyncStatusRepository`: Zod-validated inputs, `this.db.prepare(sql).get/all/run`, `logger.error` on catch, snake_case columns, camelCase methods. It is the closest existing repo and the reviewer's mental template.
- **Do NOT reuse** `MacContactsChangeDetector`'s _decision logic_ — it is a hash-fallback field-diff detector tied to `apple_sync_state.metadata.field_snapshot`, not the vdirsyncer table. It is slated for removal in Story 53.6. The engine is a clean-room implementation of the decision table.

### Naming conventions (project-context)

- SQL columns / `sync_status` fields: **snake_case** (`content_hash_remote`, `tombstoned_at`).
- TS interfaces / method names / value-object fields: **camelCase** (`contentHashRemote` when surfaced as a TS object; `remoteRef`).
- Zod schemas validate DB/IPC-bound structures → **snake_case field names** (project-context).
- Files: PascalCase for classes (`SyncEngine.ts`, `SyncStatusRepository.ts`), camelCase for pure-function modules (`contentHash.ts`).

### Testing strategy

- Pure unit tests only; native-module-free (project-context). Import `better-sqlite3` as **type only**; mock the db handle. Split pure compute (`contentHash`, `isChanged`, decision function) from DB reads so red→green never needs `npm run rebuild:node`.
- `.sort()` on the normalized arrays inside `contentHash` needs an **explicit comparator** or SonarCloud S2871 fails the gate (project-context / MEMORY.md).
- The fakes are load-bearing for 53.3 — design their event-scripting API to accept the Graph-delta and Apple-change-history event vocabularies later (per-folder deltas, `@removed`, `410 Gone`, coalesced add/update/delete, `DropEverythingEvent`, expired-token). Leave TODO hooks, don't build those scenarios yet.

### What this story does NOT do (PR-review clarity)

- ❌ No conflict persistence / conflict table / Review Inbox — Story 53.2.
- ❌ No Graph-delta or Apple-change-history fixtures — Story 53.3 (only the generic in-memory fakes here).
- ❌ No native addon, no CNChangeHistory — Story 53.4.
- ❌ No Apple connector, no `transactionAuthor`, no per-container source records — Story 53.5.
- ❌ No cutover, no `apple_sync_state` migration, no removal of `MacContactsChangeDetector`/AppleScript — Story 53.6.
- ❌ No `kg:*` IPC channel, no preload, no renderer.

### Project Structure Notes

Files to CREATE:

- `src/database/migrations/<timestamp>-sync-status.ts` (EUPL-1.2)
- `src/services/kg/sync/SyncConnector.types.ts` (EUPL-1.2, zero impl imports)
- `src/services/kg/sync/SyncStatusRepository.ts` (EUPL-1.2)
- `src/services/kg/sync/contentHash.ts` (EUPL-1.2)
- `src/services/kg/sync/SyncEngine.ts` (EUPL-1.2)
- `tests/unit/services/kg/sync/fakes/FakeConnector.ts`, `FakeLocalStore.ts`
- `tests/unit/services/kg/sync/SyncEngine.decision-table.test.ts`
- `tests/unit/services/kg/sync/SyncEngine.storage-empty.test.ts`
- `tests/unit/services/kg/sync/SyncEngine.no-wall-clock.test.ts`
- `tests/unit/services/kg/sync/SyncEngine.per-item-commit.test.ts`
- `tests/unit/services/kg/sync/contentHash.test.ts`

Files to UPDATE: none in production (`apple_sync_state`, `MacContactsChangeDetector`, `WriteBackQueue` are all touched in later stories). Do NOT modify existing Apple files in this story.

NO file should be moved, renamed, or split as part of this story.

### References

- Epic source: `_bmad-output/planning-artifacts/epics/epic-53-shared-sync-core-apple-delta.md` § "Story 53.1" (lines 613–627) and FR-AR19 (line 64), NFR-AR3/AR4 (lines 125–126).
- Authoritative algorithm: `docs/05-implementation/2026-07-02-reference-implementations-contact-sync.md` §2 (vdirsyncer core + cross-cutting invariants) and §5.5 (sync core in the target architecture).
- Unknown-unknowns companion: `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md`.
- Repository pattern template: `src/plugins/apple-contacts/repositories/AppleSyncStateRepository.ts`.
- Normalization to generalize: `src/plugins/apple-contacts/services/MacContactsChangeDetector.ts` (`computeContactHash`).
- Existing sync-state table (migrated in 53.6, do NOT touch here): `src/database/migrations/20251004120000-create-apple-sync-state-table.ts`.
- Project rules: `_bmad-output/project-context.md` ("No wall-clock comparisons in sync decisions", "Deletion is an event", native-module-free tests, snake_case Zod, leaf imports, S2871 comparator).
- MEMORY.md: "IDatabaseAccess exec() for DDL", "ON CONFLICT needs UNIQUE", "Fix shipped migrations forward", "Test-setup CREATE TABLE masks migration gap".

## Open Questions for Architect (resolve before merging the story PR)

1. **Per-source token storage.** FR-AR19 fixes the `sync_status` columns and none is a per-source cursor/token. Confirm the connector persists its own history token in connector-owned state (Apple: 53.5 via `apple_sync_state`/successor; Outlook: `deltaLink` per folder), and 53.1 only returns `newToken` in the run summary — i.e. we do NOT add a token column to `sync_status`. (Recommended: yes.)
2. **`ConflictOutcome` shape handoff to 53.2.** 53.1 surfaces conflicts without persisting them. Confirm the outcome object should carry `{ source, ident, base, local, remote, localVersion, remoteVersion }` so 53.2 can write the conflict row + both versions + base with no engine change. (Recommended: yes — freeze this shape now.)
3. **`LocalStore` boundary vs. the KG.** The "local side" is ultimately the raw source-record layer (Story 52.1, FR-AR24) via KG entities. In 53.1 `LocalStore` is an interface with an in-memory fake; the real KG-backed implementation lands with the Apple connector (53.5). Confirm 53.1 should NOT wire a real KG `LocalStore` (keeps this story pure). (Recommended: yes.)

## Dev Agent Record

### Agent Model Used

Opus 4.8 (claude-opus-4-8[1m]) via bmad-dev-auto (unattended).

### Debug Log References

- `npm run typecheck` — clean (main + renderer).
- `npm run lint` — the sync files add zero findings; the one remaining repo error (`src/services/kg/workflows/merge/mergeAggregationRuleTap.ts:58`, `no-redundant-type-constituents`) is pre-existing on `origin/dev` and untouched by this story (out of scope; likely local-ESLint-version drift).
- `vitest run tests/unit/services/kg/sync` — 29/29 passing.
- Migration `up`/`down` round-trip verified against a real in-memory better-sqlite3 (exact FR-AR19 columns, GC index, `ON CONFLICT(source, ident)` upsert, clean drop). The `npm run migration:up` CLI itself cannot run in this worktree (pre-existing electron+ts-node ESM resolution error on the runner's own `migrationConfig` import — environment quirk, not migration-specific), so the round-trip was verified by importing the migration's `up`/`down` directly. The throwaway verification test was removed to keep the story to its native-module-free test surface.

### Completion Notes List

- Engine lives in shared EUPL-1.2 space (`src/services/kg/sync/`), depends only on `IDatabaseAccess`, `SyncStatusStore`, `SyncConnector`, `LocalStore` — never on Apple/Outlook internals (AC2).
- Engine depends on a minimal `SyncStatusStore` interface (implemented by `SyncStatusRepository`) rather than the concrete repo, so the decision-table/rail/commit tests run entirely on in-memory fakes with no native SQLite (AC11).
- Per-item commit boundary is injected as an optional `withTransaction` runner (default pass-through); production wires `db.withTransaction`. This keeps AC8 real without dragging a DB into unit tests.
- Content hash excludes identity + timestamp + version/etag/token keys via a volatile-key denylist and normalizes phones to digits / strings to trimmed-lowercase; this is what makes a cosmetic provider rewrite hash identically (the AC5 ping-pong killer).
- Added `tests/unit/services/kg/sync/fakes/FakeStatusStore.ts` in addition to the spec's `FakeConnector`/`FakeLocalStore`: the engine's status dependency needs an in-memory implementation for the fakes-only test surface. `FakeConnector` carries TODO hooks for the Story 53.3 Graph-delta / Apple-change-history vocabularies.
- StorageEmpty rail fires only when a side that was non-empty in the base snapshot goes to zero present items; single-item deletions propagate normally (the branch tests seed a surviving anchor item so they exercise the decision table, not the global rail — the rail itself is covered separately).
- Open Questions 1-3 followed the recommended answers: no token column added to `sync_status` (token returned in the run summary only); `ConflictOutcome` shape frozen for Story 53.2; `LocalStore` is an in-memory fake here (real KG-backed impl lands in 53.5).

### File List

Created (production):

- src/database/migrations/20260712000000-sync-status.ts
- src/services/kg/sync/SyncConnector.types.ts
- src/services/kg/sync/contentHash.ts
- src/services/kg/sync/SyncStatusRepository.ts
- src/services/kg/sync/SyncEngine.ts

Created (tests):

- tests/unit/services/kg/sync/fakes/FakeConnector.ts
- tests/unit/services/kg/sync/fakes/FakeLocalStore.ts
- tests/unit/services/kg/sync/fakes/FakeStatusStore.ts
- tests/unit/services/kg/sync/SyncEngine.decision-table.test.ts
- tests/unit/services/kg/sync/SyncEngine.storage-empty.test.ts
- tests/unit/services/kg/sync/SyncEngine.no-wall-clock.test.ts
- tests/unit/services/kg/sync/SyncEngine.per-item-commit.test.ts
- tests/unit/services/kg/sync/contentHash.test.ts

Modified: none (no existing production or Apple files touched, per the story's scope).

## Review Triage Log

### 2026-07-12 — Review pass

- intent_gap: 0
- bad_spec: 0
- patch: 2: (high 0, medium 1, low 1)
- defer: 0
- reject: 0
- addressed_findings:
  - `[medium]` `[patch]` `run()` advanced the connector cursor (`getNewToken()`) unconditionally, so a per-item failure would drop the failed item's delta change permanently and it could never retry — violating AC8's "retries on the next run" for real delta connectors (the in-memory fake re-emits regardless of token, hiding it). Fixed: the cursor now advances only when `summary.failed === 0`; any failure returns `newToken: undefined` (hold the cursor). Strengthened `SyncEngine.per-item-commit.test.ts` to assert the cursor is held on the failed run and advances on the clean rerun.
  - `[low]` `[patch]` `decideRemoteOnly` returned `COPY_REMOTE_TO_LOCAL` for a present-but-unchanged remote with no local base — but an unchanged remote carries no payload, so `remote.payload!` / `contentHash` would break. Unreachable through the engine's own writes (they always set both version stamps), but a latent defensive gap. Fixed: that branch now returns `NONE`.

## Auto Run Result

**Status:** done · **Follow-up review recommended:** false

### Summary

Implemented Story 53.1 — the shared, provider-agnostic two-way sync core under `src/services/kg/sync/` (EUPL-1.2): the `sync_status` base-snapshot table + migration (FR-AR19 columns exactly), a deterministic normalized-content hash, the version-AND-content change gate (AC5), the complete vdirsyncer decision table (AC4), the StorageEmpty rail (AC7/NFR-AR4), per-item commit with failure isolation + cursor hold (AC8), and a `SyncConnector`/`LocalStore`/`SyncStatusStore`/`ConflictOutcome`/`StorageEmptyAbort` contract. No Apple/Outlook code, no native modules, no renderer/IPC. Decisions use version stamps, content hashes, and presence only — never a wall clock (AC9). Driven end-to-end by in-memory fakes (AC11).

### Files changed

- `src/database/migrations/20260712000000-sync-status.ts` — creates `sync_status` (PK `(source, ident)`, GC index on `(source, tombstoned_at)`); `down()` drops it.
- `src/services/kg/sync/SyncConnector.types.ts` — the pure provider-agnostic contract (leaf module, zero impl imports).
- `src/services/kg/sync/contentHash.ts` — `contentHash` (deterministic, volatile-key/timestamp/version-stripping, phone/email normalization) + `isChanged` (version-AND-content gate).
- `src/services/kg/sync/SyncStatusRepository.ts` — `SyncStatusStore` over `IDatabaseAccess`, `INSERT ... ON CONFLICT(source, ident)` upsert, Zod-validated, `AppleSyncStateRepository` conventions.
- `src/services/kg/sync/SyncEngine.ts` — the engine: phase pipeline, decision table split by presence quadrant, StorageEmpty rail, per-item transactional commit + cursor hold.
- `tests/unit/services/kg/sync/fakes/{FakeConnector,FakeLocalStore,FakeStatusStore}.ts` — in-memory fakes (with Story-53.3 TODO hooks on the connector).
- `tests/unit/services/kg/sync/{SyncEngine.decision-table,SyncEngine.storage-empty,SyncEngine.no-wall-clock,SyncEngine.per-item-commit,contentHash}.test.ts` — 29 tests.

### Review findings breakdown

- Patches applied: 2 (1 medium — token cursor hold on failure; 1 low — null-payload decision guard).
- Deferred: 0. Rejected: 0.

### Verification performed

- `npm run typecheck` — clean (main + renderer).
- `npm run lint` — sync files add zero findings; the single remaining repo error (`mergeAggregationRuleTap.ts:58`) is pre-existing on `origin/dev` and untouched by this story (out of scope; local-ESLint-version drift).
- `vitest run tests/unit/services/kg/sync` — 29/29 passing.
- Migration `up`/`down` round-trip verified against real in-memory `better-sqlite3` (exact FR-AR19 columns, GC index, composite-PK `ON CONFLICT` upsert, clean drop) by importing the migration functions directly; the `npm run migration:up` CLI cannot run in this worktree due to a pre-existing electron+ts-node ESM resolution error on the runner's own `migrationConfig` import (environment quirk, not migration-specific).

### Residual risks

- **Conflict stickiness across runs (by-design 53.1 boundary).** On a divergent-content conflict the engine surfaces a `ConflictOutcome` and intentionally does NOT persist it or advance the base snapshot (persistence is Story 53.2). With a real delta connector, if the engine re-runs before 53.2 stores the conflict, the remote change may have fallen out of the delta window and the next run would resolve local-wins. The frozen `ConflictOutcome` shape + Story 53.2's conflict table close this; the in-memory fakes re-emit events so the conflict re-surfaces in tests. Captured by the spec's explicit 53.1/53.2 split, not a defect in this story.
- **StorageEmpty remote-empty detection** relies on the connector emitting per-item deletes or (future) a DropEverything/resync signal; a silent empty delta (no changes) is correctly treated as "no change," and no deletions are propagated in that case, so no mass-delete can occur. Full resync-from-empty vocabulary is Story 53.3 (TODO hooks left in `FakeConnector`).

### Note on review execution

The two adversarial review layers (Blind Hunter / Edge Case Hunter) were applied inline by the implementing agent rather than as isolated subagents: this environment exposes no subagent-spawning tool (only messaging to pre-existing teammates), and the launching workflow explicitly directed doing the work directly rather than re-delegating. Findings above were triaged and fixed accordingly.
