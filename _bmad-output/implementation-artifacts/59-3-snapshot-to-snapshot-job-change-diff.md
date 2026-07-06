# Story 59.3: Snapshot-to-Snapshot Job-Change Diff

Status: ready-for-dev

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

- [ ] **Task 1 — Snapshot pair selection (AC: 1, 6)**
  - [ ] 1.1 Add a reader that returns the latest two `complete` snapshots (Story 59.2's snapshot store) and the `linkedin_api` source records belonging to each (via the `snapshot_id` link established in 59.2). If fewer than two `complete` snapshots exist, return "baseline only" → no diff.
  - [ ] 1.2 Build per-snapshot connection maps keyed on `remote_id` for O(1) pairing.

- [ ] **Task 2 — Diff engine (AC: 2, 8)**
  - [ ] 2.1 Create `src/plugins/linkedin/dma/LinkedInDmaSnapshotDiff.ts` (commercial license header). Pure function `diffSnapshots(prev, next): JobChange[]` — no I/O, easily unit-tested.
  - [ ] 2.2 For connections in BOTH maps, compare normalized company + position; emit a `JobChange { remoteId, entityId, oldCompany, oldPosition, newCompany, newPosition, prevSnapshotDate, nextSnapshotDate }` on any delta. Reuse the matcher's company normalization (do not invent a second normalizer — MEMORY.md "Dup-matching normalizers must not route through validators").
  - [ ] 2.3 New-only and dropped-only connections produce no `JobChange` (AC2, AC8). Add explicit tests for both.

- [ ] **Task 3 — Event emission into the Review Inbox (AC: 3, 7)**
  - [ ] 3.1 Emit each `JobChange` as a pending review event via the existing suggestions/review-inbox write path (`src/repositories/aiSuggestion/*` → surfaced by `src/renderer/src/components/suggestions/SuggestionsInbox.tsx`). Carry the evidence payload (old → new, snapshot dates, `source: 'linkedin_dma'`).
  - [ ] 3.2 Determine the suggestion representation: the current `SuggestionType` union (`'contact' | 'company' | 'relationship' | 'email' | 'phone'`) has no `job_change`. Coordinate with Story 55.6 — reuse whatever type/shape 55.6 introduced for "possible job change" hints rather than adding a parallel one (Open Question 1). If 55.6 has not landed a type, add ONE shared job-change representation both 55.6 and 59.3 use.
  - [ ] 3.3 Idempotency: key events on `(entityId, source: 'linkedin_dma', target company/position)` (or a content hash) so re-diffing does not duplicate a pending/resolved event (AC7).

- [ ] **Task 4 — Accept → apply via existing machinery (AC: 4)**
  - [ ] 4.1 On accept, build the `applyProfileDiff` params (contact id, `applyCompany`/`applyJobTitle` deltas) and call the existing engine (`src/electron/services/linkedinTabDiff.ts:195`). Do NOT write `works_at` directly.
  - [ ] 4.2 Ensure the provenance observation stamps `source: 'linkedin_dma'` (the engine takes a `source` param — pass this literal). Verify `prior_value`/`new_value`/timestamp are recorded by the engine's existing path.
  - [ ] 4.3 Confirm the relation rotation (end old `works_at`, create new) is the engine's, not re-implemented.

- [ ] **Task 5 — Coalescing with 55.6 (AC: 5)**
  - [ ] 5.1 Before emitting, look up an existing pending 55.6 job-change hint for the same `entityId` (+ target company where known). If present, append the LinkedIn evidence line to it instead of creating a new item.
  - [ ] 5.2 Ensure dismissing the coalesced item writes a suppression compatible with 55.6's dismissal semantics (do not fork a second suppression store).

- [ ] **Task 6 — Trigger wiring (AC: 1)**
  - [ ] 6.1 Run the diff after a `complete` snapshot seals (59.2's run-completion hook) — a local, in-process call, not a new user action. Optionally expose a manual "re-diff" IPC for diagnostics (if added, update the contract snapshot + registration-count tests in the same PR).

- [ ] **Task 7 — Tests (AC: 1–8)**
  - [ ] 7.1 Unit (pure `diffSnapshots`): company change → event; position change → event; both change → one event; normalized non-change ("Acme, Inc." vs "Acme Inc") → no event; new connection → no event; dropped connection → no event; first-snapshot (empty prev) → no events.
  - [ ] 7.2 Unit: re-diff of the same pair emits no duplicate; re-diff after accept/dismiss does not resurrect (AC7).
  - [ ] 7.3 Unit: accept builds correct `applyProfileDiff` params and delegates (spy the engine — assert it's called with `source: 'linkedin_dma'`, not re-implemented).
  - [ ] 7.4 Unit: coalescing appends to an existing 55.6 hint for the same `entityId` rather than creating a second inbox item; standalone when no hint exists.
  - [ ] 7.5 Unit: dropped connection never ends/deletes a `works_at` relation (AC8). Native-module-free (mock db handle + repos); no `rebuild:node`.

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
- Story 55.6 (`_bmad-output/planning-artifacts/epics.md` § 55.6, line ~847) — the email-domain hint the events coalesce with; if 55.6's story spec exists in `_bmad-output/implementation-artifacts/`, read it for the suggestion type/shape.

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

- Epic: `_bmad-output/planning-artifacts/epics.md` § "Story 59.3: Snapshot-to-Snapshot Job-Change Diff" (lines ~1021–1034); FR-AR51 (line ~89).
- Coalescing sibling: `_bmad-output/planning-artifacts/epics.md` § "Story 55.6: Job-Change Hints from Email Domains" (line ~847); FR-AR31 (line ~83).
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

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
