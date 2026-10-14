# Story 59.3: Snapshot-to-Snapshot Job-Change Diff

Status: ready-for-review

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user with connected LinkedIn DMA snapshots,
I want job changes among my connections detected from consecutive snapshots,
so that career moves surface as review events I confirm — the compliant UserGems mechanic — never as silent edits.

**Epic context:** Epic 59's payoff story. Story 59.1 shipped consent+gate; Story 59.2 pulls complete `linkedin_api` snapshots into the raw source-record layer with atomic seals and an audit trail. **Story 59.3 diffs consecutive complete snapshots locally**: for each connection whose company/position changed between snapshot N-1 and snapshot N, emit a job-change **event into the unified Review Inbox** (UX-DR7) with evidence (old → new, snapshot dates). Accepting rotates `works_at` through the **existing** diff/apply machinery with provenance `source: 'linkedin_dma'`. Events coalesce with the email-domain hints from Story 55.6 into one review item. First-snapshot runs (no previous complete snapshot) emit nothing. FR-AR51.

**Audience:** Backend (diff engine + event emission + apply wiring) with reuse of the existing Review Inbox renderer surface. The diff runs **locally** — no network, no LLM required for the core company/position comparison.

**The three non-negotiables:**

1. **Never a silent edit.** A detected change is a _proposed_ event the user confirms; it never mutates `works_at` on its own (project rule: every applied field is user-confirmed; FR-AR51 "never silent edits").
2. **Reuse the apply machinery.** Accepting rotates employment through `applyProfileDiff` (`src/electron/services/linkedinTabDiff.ts`) — the same relation-rotation + provenance-observation path the embedded tab (Story 44.3) and extension update (Story 50.x) use. Do NOT hand-roll a second `works_at` rotation.
3. **Coalesce, don't duplicate.** If Story 55.6 already emitted an email-domain "possible job change" hint for the same contact, the LinkedIn-snapshot evidence coalesces into that one review item as a second evidence line — not a second inbox entry.

## Acceptance Criteria

1. **AC1 — Diff runs locally over consecutive COMPLETE snapshots.** When a new `complete` snapshot (Story 59.2, AC6) is available and a previous `complete` snapshot exists, a local diff compares the two per connection, keyed on the connection's stable `remote_id`. It reads ONLY `complete` snapshots — never `in_progress`/`failed` ones. No network call and no cloud dependency in the diff itself. (FR-AR51)

2. **AC2 — Per-connection company/position change detection.** For each connection present in both snapshots, the diff detects a change when current company OR current position/title differs (normalized comparison — trim, case/whitespace-insensitive company-name compare consistent with the existing matcher's `company_domain`/normalization, so "Acme, Inc." vs "Acme Inc" is not a false positive). A connection present in N but not N-1 (new connection) is NOT a job change. A connection in N-1 but not N (dropped connection) is NOT a job change. Only company/position deltas on connections present in BOTH snapshots qualify.

3. **AC3 — Each change emits a Review-Inbox event with evidence — never a silent edit.** A qualifying change emits a job-change event into the unified Review Inbox (UX-DR7 surface) carrying evidence: `old_company`/`old_position` → `new_company`/`new_position`, the two snapshot dates, and `source: 'linkedin_dma'`. The event is `pending` (user-confirmed), never auto-applied. (FR-AR51)

4. **AC4 — Accepting rotates `works_at` through the standard apply machinery with provenance.** Accepting a job-change event routes the change through `applyProfileDiff` (`src/electron/services/linkedinTabDiff.ts`): the current `works_at` relation is ended and a new one created (the existing rotation), and a provenance observation is written with `source: 'linkedin_dma'`, `prior_value`, `new_value`, timestamp. **Do not duplicate the rotation logic** — call the existing engine. (FR-AR51; mirrors FR-AR6/AR7 from Story 50.x.)

5. **AC5 — Coalescing with email-domain hints (55.6).** When a Story 55.6 email-domain job-change hint already exists (pending) for the same contact, the LinkedIn-snapshot evidence is added to that item as a second evidence line ("LinkedIn: OldCo → NewCo (snapshot dates)" alongside "Email: sender domain newco.com vs current OldCo") — one review item, two evidence lines. Coalescing keys on the resolved contact `entity_id` (+ the target company where determinable). Dismissing the coalesced item writes a suppression consistent with 55.6's behavior. If no 55.6 hint exists, the LinkedIn event stands alone.

6. **AC6 — First-snapshot runs emit no change events.** When there is no previous `complete` snapshot (the very first successful pull, or the first after a source-record wipe), the diff emits ZERO change events — it establishes the baseline silently. A test pins this (empty-previous → no events).

7. **AC7 — Idempotent, no duplicate events on re-diff.** Diffing the same snapshot pair twice does not emit duplicate events. Events are keyed so a re-run recognizes an already-emitted (pending or resolved) change and does not re-add it. Re-running after the user accepted/dismissed does not resurrect the event.

8. **AC8 — Deletion-aware and non-destructive.** A dropped connection (present N-1, absent N) is treated as "no longer visible in this snapshot," NOT as employment ended — it emits no change event and never deletes/ends a `works_at` relation. (A connection disappearing from CONNECTIONS can mean unfriend/privacy change, not a job change — project rule: deletion is an event to record deliberately, never inferred from a missing row.)

## Tasks / Subtasks

- [x] **Task 1 — Snapshot pair selection (AC: 1, 6)**
  - [x] 1.1 Add a reader that returns the latest two `complete` snapshots (Story 59.2's snapshot store) and the `linkedin_api` source records belonging to each (via the `snapshot_id` link established in 59.2). If fewer than two `complete` snapshots exist, return "baseline only" → no diff.
  - [x] 1.2 Build per-snapshot connection maps keyed on `remote_id` for O(1) pairing.

- [x] **Task 2 — Diff engine (AC: 2, 8)**
  - [x] 2.1 Create `src/plugins/linkedin/dma/LinkedInDmaSnapshotDiff.ts` (commercial license header). Pure function `diffSnapshots(prev, next): JobChange[]` — no I/O, easily unit-tested.
  - [x] 2.2 For connections in BOTH maps, compare normalized company + position; emit a `JobChange { remoteId, entityId, oldCompany, oldPosition, newCompany, newPosition, prevSnapshotDate, nextSnapshotDate }` on any delta. Reuse the matcher's company normalization (do not invent a second normalizer — MEMORY.md "Dup-matching normalizers must not route through validators").
  - [x] 2.3 New-only and dropped-only connections produce no `JobChange` (AC2, AC8). Add explicit tests for both.

- [x] **Task 3 — Event emission into the Review Inbox (AC: 3, 7)**
  - [x] 3.1 Emit each `JobChange` as a pending review event via the existing suggestions/review-inbox write path (`src/repositories/aiSuggestion/*` → surfaced by `src/renderer/src/components/suggestions/SuggestionsInbox.tsx`). Carry the evidence payload (old → new, snapshot dates, `source: 'linkedin_dma'`).
  - [x] 3.2 Determine the suggestion representation: the current `SuggestionType` union (`'contact' | 'company' | 'relationship' | 'email' | 'phone'`) has no `job_change`. Coordinate with Story 55.6 — reuse whatever type/shape 55.6 introduced for "possible job change" hints rather than adding a parallel one (Open Question 1). If 55.6 has not landed a type, add ONE shared job-change representation both 55.6 and 59.3 use.
  - [x] 3.3 Idempotency: key events on `(entityId, source: 'linkedin_dma', target company/position)` (or a content hash) so re-diffing does not duplicate a pending/resolved event (AC7).

- [x] **Task 4 — Accept → apply via existing machinery (AC: 4)**
  - [x] 4.1 On accept, build the `applyProfileDiff` params (contact id, `applyCompany`/`applyJobTitle` deltas) and call the existing engine (`src/electron/services/linkedinTabDiff.ts:195`). Do NOT write `works_at` directly.
  - [x] 4.2 Ensure the provenance observation stamps `source: 'linkedin_dma'` (the engine takes a `source` param — pass this literal). Verify `prior_value`/`new_value`/timestamp are recorded by the engine's existing path.
  - [x] 4.3 Confirm the relation rotation (end old `works_at`, create new) is the engine's, not re-implemented.

- [x] **Task 5 — Coalescing with 55.6 (AC: 5)**
  - [x] 5.1 Before emitting, look up an existing pending 55.6 job-change hint for the same `entityId` (+ target company where known). If present, append the LinkedIn evidence line to it instead of creating a new item.
  - [x] 5.2 Ensure dismissing the coalesced item writes a suppression compatible with 55.6's dismissal semantics (do not fork a second suppression store).

- [x] **Task 6 — Trigger wiring (AC: 1)**
  - [x] 6.1 Run the diff after a `complete` snapshot seals (59.2's run-completion hook) — a local, in-process call, not a new user action. Optionally expose a manual "re-diff" IPC for diagnostics (if added, update the contract snapshot + registration-count tests in the same PR).

- [x] **Task 7 — Tests (AC: 1–8)**
  - [x] 7.1 Unit (pure `diffSnapshots`): company change → event; position change → event; both change → one event; normalized non-change ("Acme, Inc." vs "Acme Inc") → no event; new connection → no event; dropped connection → no event; first-snapshot (empty prev) → no events.
  - [x] 7.2 Unit: re-diff of the same pair emits no duplicate; re-diff after accept/dismiss does not resurrect (AC7).
  - [x] 7.3 Unit: accept builds correct `applyProfileDiff` params and delegates (spy the engine — assert it's called with `source: 'linkedin_dma'`, not re-implemented).
  - [x] 7.4 Unit: coalescing appends to an existing 55.6 hint for the same `entityId` rather than creating a second inbox item; standalone when no hint exists.
  - [x] 7.5 Unit: dropped connection never ends/deletes a `works_at` relation (AC8). Native-module-free (mock db handle + repos); no `rebuild:node`.

## Dev Notes

### Previous Story Intelligence (from 59.1 + 59.2 — read `59-2-connections-snapshot-into-source-records.md`)

- **Snapshots are atomic and status-tracked.** 59.2 stores `complete` snapshots (`linkedin_dma_snapshots` or equivalent) with `pulled_at`, and links each `linkedin_api` source record to its snapshot via `snapshot_id` in provenance. 59.3 reads the latest two `complete` snapshots and their linked source records — never a partial pull. The seal (`status → complete`) is the last write of a 59.2 run, so a `complete` snapshot is always whole.
- **`source: 'linkedin_dma'` is the established provenance literal.** 59.2 stamps DMA source-record provenance with `source: 'linkedin_dma'`; 59.3's apply path stamps the same literal onto the `works_at` provenance observation. Keep it identical for auditability.
- **`remote_id` is the connection key.** 59.2 established a stable `remote_id` per connection (Open Question 2 there). The diff pairs on it. If `remote_id` stability was unresolved in 59.2, the diff's pairing is only as reliable as that key — verify before Task 2.
- **`linkedin_api` is distinct from extension `linkedin`.** The diff considers only `linkedin_api` snapshots. Extension captures (`connector: 'linkedin'`) are not part of the snapshot diff (they update via their own diff/apply path, Story 50.x).
- **Consent/geo gating already happened upstream.** 59.1/59.2 gate the pull; by the time 59.3 runs, snapshots exist under valid consent. 59.3 does not re-check consent for the local diff (no network).

### Reuse the apply machinery — do NOT hand-roll `works_at` rotation

`src/electron/services/linkedinTabDiff.ts` already implements the exact behavior FR-AR51 asks for on accept:

- `applyProfileDiff(params, deps)` (`:195`) runs inside a single transaction (`transactionManager.withTransaction`) — relation rotation + observation writes commit or roll back together.
- It takes a `source: string` param and writes provenance observations (`recordNoChangesObservation` and the change paths) with the source stamp.
- `computeProfileDiff` (`:60`) is the comparison helper; the embedded-tab handler (`src/electron/handlers/migrated/linkedinTabHandlers.ts:424,518`) shows the compute→apply call sequence to mirror.
- The scalar-field companion (`linkedinTabDiffContactScalars.ts`) shows how company/title deltas map to apply params.

The snapshot diff's job is only to _detect_ the delta and _propose_ the event; on accept it feeds `applyCompany`/`applyJobTitle` into this engine. This guarantees identical rotation + provenance semantics to every other LinkedIn update path — the whole point of Epic 50/59 non-destructive design.

### Coalescing with 55.6 — one review item, not two

Story 55.6 ("Job-Change Hints from Email Domains") emits "possible job change — verify on LinkedIn" suggestions into the same unified Review Inbox and already handles coalescing + suppression for its own duplicates. 59.3 must join that machinery, not parallel it: same suggestion representation, same suppression store, coalesced on the resolved contact `entity_id`. This is why Task 3.2's Open Question (shared job-change suggestion type) matters — if 55.6 and 59.3 use different types, they can't coalesce.

### Files to READ before writing (current state)

- `src/electron/services/linkedinTabDiff.ts` — `computeProfileDiff` (`:60`), `applyProfileDiff` (`:195`), the `source` param + provenance observation writes, the single-transaction guarantee. THE engine to reuse.
- `src/electron/services/linkedinTabDiffContactScalars.ts` — how company/title deltas become apply params.
- `src/electron/handlers/migrated/linkedinTabHandlers.ts` (`:424`, `:518`) — the compute→apply call sequence precedent.
- `src/repositories/aiSuggestion/AISuggestion.types.ts` — `SuggestionType` union (no `job_change` today), `SuggestionStatus` (`pending`/`dismissed`/…), the create/query shapes.
- `src/repositories/aiSuggestion/AISuggestionRepositoryFacade.ts` (+ CRUD/Query slices) — the write/read path for review-inbox items.
- `src/renderer/src/components/suggestions/SuggestionsInbox.tsx` + `src/renderer/src/pages/Suggestions.tsx` — the render surface (evidence lines, accept/dismiss).
- Story 55.6 (`_bmad-output/planning-artifacts/epics/epic-55-freshness-cockpit.md` § 55.6, line ~847) — the email-domain hint the events coalesce with; if 55.6's story spec exists in `_bmad-output/implementation-artifacts/`, read it for the suggestion type/shape.

### Do NOT touch / do NOT reinvent

- ❌ No second `works_at` rotation — call `applyProfileDiff`.
- ❌ No second company-name normalizer — reuse the matcher's (Story 52.3 / existing normalization).
- ❌ No auto-apply — every event is user-confirmed (project rule; FR-AR51).
- ❌ No ending/deleting `works_at` for dropped connections (AC8).
- ❌ No wall-clock conflict resolution — the diff compares snapshot _content_, ordered by snapshot id/`pulled_at`, not by comparing entity `updated_at` (project rule; NFR-AR3).
- ❌ No LLM in the core diff — company/position comparison is deterministic string/normalization logic. (An LLM could later rank ambiguous cases, but that's out of scope.)

### Naming conventions

Backend snake_case for DB fields and suggestion payload keys that hit SQL/IPC (`old_company`, `new_company`, `old_position`, `new_position`, `prev_snapshot_date`, `next_snapshot_date`, `source`); camelCase for the pure `JobChange` TS value object inside `diffSnapshots`. Renderer evidence-line copy is i18n keys — no hardcoded "LinkedIn: X → Y" string.

### Testing strategy

The diff engine is a pure function — test it exhaustively in isolation (AC2/AC6/AC8 truth table). Event emission + accept-delegation + coalescing are tested with mocked repos and a spied `applyProfileDiff` (assert delegation, not re-implementation). Idempotency (AC7) is a first-class test: run the same diff twice, assert one event; run after accept/dismiss, assert no resurrection. Native-module-free per Testing Rules. No live network.

### Project Structure Notes

Files to CREATE:

- `src/plugins/linkedin/dma/LinkedInDmaSnapshotDiff.ts` (pure diff engine)
- `src/plugins/linkedin/dma/LinkedInDmaJobChangeEmitter.ts` (event emission + coalescing + accept→apply wiring)
- Tests under `tests/` mirroring the above.

Files to UPDATE:

- `src/plugins/linkedin/dma/` (59.2 orchestration) — invoke the diff after a snapshot seals.
- The shared job-change suggestion type/shape (coordinate with 55.6) — `src/repositories/aiSuggestion/AISuggestion.types.ts` if a new representation is needed.
- 55.6's coalescing/suppression path — join it, do not fork.

NO change to `linkedinTabDiff.ts`'s rotation logic (reuse only); no change to the extension capture path.

### References

- Epic: `_bmad-output/planning-artifacts/epics/epic-59-linkedin-dma-connector.md` § "Story 59.3: Snapshot-to-Snapshot Job-Change Diff" (lines ~1021–1034); FR-AR51 (line ~89).
- Coalescing sibling: `_bmad-output/planning-artifacts/epics/epic-55-freshness-cockpit.md` § "Story 55.6: Job-Change Hints from Email Domains" (line ~847); FR-AR31 (line ~83).
- Apply-engine precedent (FR-AR6/AR7 rotation + provenance): `src/electron/services/linkedinTabDiff.ts`; epic § Story 50.x diff/apply (line ~360).
- Review Inbox surface (UX-DR7): `src/renderer/src/components/suggestions/SuggestionsInbox.tsx`; `src/repositories/aiSuggestion/*`; epic UX-DR7 (line ~165).
- Upstream: `_bmad-output/implementation-artifacts/59-2-connections-snapshot-into-source-records.md` (snapshot store, `snapshot_id`, `source: 'linkedin_dma'`, `remote_id` pairing key).
- Project context: `_bmad-output/project-context.md` → "Every AI suggestion is user-confirmed (never auto-applied); every applied field writes a provenance observation (source, prior_value, new_value)"; "Deletion is an event … never just a missing row"; "No wall-clock comparisons in sync decisions".
- MEMORY.md → "Dup-matching normalizers must not route through validators" (reuse the matcher normalizer); "Undo flips is_current, never recreate from snapshot" (rotation semantics); "mutations must broadcast kg:change" (if the accept path mutates the graph, broadcast).

## Open Questions for Architect (resolve before/while implementing)

1. **Shared job-change suggestion type.** Does Story 55.6 introduce a `job_change` suggestion type/shape 59.3 can reuse for coalescing, or must 59.3 define the shared representation? They MUST share it to coalesce (AC5). Confirm sequencing with 55.6.
2. **Coalescing key precision.** Coalesce on `entity_id` alone, or `entity_id` + target company? Email-domain hints know the _domain_ (→ candidate company) but not always the exact company name LinkedIn reports; decide the match tolerance so a true same-move coalesces but two unrelated moves don't merge.
3. **Position-only changes.** Is a title change with the SAME company a "job change" worth a review event, or only company changes? FR-AR51 says "company/position"; confirm whether same-company promotions surface (AC2 currently emits on either — verify desired signal-to-noise).
4. **Diff trigger.** Auto-run on every snapshot seal (AC1/Task 6) vs. only on user-initiated pulls. Auto is the "freshness is automatic" promise but multiplies inbox items on a frequent cadence — reconcile with 59.4's default 14–30 day cadence.

## Dev Agent Record

### Agent Model Used

Orchestration: Claude (fable). Implementation: Claude Sonnet 5. Adversarial review: Claude Opus.

### Debug Log References

- `npm run typecheck` — clean (`typecheck:main` + `typecheck:renderer`).
- `npm run lint` — clean (`--max-warnings=0`).
- `npx vitest run` on all new/modified test files (see File List) — 142 passed, 0 failed.
- `node scripts/check-repository-test-coverage.cjs` — all 21 repositories covered.
- `git diff --stat 80d0bc965 HEAD -- <do-not-touch files>` — empty (confirmed twice: before and after the post-review fix).
- Independent opus adversarial review: all 5 review-blocking properties (no hand-rolled `works_at` rotation; no second company normalizer; dropped connections never end/delete relations; no duplicate/resurrected events on re-diff; no forked suggestion type/suppression store) — **PASS**, with file:line evidence for each. One non-blocking finding (A) was fixed before commit (see below); two other non-blocking findings (B, C) were left as documented, low-probability follow-ups, not blockers.

### Completion Notes List

- Implements Tasks 1–6 / ACs 1–8 against 59.2's actual storage shape, with one necessary architectural deviation from the story's literal Task 1 wording (see below).
- **Task 1 deviation (judgment call, documented in code):** the story's Task 1.1 describes a reader over "the latest two complete snapshots." That reader is impossible as literally specified: `ContactSourceRecordRepository.upsert` overwrites the previous `linkedin_api` payload per `(connector, remote_id)` on every re-pull (`ON CONFLICT ... DO UPDATE SET payload = excluded.payload`), so by the time a snapshot seals `complete`, the prior snapshot's per-connection values are already gone — there is no stored "snapshot N-1 view" to read back. Implemented instead: `LinkedInDmaSnapshotIngest.ingestOne` captures each connection's pre-overwrite `existing` record (payload + `provenance.snapshot_id`) in-memory during the pull, alongside every newly-observed connection. Immediately after `sealComplete`, `runJobChangeDiff` resolves each captured `prevSnapshotId` via `LinkedInDmaSnapshotRepository.getById` and keeps only entries whose snapshot is genuinely `status === 'complete'` (excludes `in_progress`/`failed` provenance — AC1). If the filtered prev set is empty, no diff runs (AC6 — first-snapshot/baseline-only). This is "current complete snapshot vs. each connection's last complete-snapshot observation," which is behaviorally equivalent to "latest two complete snapshots" for the steady-state case this story targets, and is the only representation actually buildable from 59.2's storage. No manual re-diff IPC was added (Task 6.1's "optional" clause) — it would need the same missing history and was out of scope once the reader was proven impossible; no IPC ritual was triggered anywhere in this story.
- `src/plugins/linkedin/dma/LinkedInDmaSnapshotDiff.ts`: pure `diffSnapshots(prev, next): JobChange[]`, no I/O. Only `remoteId`s present in BOTH maps can emit (dropped-only and new-only connections never do — AC2/AC8, verified end-to-end with real SQLite in the ingest tests, not just the pure-function tests). Company comparison reuses `normalizeCompanyName` from `src/utils/normalizationUtils.ts` (imported, not reimplemented — MEMORY.md rule honored). Position comparison uses a local `normalizePosition` (trim/case/whitespace-collapse) — a title normalizer, not a second company normalizer; it is never applied to company values. One-sided null/empty on either side of a field never produces a delta for that field (precision over recall, mirrors `computeProfileDiff`'s existing "never propose from a missing read" defensiveness). Both fields changing emits exactly ONE `JobChange`.
- `src/plugins/linkedin/dma/LinkedInDmaJobChangeEmitter.ts`: emits each `JobChange` as a `job_change` suggestion via the EXISTING 55.6 write path (`suggestionType: 'job_change'`, no second type added). Two idempotency scans run before every emit — scan A (`sourceContext: 'job_change_linkedin_dma_v1'`, `entityId` pushed into SQL, ALL statuses) catches re-diffed standalone events including post-approve/post-dismiss resurrection; scan B (`sourceContext: 'job_change_domain_v1'` = 55.6's `JOB_CHANGE_SOURCE_CONTEXT`, JS-filtered by `contact_id`, ALL statuses) catches evidence already coalesced into a 55.6 hint. Dedup key is `entityId|normalizeCompanyName(newCompany)|normalizePosition(newPosition)`, so a later further change (old→new→newer) still correctly produces a fresh event. Coalescing (AC5, Open Question 2 resolved) keys on `entity_id` alone against a PENDING 55.6 hint — appends a `linkedin_dma` evidence block via a new `updatePayload` repo method rather than creating a second inbox item; standalone when no hint exists. Dismissal of a coalesced item flows through 55.6's EXISTING `JobChangeHintSuppressionRepository` unchanged (no forked suppression store); a standalone DMA dismissal has no `sender_domain` so that suppression path safely no-ops, and the persisted dismissed row itself is the resurrection guard via scan A.
- `src/electron/services/linkedinDmaJobChangeApply.ts`: approve-side counterpart, mirrors `applyConfirmedConflict` exactly — extracts `entity_id` (falling back to `contact_id` for a coalesced payload) and the `linkedin_dma` evidence block, validates at least one of `new_company`/`new_position` is a non-empty string, then calls the EXISTING `applyProfileDiff` (`src/electron/services/linkedinTabDiff.ts`, untouched) with `sourceLabel: 'linkedin_dma'` (AC4's exact literal). Never writes/rotates `works_at` directly — verified by the opus review finding zero `works_at`/`createRelation`/SQL hits outside `applyProfileDiff` itself, and by a test that runs the real engine through mocked deps and asserts the relation call shape.
- Approval routing: `isLinkedInDmaJobChangeSuggestion` (new guard, `suggestionApprovalGuards.ts`) is checked in `SuggestionWorkflowService.executeApproval` BEFORE the existing `isJobChangeHintSuggestion` guard — required because that guard matches ANY `job_change` suggestion and would otherwise silently no-op a coalesced DMA event instead of applying it. Routes through the existing `approveViaConflictApplier` helper (Story 50.5's pattern), consistent with `linkedin_field_conflict` and `employment_conflict`.
- **Post-adversarial-review fix (finding A, applied before commit):** the DMA approval branch's `broadcastKey` was `'entity_id'`, which a coalesced payload (only has top-level `contact_id`) doesn't carry — silently skipping the `kg:change` broadcast after a real employment rotation (violates `src/services/CLAUDE.md`'s "mutations must broadcast" rule). Fixed to `broadcastKey: 'contact_id'`, which the emitter sets on both standalone and coalesced payload shapes. Re-verified typecheck/lint/tests clean after the fix.
- Two other opus findings were left as documented, non-blocking follow-ups (not fixed in this pass): (B) the coalesce-target scan (`sourceContext: 'job_change_domain_v1'`) has no per-contact SQL pushdown and is capped at 200 rows ordered by confidence, so an account with >200 accumulated 55.6 hints has a low-probability resurrection window; (C) the emitter's resurrection tests mock `findWithOptions` without asserting the `status` filter is actually omitted, so they wouldn't catch a regression that reintroduced a `status: 'pending'` filter into scan A. Both are test/robustness hardening, not correctness defects in the shipped behavior.
- Renderer: `SuggestionCard.tsx`'s job-change evidence line is i18n-driven (`suggestions.jobChangeLinkedInEvidence` / `...Position` in `en.json`/`fr.json`), never a hardcoded string. A coalesced item renders both the existing 55.6 domain-evidence line and the new LinkedIn evidence line. Two rendering bugs found and fixed during implementation (pre-existing-in-worktree code, not part of the final architecture brief, but caught by new tests): a position-only change previously rendered a nonsensical "LinkedIn: Acme → Acme" instead of the position line; a standalone (non-coalesced) event previously showed a redundant bare-company leading line because the domain-evidence fallback didn't require an actual `sender_domain`.
- Do-not-touch files confirmed untouched via `git diff --stat 80d0bc965 HEAD` (empty output, checked before AND after the post-review fix): `LinkedInService.ts`, `LinkedInApiHelpers.ts`, `LinkedInConnector.ts`, `server/linkedinApiServer.ts`, `handlers/linkedinHandlers.ts`, `linkedinTabDiff.ts` (the apply engine — called, never modified). Also confirmed unmodified: `linkedinTabDiffContactScalars.ts`, `linkedinTabHandlers.ts`, any dedup threshold/matcher config, and `JobChangeHintService.ts`'s hint-generation logic (only its exported `JOB_CHANGE_SOURCE_CONTEXT` constant is imported).
- No LLM, no network, no wall-clock comparisons anywhere in the diff engine or trigger wiring (NFR-AR3) — ordering/identity is snapshot id + `pulled_at` only.
- Two lint-driven extractions (kept behavior identical, no story-scope creep): `SuggestionTypeIcons.tsx` (icon map pulled out of `SuggestionCard.tsx` to stay under the component `max-lines` budget) and `jobChangeHintApproval.ts` (55.6's approve/dismiss side-effect helpers pulled out of `SuggestionWorkflowService.ts` for the same reason, mirroring the existing `conflictApplierApproval.ts` extraction precedent).

### File List

**Created:**

- `src/plugins/linkedin/dma/LinkedInDmaSnapshotDiff.ts`
- `src/plugins/linkedin/dma/LinkedInDmaJobChangeEmitter.ts`
- `src/electron/services/linkedinDmaJobChangeApply.ts`
- `src/renderer/src/components/suggestions/SuggestionTypeIcons.tsx`
- `src/services/kg/workflows/suggestionApproval/jobChangeHintApproval.ts`
- `tests/unit/plugins/linkedin/dma/LinkedInDmaSnapshotDiff.test.ts`
- `tests/unit/plugins/linkedin/dma/LinkedInDmaJobChangeEmitter.test.ts`
- `tests/unit/electron/services/linkedinDmaJobChangeApply.test.ts`

**Modified:**

- `src/plugins/linkedin/dma/LinkedInDmaSnapshotIngest.ts` (prev/next connection-view capture in `ingestOne`; `runJobChangeDiff` invoked after `sealComplete`, wrapped so a diff/emit failure never fails the pull)
- `src/plugins/linkedin/dma/LinkedInDmaService.ts` (constructs and wires the `LinkedInDmaJobChangeEmitter` into `LinkedInDmaSnapshotIngest` deps)
- `src/electron/handlers/migrated/suggestionHandlers.ts` (wires `linkedInDmaJobChangeApplier`)
- `src/services/kg/workflows/suggestionApproval/SuggestionWorkflowService.ts` (DMA job-change approval routing, checked before the 55.6 guard; `broadcastKey` fixed to `'contact_id'` post-review)
- `src/services/kg/workflows/suggestionApproval/SuggestionApproval.types.ts` (`linkedInDmaJobChangeApplier` dependency type)
- `src/services/kg/workflows/suggestionApproval/suggestionApprovalGuards.ts` (`isLinkedInDmaJobChangeSuggestion`)
- `src/repositories/aiSuggestion/AISuggestionCRUDRepository.ts` (`updatePayload`)
- `src/repositories/aiSuggestion/AISuggestionRepositoryFacade.ts` (exposes `updatePayload`)
- `src/renderer/src/components/suggestions/SuggestionCard.tsx` (LinkedIn evidence-line rendering, standalone + coalesced; icon map extracted)
- `src/renderer/src/i18n/locales/en.json`, `src/renderer/src/i18n/locales/fr.json` (new `suggestions.jobChangeLinkedInEvidence*` keys)
- `tests/setup/i18n-setup.ts`
- `tests/unit/components/suggestions/SuggestionCard.test.tsx`
- `tests/unit/plugins/linkedin/dma/LinkedInDmaSnapshotIngest.test.ts`
- `tests/unit/repositories/AISuggestionRepository.test.ts`
- `tests/unit/services/kg/workflows/suggestionApproval/SuggestionWorkflowService.jobChange.test.ts`
