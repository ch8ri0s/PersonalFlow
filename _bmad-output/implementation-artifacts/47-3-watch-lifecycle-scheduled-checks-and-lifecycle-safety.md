# Story 47.3: Watch Lifecycle, Scheduled Checks & Lifecycle Safety

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user who curated a watchlist,
I want the system to maintain detection for exactly those contacts on a battery-friendly schedule,
so that monitoring runs unattended, costs flow to the ledger, and standing consent never outlives its subject.

**Epic context:** Story 47.2 gave the user a local watchlist (intent). Story 47.3 makes **remote detection state follow that intent** and makes it safe: it reconciles remote watches against the watchlist, auto-removes a watch when its subject is soft-deleted or merged (consent never outlives its subject), polls for detection events on a battery-friendly schedule with each check priced into the ledger, suspends when paused/offline/at the spend cap, and — on disconnect — deletes ALL remote watches BEFORE the API key is removed. This is the story where standing remote state enters the system, so its correctness and safety guarantees are the load-bearing part of the epic.

**Audience:** Backend / main-process only. No renderer in this story except the cap-auto-pause user notification surface (a toast/notification; the pause/resume _controls_ and cost _display_ are Story 47.5). The detection mechanism is consumed only through the `JobChangeDetector` interface from Story 47.1.

**Hard prerequisites:** Story 47.1 (the `JobChangeDetector` interface + chosen implementation + `verifyRemoved`), Story 47.2 (the `vip_watchlist` table with its reserved `detection_handle` column + the consent-audit path), and Epic 60 Story 60.2 (the cost-ledger write chokepoint + spend-cap check). **`src/plugins/parallel/` and the ledger chokepoint must already exist** — verify before starting.

## Acceptance Criteria

1. **AC1 — Reconciliation makes remote state match the watchlist exactly.** When the watchlist changes (add/remove) or reconciliation runs on startup, remote detection state matches the watchlist exactly — exactly one detection per watched contact, none for unwatched contacts (FR-PE13). The `detection_handle` for each watched contact is persisted back into `vip_watchlist` so restarts do not re-create watches.

2. **AC2 — Write-ahead audit on every remote create/remove.** Each remote detection create and remove writes audit entries with write-ahead semantics: an **intent** entry BEFORE the network call and a **completion** entry AFTER (FR-PE5). Each records the transmitted field list (the NFR-PE1 whitelist). This mirrors Epic 60's outbound-call audit pattern.

3. **AC3 — A watched contact soft-deleted or merged auto-removes its detection.** When a watched contact is soft-deleted or merged away, its remote detection is auto-removed with an audit entry — standing consent never outlives its subject (FR-PE13). The watchlist row is removed too. This must be robust even though the entity `'deleted'` event is not currently emitted (see Dev Notes — this story closes that gap).

4. **AC4 — Scheduled checks on a bounded, battery-friendly cadence.** When the integration is connected and unpaused, a scheduler fires detection-event checks on a bounded frequency (NOT a tight loop) via a dedicated `setInterval`-based scheduler (there is no generic job-queue service — see Dev Notes) (FR-PE14, NFR-PE9). Checks pull events (desktop cannot receive webhooks).

5. **AC5 — Each check writes a ledger cost entry.** Every check writes a cost entry to the shared cost ledger through Epic 60's ledger chokepoint, tagged as monitoring (distinct from research) (FR-PE17).

6. **AC6 — Checks suspend while paused, offline, or at the spend cap.** No check fires (zero outbound calls) while monitoring is paused, the device is offline, or the monthly spend cap is reached. Reaching the cap **auto-pauses watches and notifies the user** (FR-PE18, NFR-PE4). The offline check reads `NetworkStatusService.isOnline()`; the cap check reads Epic 60's cap state atomically with the ledger write.

7. **AC7 — Disconnect deletes ALL remote detections BEFORE the key is removed.** When the user disconnects the integration, ALL remote detections are deleted (and `verifyRemoved`-confirmed) BEFORE the API key is removed from `ctx.secureStorage`, each with an audit entry — completing FR-PE4. Ordering is non-negotiable: if the key were removed first, the remote watches would be un-deletable.

8. **AC8 — Deletion failure is surfaced, never silently dropped.** If a remote deletion fails (network error, API error), it is surfaced to the user with retry guidance rather than silently dropped, and no partial/inconsistent state is left in the KG (NFR-PE5). The watchlist row / handle is only cleared once removal is confirmed.

9. **AC9 — Suspended checks leave no trace and cost nothing.** A check skipped due to pause/offline/cap makes zero outbound calls and writes zero ledger cost. (The offline case is silently skipped; the cap case notifies — per AC6.)

## Tasks / Subtasks

- [ ] **Task 1 — Reconciliation service** (AC: 1, 2)
  - [ ] 1.1 Add a reconciliation routine (plugin-owned, e.g. `src/plugins/parallel/detection/WatchReconciler.ts`) that reads `vip_watchlist`, compares against known `detection_handle`s, and: creates a detection for any watched contact lacking a handle, removes any remote detection whose contact is no longer watched. Persist the returned `DetectionHandle` into `vip_watchlist.detection_handle`.
  - [ ] 1.2 Wrap each create/remove in write-ahead audit: `logEvent('<intent type>', …)` before the call, `logEvent('<completion type>', …)` after, each recording the whitelisted transmitted fields. Reuse Epic 60's outbound-call audit helper if one exists; do not invent a second audit path. (`AuditEventType` currently has no dedicated outbound type — coordinate with Epic 60 on whether to add one or reuse `'sync'`/`'data_access'`; see Open Questions.)
  - [ ] 1.3 Run reconciliation on: watchlist mutation (called from Story 47.2's add/remove service) and on plugin `onLoad`/startup (to heal drift after a crash).
  - [ ] 1.4 Idempotency-seal the reconciler: persist the handle BEFORE marking a contact "reconciled" so a crash mid-flight does not create a duplicate remote watch on the next run (see MEMORY: `feedback_backfill-idempotency-seal`).

- [ ] **Task 2 — Lifecycle safety (auto-remove on delete/merge)** (AC: 3)
  - [ ] 2.1 **Close the entity-event gap.** Today `EntityEventType` declares `'deleted'` but `EntityServiceFacade` NEVER emits it, and merge emits nothing (only `'created'`/`'updated'` are emitted). Choose ONE robust approach and implement it:
    - **(a) Emit + subscribe (preferred):** make `EntityServiceFacade.deleteEntity` `emitAsync('deleted', …)` after commit, and have `EntityMergeService.softDeleteDuplicates` emit a delete/merge event for each losing entity; then subscribe in the plugin via `entityService.onEntityEvent('deleted', handler)` to auto-remove the watch. **Run `gitnexus_impact` on `EntityServiceFacade.deleteEntity` and `softDeleteDuplicates` first and report the blast radius** — the only current subscriber (`EntityEmbeddingService`) listens to `created`/`updated` only, so a new `deleted` emission is low-risk, but confirm.
    - **(b) Reconciliation sweep (safety net, do this regardless):** on each scheduled tick and on startup, drop watchlist rows whose entity is now `is_current = 0` or whose id is a merge loser, auto-removing the remote detection. This guarantees safety even if an event is missed.
  - [ ] 2.2 Prefer implementing **both** — event-driven for promptness, sweep for guaranteed eventual consistency. Each auto-removal writes an audit entry (AC3).
  - [ ] 2.3 On merge, the SURVIVING contact keeps its watch (do not orphan it); only the loser's handle is removed. Handle the case where both merged contacts were watched (collapse to one detection for the survivor).

- [ ] **Task 3 — The scheduled check (scheduler)** (AC: 4, 5, 6, 9)
  - [ ] 3.1 Create `src/plugins/parallel/detection/VipJobChangeMonitorScheduler.ts` modeled EXACTLY on `src/plugins/calendar/services/CalendarAutoSyncScheduler.ts`: a class holding one `setInterval`, idempotent `start()`/`stop()`/`isRunning()`, a `poll_ms` constructor option, `start()` gated on an enabled setting + connected + (new) not-paused/not-offline, and a `tick()` that self-stops or skips when preconditions fail and never throws. There is **NO generic `JobSchedulerService` and no SQLite job-queue table** — do not look for one; build this scheduler.
  - [ ] 3.2 Choose a battery-friendly default `poll_ms` (job changes move on the scale of weeks — a multi-hour cadence, e.g. 6h/12h/24h, is appropriate; Calendar uses 15 min, Apple 5 min — go MUCH slower). Make it a named constant.
  - [ ] 3.3 `tick()` sequence: (1) if paused → return; (2) if `!NetworkStatusService.isOnline()` → silently skip (AC9); (3) if at spend cap → skip + trigger cap-auto-pause (AC6); (4) else call `detector.checkForEvents(handles)` for watched contacts and hand any `DetectionEvent[]` to the ingest seam that Story 47.4 consumes; (5) write ONE monitoring ledger cost entry for the check through Epic 60's chokepoint.
  - [ ] 3.4 Register a `'vip_monitor_check'` Activity Center run around each tick (the card/visibility is Story 47.5, but registering here is fine — or defer entirely to 47.5; keep the seam). If you register here, add `'vip_monitor_check'` to the `WorkflowType` union + `WORKFLOW_NOTIFICATION_TIERS` (compile-enforced) — otherwise leave it to 47.5. Pick one and note it.
  - [ ] 3.5 Start the scheduler from the Parallel plugin's `onLoad`/activate (mirror `calendar/index.ts` starting `CalendarAutoSyncScheduler`); stop it in `onUnload`.

- [ ] **Task 4 — Spend-cap auto-pause + notification** (AC: 6)
  - [ ] 4.1 When a tick detects the cap is reached (via Epic 60's atomic cap+ledger check), set the global monitoring pause flag (a setting, e.g. `parallel.monitoring.paused = true`) and emit a user notification. The notification links to the Parallel settings section (the deep-link target is finalized in Story 47.5 — expose the notification here).
  - [ ] 4.2 Use `react-hot-toast` (persistent tier) or the Activity Center persistent-card mechanism for the notice — there is no pre-built "cap reached" notification, so this is net-new. Keep the string i18n.

- [ ] **Task 5 — Disconnect teardown (ordering-critical)** (AC: 7, 8)
  - [ ] 5.1 Extend the Parallel plugin's disconnect path (Epic 60 Story 60.1 defined disconnect = remove key + halt calls; this story COMPLETES it) so that BEFORE `ctx.secureStorage.deletePassword(...)` removes the key, it deletes ALL remote detections and `verifyRemoved`-confirms each, writing an audit entry per deletion.
  - [ ] 5.2 If any deletion fails, do NOT remove the key and do NOT clear the watchlist for the failed entries; surface a user-readable error with retry guidance (AC8). Only proceed to key removal once all detections are confirmed gone.
  - [ ] 5.3 Clear `vip_watchlist.detection_handle` (and/or rows) only after confirmed removal.

- [ ] **Task 6 — Tests** (AC: 1–9)
  - [ ] 6.1 Reconciler unit tests (mocked detector): creates missing, removes orphaned, persists handle, idempotent across a simulated mid-flight crash (no duplicate watch), write-ahead audit intent+completion pair per op.
  - [ ] 6.2 Lifecycle tests: soft-delete auto-removes watch (via both event path and sweep path); merge removes loser's watch and keeps survivor's; both-watched merge collapses to one.
  - [ ] 6.3 Scheduler tests (fake timers): tick skips when paused / offline / at cap (zero detector calls, zero ledger writes); tick calls detector + writes exactly one ledger entry when clear; `start()` no-ops when disabled/disconnected; `stop()` clears the interval.
  - [ ] 6.4 Cap tests: at-cap tick sets the pause flag + fires the notification once.
  - [ ] 6.5 Disconnect tests: detections deleted BEFORE key removal (assert call order); a delete failure aborts key removal and surfaces an error; success clears handles.
  - [ ] 6.6 If Task 2(a) edits `EntityServiceFacade`/`EntityMergeService`: run `gitnexus_detect_changes()` before committing and confirm only expected symbols/flows changed.

## Dev Notes

### The three hard guarantees this story owns

1. **Consent never outlives its subject** (AC3) — delete/merge must remove the watch. The trap: the entity `'deleted'` event is declared but never emitted. Do not assume you can just subscribe.
2. **Disconnect ordering** (AC7) — remote watches deleted BEFORE the key is removed. Reverse that and you strand un-deletable remote state.
3. **Zero cost/traffic while suspended** (AC6/AC9) — paused/offline/at-cap ticks must be provably silent.

### No generic scheduler exists — build a `setInterval` scheduler

There is **no `JobSchedulerService`, no recurring-job queue, and no `jobs`/`schedule` SQLite table** in this repo, despite the epic/architecture prose referencing a "SQLite-backed job queue." (`architecture.md`'s "Job Queue Schema" table was never built.) The real pattern is a per-integration in-memory `setInterval` scheduler. The canonical template is `src/plugins/calendar/services/CalendarAutoSyncScheduler.ts` (verbatim shape: `poll_interval: ReturnType<typeof setInterval> | null`, `start()` guards on an enabled setting + `isConnected()`, `tick()` re-checks and self-stops on revocation and swallows errors, `stop()` clears the interval). `AppleContactsAutoSyncScheduler.ts` is a second example. Mirror this. Add the new gates (paused, offline via `NetworkStatusService.isOnline()`, cap). No shared frequency limiter exists — implement your own bounded cadence via `poll_ms`.

- `NetworkStatusService` (`src/services/NetworkStatusService.ts`): `isOnline(): boolean`, `onStatusChange(cb): () => void`. Use `isOnline()` at the top of `tick()`.
- Settings: `SettingsServiceFacade.getSetting(key, userId?)` / `setSetting(options)` (`src/services/kg/settings/SettingsServiceFacade.ts:112/119`). Gate the scheduler on `parallel.monitoring.enabled` and read/write `parallel.monitoring.paused`.

### The entity-event gap (critical for AC3)

`EntityEventType` (`src/services/kg/EntityService.types.ts:97`) = `'created' | 'updated' | 'deleted'`, but in `src/services/kg/EntityServiceFacade.ts` only `emitAsync('created', …)` (~L159) and `emitAsync('updated', …)` (~L260) fire — **`'deleted'` is never emitted**, and `EntityMergeService.softDeleteDuplicates` (~L615, calling `deleteEntity` on losers) emits nothing. So you cannot simply subscribe to a delete event today.

- Preferred: emit `'deleted'` from `deleteEntity` (after commit, matching the created/updated pattern) and emit a delete/merge event for merge losers, then subscribe via `EntityServiceFacade.onEntityEvent('deleted', handler)`. **This edits a core service — run `gitnexus_impact` on `deleteEntity` and `softDeleteDuplicates`, report the blast radius, and warn if HIGH/CRITICAL before proceeding** (per CLAUDE.md GitNexus rules). The only current `onEntityEvent` subscriber is `EntityEmbeddingService` (created/updated only), so a new emission is expected to be low-risk — confirm, don't assume.
- Always also implement the reconciliation sweep (belt-and-suspenders): a watchlist entity now `is_current = 0` or a merge loser gets its watch auto-removed on the next tick/startup. This guarantees safety even if the event approach misses an edge case.

### Merge specifics

Merge is `EntityMergeService.mergeEntities` / `mergeWithFieldSelections`; losers are soft-deleted via `softDeleteDuplicates` → `deleteEntity`. There is no `'merged'` event type. Decide (Open Question) whether to add one or treat merge-loser removal purely via the sweep + delete emission.

### Write-ahead audit + ledger

- Audit: `AuditLogService.logEvent(eventType, description, { integration: 'parallel', metadata_json })`. Intent before the call, completion after (FR-PE5). `'consent_change'` exists; there is no dedicated outbound-call event type yet — coordinate with Epic 60 (reuse `'sync'`/`'data_access'` or add a member). `auditLogService` on the context is nullable — guard it.
- Ledger: write through Epic 60 Story 60.2's ledger chokepoint (snake_case row: timestamp, action_type, processor, cost_usd, entity_id). Tag monitoring checks distinctly from research so Story 47.5 can display them separately. The cap check + ledger write are atomic in one SQLite transaction (Story 60.2 guarantee) — reuse it; do not re-implement cap logic.

### Previous Story Intelligence

- **47.1:** `JobChangeDetector` interface with `createDetection`/`removeDetection`/`checkForEvents`/`verifyRemoved`; the chosen implementation and per-watch cost model in ADR-015; `verifyRemoved` is what makes AC7's "confirmed deletion before key removal" possible. Consume ONLY through the interface — never reference a mechanism specific here.
- **47.2:** `vip_watchlist` table with `entity_id` PK, `paused` (default 0), and the reserved `detection_handle` column this story now populates; the consent-audit path on add/remove (reuse it — do not add a second consent path); the watchlist service is the caller that triggers reconciliation on mutation.

### What this story does NOT do

- ❌ No pause/resume UI controls, no cost DISPLAY, no Activity Center card rendering (Story 47.5 — though the `vip_monitor_check` activity registration seam may be created here).
- ❌ No `job_change` suggestion creation, no career-history writes (Story 47.4 consumes the `DetectionEvent[]` this scheduler produces).
- ❌ No changes to the watchlist toggle UI (Story 47.2).

### Project Structure Notes

Files to CREATE:

- `src/plugins/parallel/detection/WatchReconciler.ts`
- `src/plugins/parallel/detection/VipJobChangeMonitorScheduler.ts`
- Tests for reconciler, lifecycle safety, scheduler, cap, disconnect

Files to UPDATE:

- Parallel plugin `index.ts` (start/stop scheduler; run reconciliation on load; complete the disconnect teardown)
- Story 47.2's watchlist service (call reconciliation on mutation)
- Possibly `src/services/kg/EntityServiceFacade.ts` (emit `'deleted'`) + `src/services/kg/workflows/EntityMergeService.ts` (emit merge/delete for losers) — **impact-analyzed first**
- Possibly `src/services/kg/orchestration/ActivityRegistry.types.ts` (add `'vip_monitor_check'` to `WorkflowType` + `WORKFLOW_NOTIFICATION_TIERS`) if registering the activity here

### References

- Epic file: `epic-47-job-change-monitoring.md` § "Story 47.3"; NFR-PE4/PE5/PE9 (`epic-60-parallel-contact-research.md`), FR-PE4/PE13/PE14/PE17/PE18
- Scheduler template: `src/plugins/calendar/services/CalendarAutoSyncScheduler.ts` (and `src/plugins/apple-contacts/services/AppleContactsAutoSyncScheduler.ts`)
- Network: `src/services/NetworkStatusService.ts`
- Settings: `src/services/kg/settings/SettingsServiceFacade.ts:112/119`
- Entity events: `src/services/kg/EntityService.types.ts:97`, `src/services/kg/EntityServiceFacade.ts` (created/updated emit sites), `onEntityEvent` on `EntityService`
- Merge: `src/services/kg/workflows/EntityMergeService.ts` (`softDeleteDuplicates` ~L615)
- Audit: `src/services/kg/privacy/AuditLogService.ts:88`
- Ledger + cap: Epic 60 Story 60.2 chokepoint
- Previous stories: `47-1-detection-mechanism-validation-spike.md`, `47-2-curate-the-vip-watchlist.md`
- MEMORY: `feedback_backfill-idempotency-seal`, `feedback_undo-flips-is-current`, `feedback_e2e-switches-native-modules`, GitNexus impact-analysis rule (CLAUDE.md)

## Open Questions for Architect (resolve before merging)

1. **Entity delete/merge signal — event emission vs sweep-only.** Approve editing `EntityServiceFacade.deleteEntity` to emit `'deleted'` (+ merge-loser emission), or restrict this story to the reconciliation sweep to avoid touching a core service? The story implements the sweep regardless; the event path needs sign-off after impact analysis.
2. **Outbound-call audit event type.** Reuse `'sync'`/`'data_access'`, or add a dedicated `AuditEventType` member for Parallel outbound calls? Should match whatever Epic 60 Story 60.3 chose for research calls.
3. **Default check cadence (`poll_ms`).** 6h / 12h / 24h? This also drives Story 47.2's cost-delta display. Pick one and make it the shared constant.
4. **Activity registration location.** Register the `'vip_monitor_check'` activity here (around each tick) or entirely in Story 47.5? Either is fine — decide so the `WorkflowType` union edit lands in exactly one story.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
