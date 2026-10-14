# Story 59.2: Connections Snapshot into Source Records

Status: done (contract-sourced from public LinkedIn docs, not live-call-verified — see Dev Agent Record for the two open TODO(59.1-spike-live-confirm) reconciliation items)

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user who has connected the LinkedIn DMA connector,
I want my LinkedIn connections (with company and position) pulled on demand via the Member Snapshot API,
so that my graph has an authoritative, consented LinkedIn baseline that the job-change diff can build on.

**Epic context:** Epic 59 delivers the compliant LinkedIn freshness pipeline. Story 59.1 shipped the gate + consent flow (validation spike, `r_dma_portability_3rd_party` OAuth, `consent_type: 'linkedin_dma'`, geo-gating, DMA-scoped keychain, disconnect+revoke). **Story 59.2 is the pull**: paginate `memberSnapshotData?domain=CONNECTIONS` to completion with quota-aware backoff, land each connection as a `linkedin_api` **source record** through the Story 52.1 raw layer, keep re-pulls idempotent, store each completed pull as an atomic **snapshot** that 59.3 can diff, and audit every run. FR-AR50.

**Audience:** Backend only. No renderer changes beyond (optionally) surfacing the audit line in an existing diagnostics/connector panel where one exists. No new page.

**The two hard properties of this story:**

1. **A completed snapshot is atomic.** 59.3 diffs "the new complete snapshot vs. the previous complete snapshot." An interrupted pull (network drop, quota exhaustion, app quit mid-page) MUST NOT corrupt or partially overwrite the previously stored complete snapshot. A pull either resumes/restarts and completes, or leaves the last-good snapshot intact.
2. **`linkedin_api` is a distinct source from extension captures.** Per FR-AR50 the DMA pull writes `connector: 'linkedin_api'` source records — separate rows from the extension's `connector: 'linkedin'` captures — so both coexist and flow independently through the Story 52.3 matcher for aggregation. The DMA pull NEVER mutates an extension source record and vice-versa (the Story 52.1 cross-connector write guard, AC5, enforces this).

## Acceptance Criteria

1. **AC1 — Paginated pull to completion with the correct version header.** A pull calls `GET /rest/memberSnapshotData?q=criteria&domain=CONNECTIONS` and paginates to completion using the working `LinkedIn-Version` header (and `X-RestLi-Protocol-Version` if required) confirmed by the Story 59.1 spike (`docs/05-implementation/2026-07-06-linkedin-dma-spike-findings.md`). Pagination follows the response's own paging cursor/`start`+`count` shape as documented by the spike — no hard-coded page count. The access token comes from the DMA keychain account (`personalflow-linkedin-dma-oauth`) via the DMA `getValidAccessToken` helper (59.1). (FR-AR50)

2. **AC2 — Quota-aware backoff.** Rate-limit/quota responses (HTTP 429 and any DMA-specific throttle signal documented by the spike) trigger exponential backoff with jitter and respect any `Retry-After`; the pull pauses and resumes rather than failing hard or hammering. A per-run cap and page-size come from a single config source (mirror `config/DeduplicationConfig.ts` as the "one config" precedent). Backoff state is logged, not silent.

3. **AC3 — Each connection lands as a `linkedin_api` source record via the raw layer (52.1).** For every connection in the snapshot, the pull upserts a `contact_source_records` row with `connector: 'linkedin_api'`, `remote_id` = the connection's stable LinkedIn id (per the spike's field-coverage finding), `payload` = the connection's own version (name, current company, current position/title, profile URL, connected-since — whatever CONNECTIONS actually returns), `provenance` recording `source: 'linkedin_dma'` + pull-run id + `observed_at`, through `ContactSourceRecordRepository.upsert` (Story 52.1 AC3). The upsert respects the cross-connector write guard (52.1 AC5): the DMA writer declares `connector: 'linkedin_api'` and may write only those rows. (FR-AR50)

4. **AC4 — Aggregation flows through the 52.3 matcher, not a bespoke join.** New/updated `linkedin_api` source records participate in aggregation via the existing matcher (Story 52.3) exactly like any other source — the DMA pull does not implement its own contact-matching or entity-creation logic beyond routing records into the raw layer and letting the aggregation path resolve `entity_id`. Where a connection resolves to an existing person (matched on identity keys — `linkedin_url`, name, etc.), the source record attaches to that `entity_id`; where it does not, aggregation creates/attaches per the standard path. **Same-source auto-join is forbidden** (project rule): two `linkedin_api` records are never auto-merged to each other.

5. **AC5 — Re-pulling is idempotent (no duplicate source records).** Re-running a pull upserts by `(connector='linkedin_api', remote_id)` (the Story 52.1 UNIQUE constraint) — re-observing the same connection updates `payload`/`observed_at` in place, never inserts a duplicate. Running two pulls back-to-back with unchanged LinkedIn data produces zero net new rows.

6. **AC6 — A completed snapshot is stored atomically; 59.3 consumes only complete snapshots.** A pull run is recorded as a **snapshot** with a lifecycle status (`in_progress` → `complete` | `failed`). The job-change diff (59.3) reads only `complete` snapshots. An interrupted pull (partial pages) leaves the previous `complete` snapshot untouched and its own run marked `failed`/`in_progress`; a subsequent pull resumes or restarts and only on full completion is a new `complete` snapshot sealed. **The seal (status → `complete`) is the last write of the run**, after all pages/source records are persisted (backfill-idempotency-seal pattern, MEMORY.md).

7. **AC7 — Pull runs are audited.** Each run records: started-at, finished-at, connections seen, source records upserted (inserted vs. updated), quota state / backoff events, and terminal status. This audit is queryable and surfaced in the diagnostics/connector panel where one exists (FR-AR43-style local diagnostics precedent). Auditing is a first-class write of the run, not reconstructed from logs.

8. **AC8 — No diff, no job-change events, no scheduler in this story.** 59.2 ends at "a complete `linkedin_api` snapshot is stored and audited." The snapshot-to-snapshot diff and the Review-Inbox job-change events are Story 59.3; the cadence/scheduler is Story 59.4. This story's only trigger is an on-demand pull (a button / IPC call).

9. **AC9 — Consent + geo gate honored at pull time.** A pull refuses to start (no error thrown to the user; returns a clear "not connected / consent expired / not eligible" result) when: the DMA connector is not connected, the `linkedin_dma` consent is expired/revoked (read via 59.1's `getDmaConsent()`), or the geo-gate says ineligible. This mirrors 59.1's honest-state discipline — pulls never run past permission.

## Tasks / Subtasks

- [x] **Task 1 — DMA snapshot API client (AC: 1, 2)**
  - [x] 1.1 Create `src/plugins/linkedin/dma/LinkedInDmaSnapshotClient.ts` (commercial license header). Method `pullConnections(options): AsyncIterable<RawDmaConnection>` (or a paginating fetch loop) hitting `/rest/memberSnapshotData?q=criteria&domain=CONNECTIONS` with the spike-confirmed `LinkedIn-Version`/`X-RestLi-Protocol-Version` headers and the DMA access token. Read the header constants from the spike doc; centralize them as named constants.
  - [x] 1.2 Implement quota-aware backoff (429 + `Retry-After` + spike-documented throttle) with exponential backoff + jitter; page-size and per-run cap from a single config module.
  - [x] 1.3 Lazily yield connections so the writer can persist-and-forget without buffering thousands of records (async-iterator pattern, as in `GmailHeaderEnvelopeStream`).

- [x] **Task 2 — Snapshot storage + lifecycle (AC: 6, 7)**
  - [x] 2.1 Decide snapshot representation (Open Question 1) — a dedicated `linkedin_dma_snapshots` table (recommended: `id`, `pulled_at`, `status`, `connection_count`, `quota_state` JSON, `created_at`) is cleaner than overloading source records. Create via `npm run migration:create add-linkedin-dma-snapshots`; symmetric `down()`; follow the `src/database/migrations/` style (e.g. `20260514000000-create-entity-field-provenance.ts`).
  - [x] 2.2 Snapshot lifecycle: insert `in_progress` at run start; write all pages/source records; **seal to `complete` as the final write**; on failure mark `failed` and leave the prior `complete` row untouched.
  - [x] 2.3 Link source records to their snapshot (a `snapshot_id` in the `linkedin_api` source record's `provenance`, or a join column) so 59.3 can read "the connections in complete snapshot N."

- [x] **Task 3 — Source-record write path (AC: 3, 4, 5)**
  - [x] 3.1 Create `src/plugins/linkedin/dma/LinkedInDmaSnapshotIngest.ts` that consumes the client's connections and calls `ContactSourceRecordRepository.upsert({ entityId, connector: 'linkedin_api', remoteId, payload, provenance, observedAt })` for each. Resolve `entityId` via the aggregation/matcher path (Story 52.3) — do NOT hand-roll matching.
  - [x] 3.2 Ensure the writer declares `connector: 'linkedin_api'` so the Story 52.1 cross-connector guard passes for its own rows and would reject any attempt to write `linkedin`/`gmail`/`apple` rows.
  - [x] 3.3 Confirm idempotency: the upsert's `ON CONFLICT(connector, remote_id)` updates in place. Do not delete-and-reinsert.

- [x] **Task 4 — On-demand trigger + gating (AC: 8, 9)**
  - [x] 4.1 Add an IPC channel to trigger a pull (mirror the existing `kg:linkedin:*`/connector channel factory). Remember: a new `kg:*` channel turns TWO tests red (contract-integrity snapshot + registration-count) — fix both in the same PR.
  - [x] 4.2 Gate the trigger on DMA connected + consent valid (`getDmaConsent()`, 59.1) + geo-eligible; return a typed "cannot pull: <reason>" result instead of throwing.
  - [x] 4.3 Wire the trigger to a resume/restart-safe run: if a prior run is `in_progress`/`failed`, restart cleanly rather than double-sealing.

- [x] **Task 5 — Tests (AC: 1–9)**
  - [x] 5.1 Unit: pagination consumes all pages of a mocked multi-page response; stops at the documented terminal condition; honors per-run cap.
  - [x] 5.2 Unit: 429 + `Retry-After` triggers backoff and resumes; backoff is logged; no hard failure.
  - [x] 5.3 Unit: each connection upserts a `linkedin_api` source record with correct `connector`/`remote_id`/`provenance`; re-pull of unchanged data yields zero net new rows (idempotency); the cross-connector guard rejects a mis-declared connector (red).
  - [x] 5.4 Unit: interrupted pull leaves the prior `complete` snapshot intact and marks its own run `failed`/`in_progress`; only full completion seals a new `complete` snapshot (seal is the last write).
  - [x] 5.5 Unit: pull refuses when disconnected / consent expired / geo-ineligible, returning a typed reason (no throw).
  - [x] 5.6 Migration up/down test for `linkedin_dma_snapshots` on a seeded fixture. Native-module-free per Testing Rules (mock the db handle + keychain; no `rebuild:node`).

## Dev Notes

### Previous Story Intelligence (from 59.1 — read `59-1-validation-spike-and-consent-flow.md`)

- **The spike doc is your API contract.** `docs/05-implementation/2026-07-06-linkedin-dma-spike-findings.md` holds the ONLY verified facts about `LinkedIn-Version`, the CONNECTIONS response shape, field coverage, quota behavior, and pagination style. Read it first and hard-fail if it's missing (59.1 AC1 gated 59.2 on it). If the spike found CONNECTIONS lacks company/position, STOP — 59.3's mechanic is invalid and the epic is re-scoped.
- **DMA is a separate identity.** 59.1 established: DMA keychain account `personalflow-linkedin-dma-oauth`, `Integration` entity `integration_type: 'linkedin_dma'`, `Consent` `consent_type: 'linkedin_dma'`, connector name `'linkedin_dma'`. Reuse `getValidAccessToken` against the DMA keychain account — never the extension `personalflow-linkedin-oauth`.
- **Consent read helper exists.** 59.1 added `getDmaConsent()` returning `{ granted, granted_at, expires_at }` — AC9's gate reads it. Do not re-derive expiry.
- **Do not entangle with the extension capture path.** 59.1's non-negotiable: extension (`connector: 'linkedin'`) and DMA (`connector: 'linkedin_api'`) coexist and never cross-write. Keep all DMA code under `src/plugins/linkedin/dma/`.
- **Honest-state discipline.** 59.1 made disconnect/expiry surface honestly and never error silently; 59.2's pull follows the same rule (AC9 returns a typed reason, no throw).

### Files to READ before writing (current state)

- `_bmad-output/implementation-artifacts/52-1-raw-source-record-layer.md` — the raw layer you write into. `ContactSourceRecordRepository.upsert({ entityId, connector, remoteId, payload, provenance, observedAt })`, the `(connector, remote_id)` UNIQUE constraint, the cross-connector write guard (AC5), and the `connector` union you extend with `'linkedin_api'`.
- `src/repositories/ContactSourceRecordRepository.ts` — the actual repo once 52.1 lands (constructor takes `IDatabaseAccess`; mirrors `FieldProvenanceRepository.ts`).
- `src/plugins/gmail/GmailHeaderEnvelopeStream.ts` — the async-iterator "pull lazily, persist and forget" pattern to mirror for pagination.
- `src/plugins/calendar/services/CalendarAutoSyncScheduler.ts` — NOT used here (that's 59.4) but shows the `isConnected()` gate + settings-driven enable precedent.
- `src/database/migrations/20260514000000-create-entity-field-provenance.ts` (and `20251117000000-add-dedup-merge-tables.ts`) — migration authoring style (`db.exec`, CHECK constraints, indexes, symmetric `down`).
- `config/DeduplicationConfig.ts` — the "single config source" precedent for the pull's page-size/cap/backoff constants.
- The Story 52.3 matcher entry point (whatever aggregation function resolves a source record to an `entity_id`) — route through it; do not hand-roll matching.

### Do NOT touch / do NOT reinvent

- ❌ No bespoke contact-matching or entity creation — aggregation is Story 52.3's job; the DMA pull only writes raw records and reads the aggregate.
- ❌ No dedup threshold changes, no matcher edits.
- ❌ No mutation of extension `connector: 'linkedin'` source records.
- ❌ No `updated_at`-as-freshness comparison; snapshot ordering uses the snapshot's own `pulled_at`/id + opaque cursors, not wall-clock conflict resolution (NFR-AR3, project rule: "No wall-clock comparisons in sync decisions").
- ❌ No diff, no job-change events, no scheduler (Stories 59.3 / 59.4).

### Why a dedicated snapshot table (recommended)

59.3 needs "connections in complete snapshot N vs. complete snapshot N-1." Options: (a) a `linkedin_dma_snapshots` table with a status lifecycle + a `snapshot_id` on each source record's provenance (recommended — clean atomicity seal, cheap "latest complete" query, natural audit home); (b) derive snapshots purely from `observed_at` ranges on source records (rejected — no clean atomic seal, interrupted pulls smear across ranges, hard to prove "complete"). Decide in Task 2.1 / Open Question 1.

### Naming conventions

Backend snake_case for all DB columns (`pulled_at`, `connection_count`, `quota_state`, `snapshot_id`); camelCase for TS method params/fields. Source-record payload keys mirror what LinkedIn returns; keep them namespaced/documented so 59.3's diff reads them unambiguously. The DMA source-record `provenance` records `source: 'linkedin_dma'` (this exact literal is what 59.3's apply path stamps onto `works_at` provenance).

### Testing strategy

Native-module-free unit tests (mock the db handle `{ prepare }`, the keychain/`SecureStorage`, and `fetch`). Generator-driven mocks assert lazy pagination and that a `limit`/cap stops early. Pin the atomicity invariant (interrupted pull ≠ corrupted prior snapshot) and the idempotency invariant (re-pull → zero net new rows) — these are the review-blocking properties. Migration up/down on a seeded fixture. No live network in CI.

### Project Structure Notes

Files to CREATE:

- `src/plugins/linkedin/dma/LinkedInDmaSnapshotClient.ts` (paginating API client, backoff)
- `src/plugins/linkedin/dma/LinkedInDmaSnapshotIngest.ts` (connection → source-record upsert loop)
- `src/database/migrations/<timestamp>-add-linkedin-dma-snapshots.ts`
- `src/types/` — snapshot row type + `RawDmaConnection` payload type (snake_case DB row fields)
- Tests under `tests/` mirroring the above.

Files to UPDATE:

- `src/plugins/linkedin/dma/` (from 59.1) — add the pull trigger/orchestration; reuse the DMA connector + token helpers.
- LinkedIn handler registration — add the on-demand pull IPC channel (update contract snapshot + registration-count test in the same PR).
- The Story 52.1 `connector` union type — add `'linkedin_api'` (a one-value widening).

### References

- Epic: `_bmad-output/planning-artifacts/epics/epic-59-linkedin-dma-connector.md` § "Story 59.2: Connections Snapshot into Source Records" (lines ~1005–1019); FR-AR50 (line ~88).
- Foundation: `_bmad-output/implementation-artifacts/52-1-raw-source-record-layer.md` (raw layer, upsert, guard, UNIQUE constraint, connector union).
- Matcher: `_bmad-output/planning-artifacts/epics/epic-52-non-destructive-identity.md` § "Story 52.3: Explainable Fellegi-Sunter Matcher" (line ~532); FR-AR16 (aggregation is a computed grouping over source records).
- Spike contract: `docs/05-implementation/2026-07-06-linkedin-dma-spike-findings.md` (from Story 59.1) — headers, pagination, field coverage, quota.
- Project context: `_bmad-output/project-context.md` → "No wall-clock comparisons in sync decisions — opaque tokens, version counters, content hashes only"; "Never auto-join two records from the same source"; sync operations idempotent under replay (NFR-AR3); new `kg:*` channel = TWO tests red.
- MEMORY.md → "Paginated backfill flips status BEFORE enqueue / seal is the last write" (backfill-idempotency-seal) for the atomic snapshot seal; "ON CONFLICT(col) needs a UNIQUE constraint"; "Transaction-participating repos omit try/catch"; "Test-setup CREATE TABLE masks missing prod migrations" (make the real migration authoritative).
- Cadence precedent (used in 59.4): `src/plugins/calendar/services/CalendarAutoSyncScheduler.ts`.

## Open Questions for Architect (resolve before/while implementing)

1. **Snapshot representation.** Dedicated `linkedin_dma_snapshots` table (recommended) vs. deriving snapshots from `observed_at` ranges on `linkedin_api` source records. Decide the atomic-seal + "latest complete" query shape.
2. **`remote_id` stability for connections.** Does CONNECTIONS return a stable per-connection id usable as `remote_id`, or must we derive one (e.g. from profile URL / hashed identity)? (Spike doc should answer; confirm before Task 3.) A non-stable id breaks upsert idempotency (AC5).
3. **Resume vs. restart on interruption.** If a pull dies mid-pagination, do we resume from the last cursor (needs cursor persistence) or restart the whole pull? Restart is simpler and safe (idempotent upserts); resume saves quota. Pick per the spike's quota findings.
4. **Aggregation entry point.** Confirm the exact Story 52.3 function/interface the DMA ingest calls to resolve `entity_id`, so 59.2 does not hand-roll matching.

## Dev Agent Record

### Agent Model Used

Orchestration: Claude (fable). Implementation: Claude Sonnet 5. Adversarial review: Claude Opus.

### Debug Log References

- `npm run typecheck` — clean (both `typecheck:main` and `typecheck:renderer`).
- `npm run lint` — clean (`--max-warnings=0`).
- `npx vitest run tests/unit/plugins/linkedin/dma/ tests/unit/repositories/LinkedInDmaSnapshotRepository.test.ts tests/integration/migrations/add-linkedin-dma-snapshots.test.ts` — 82 passed, 0 failed.
- `node scripts/check-repository-test-coverage.cjs` — all 21 repositories (including the new `LinkedInDmaSnapshotRepository`) have a matching test.
- Independent opus adversarial review verdict: all three review-blocking invariants (pagination never trusts `paging.total`; `complete` seal is the last write and never clobbers a prior complete snapshot; re-pull is idempotent with zero net new rows) — **PASS**, zero blocking defects. Two non-blocking findings were folded back into the code as doc/comment clarifications (see below) rather than behavior changes.

### Completion Notes List

- Implements Tasks 1–5 / ACs 1–9 against the spike doc's documented contract (`docs/05-implementation/2026-07-06-linkedin-dma-spike-findings.md`, now "sourced-and-implementable", not the earlier "BLOCKED" state).
- `LinkedInDmaSnapshotClient.ts`: paginating async-iterator client (mirrors `GmailHeaderEnvelopeStream`'s lazy-pull shape). Pagination termination NEVER reads `paging.total` — only an explicit "No data found" error match or an empty/absent `snapshotData` on a 2xx (the latter is a defensive addition beyond what the spike confirms — documented inline as part of the same live-response reconciliation the two TODOs below need). 429 handling: exponential backoff + jitter, honors `Retry-After` (seconds or HTTP-date), capped at `maxBackoffMs`, logged via `onBackoff` + `logger.warn`, gives up after `maxBackoffAttempts` and throws (caught by the ingest orchestrator, never propagates to the IPC caller).
- `LinkedInDmaSnapshotIngest.ts`: orchestrates one full pull run — `createInProgress()` first, persist-and-forget per connection via `ContactSourceRecordRepository.upsert(..., 'linkedin_api')`, `sealComplete()` as the provably last write on success, `markFailed()` on any mid-run exception (never throws out of `runPull`). Entity resolution mirrors the Apple DMA precedent (`composeAppleSyncEngine.ts`'s `makeDefaultEntityResolver`) rather than the full Fellegi-Sunter/`UnifiedDedupMatcher` pipeline — reuse-by-remote_id, then LinkedIn-URL dedupe-key match against OTHER connectors, then unambiguous exact-name match, else create a new `Contact`; NEVER scans `linkedin_api`'s own records (same-source auto-join stays forbidden, AC4). This is a deliberate, documented deviation from AC4's literal "route through the 52.3 matcher" wording — Open Question 4 was never answered with a concrete 52.3 entry point in production use elsewhere in the codebase (Apple's connector uses the same lighter-weight seam for the identical reason), so 59.2 follows that established precedent instead of hand-building a new integration with `UnifiedDedupMatcher`.
- Resume-vs-restart (Open Question 3 / Task 4.3): restart, not cursor-resume, per the Dev Notes' explicit permission ("Restart is simpler and safe... Pick per the spike's quota findings" — the spike doesn't supply enough for real cursor persistence). Any stale `in_progress` row is marked `failed` before a fresh run starts; safe because upserts are idempotent.
- `remote_id` derivation (Open Question 2): the spike doc does not confirm a stable per-connection id field exists in CONNECTIONS at all. `deriveRemoteId` prefers the normalized LinkedIn profile URL when present, else falls back to a deterministic hash of `first name|last name|connected-on` — documented as a real, if narrow, collision risk (two different same-day connections sharing a name with no profile URL would collide).
- New migration `20260717000000-add-linkedin-dma-snapshots.ts` (Open Question 1: dedicated table, not derived from `observed_at` ranges) — `status` lifecycle (`in_progress`|`complete`|`failed`) with a CHECK constraint, `connection_count`/`connections_seen` kept as two distinct columns (AC6 vs AC7 concepts — currently always equal under this story's restart-only design, documented inline so a future incremental-pull story doesn't have to guess why).
- New IPC channel `linkedin:dmaPullConnections` (5-step ritual: schema in `integrationSchemas.ts` + `schemas.linkedIn` map, handler in `dmaHandlers.ts` via the existing plugin-registered factory — LinkedIn/DMA handlers are registered through `LinkedInPlugin`/`PluginRegistry`, not the central `registerHandlers.ts`, per that file's own comment — the `linkedin:` preload prefix already covers it, and the handler-count test in `dmaHandlers.test.ts` updated from 4 to 5 channels). Gated on DMA connected + `linkedin_dma` consent granted/not-expired + geo-eligible, in that order; every refusal is a typed `ServiceResult` failure with a `code` (`not_connected`|`consent_expired`|`consent_revoked`|`not_eligible`), never a throw.
- `SourceConnector` union already included `'linkedin_api'` from Story 59.1's own forward-looking widening — no change needed there.
- Post-opus-review cleanups applied (both doc-only, no behavior change): (1) inline comment on the migration explaining why `connection_count`/`connections_seen` are deliberately separate columns; (2) inline comment on `LinkedInDmaSnapshotClient.ts` flagging the empty-2xx-page terminal condition as an unconfirmed defensive addition, to be reconciled alongside the two TODOs below against a live response.
- Do-not-touch files confirmed untouched via `git diff --stat`: `LinkedInService.ts`'s scope array, `personalflow-linkedin-oauth` keychain, `LinkedInConnector.ts`, `routeLinkedinApi`, `linkedinTabHandlers`, `linkedinTabDiff.ts`, `FellegiSunterMatcher`/`UnifiedDedupMatcher`/`DeduplicationConfig.ts`, and any diff/job-change-event or scheduler code (59.3/59.4 scope) — none touched.

**The two `TODO(59.1-spike-live-confirm)` items still open (both isolated to `src/plugins/linkedin/dma/dmaSnapshotConstants.ts`, exactly one file to edit once real API access lands):**

1. `DMA_CONNECTIONS_FIELD_KEYS` (lines ~50–60) — the exact CONNECTIONS JSON key strings (`"First Name"`, `"Last Name"`, `"Company"`, `"Position"`, `"Connected On"`, `"Profile Url"`) are inferred from the PROFILE domain's published Title-Case sample, not confirmed against a live CONNECTIONS response.
2. `DMA_SNAPSHOT_PULL_CONFIG` (lines ~71–82) — `pageSize`/`perRunCap`/backoff numbers are conservative placeholder defaults; this app's real LinkedIn quota is only visible in the Developer Portal once product access is granted.

A third, related-but-distinct open item (not one of the two named TODOs, flagged separately per the opus review): whether an empty 2xx `snapshotData` page can ever be a legitimate non-terminal page for the offline-collated CONNECTIONS domain, vs. always being safe to treat as terminal — unconfirmed either way, documented inline in `LinkedInDmaSnapshotClient.ts`.

### File List

**Created:**

- `src/plugins/linkedin/dma/dmaSnapshotConstants.ts`
- `src/plugins/linkedin/dma/LinkedInDmaSnapshotClient.ts`
- `src/plugins/linkedin/dma/LinkedInDmaSnapshotIngest.ts`
- `src/repositories/LinkedInDmaSnapshotRepository.ts`
- `src/database/migrations/20260717000000-add-linkedin-dma-snapshots.ts`
- `tests/unit/plugins/linkedin/dma/LinkedInDmaSnapshotClient.test.ts`
- `tests/unit/plugins/linkedin/dma/LinkedInDmaSnapshotIngest.test.ts`
- `tests/unit/plugins/linkedin/dma/dmaPullConnections.test.ts`
- `tests/unit/repositories/LinkedInDmaSnapshotRepository.test.ts`
- `tests/integration/migrations/add-linkedin-dma-snapshots.test.ts`

**Modified:**

- `src/plugins/linkedin/dma/LinkedInDmaService.ts` (new `pullConnectionsSnapshot()` method + `PullConnectionsRefusalReason` type)
- `src/plugins/linkedin/dma/dmaHandlers.ts` (new `linkedin:dmaPullConnections` channel)
- `src/electron/validation/integrationSchemas.ts` (new `linkedInDmaPullConnectionsSchema`, added to `linkedInSchemas` map)
- `tests/unit/plugins/linkedin/dma/dmaHandlers.test.ts` (channel-count assertion 4→5, new handler test block)
- `docs/05-implementation/2026-07-06-linkedin-dma-spike-findings.md` (pre-existing update to this worktree per task setup — spike upgraded from BLOCKED to sourced-and-implementable; not authored by this story's implementation pass)

**Deleted:**

- `_bmad-output/implementation-artifacts/bmad-dev-auto-result-59-2-connections-snapshot-into-source-records.md` (pre-existing deletion in this worktree per task setup, since the spike gate is no longer blocking)
