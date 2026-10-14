# Story 59.4: Cadence + Consent Lifecycle

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user with a connected LinkedIn DMA account,
I want snapshots pulled on a sensible schedule with my consent respected,
so that freshness is automatic and never outlives my permission.

**Epic context:** The closing story of Epic 59. Story 59.1 shipped consent+gate; 59.2 the on-demand pull into atomic `linkedin_api` snapshots; 59.3 the local snapshot-to-snapshot job-change diff into the Review Inbox. **Story 59.4 makes it automatic and self-policing**: a configurable-cadence scheduler pulls snapshots (default within 14–30 days), pausable via the standard connector controls; an approaching consent expiry (≤1 year) surfaces a re-consent prompt; an expired consent pauses pulls and never errors silently; and a revoked consent (detected via API auth failure) stops pulls immediately and marks the connector state honestly. FR-AR51.

**Audience:** Backend (scheduler + lifecycle) with a thin reuse of the existing connector controls + Settings status surface for pause/resume and the re-consent prompt. No new page.

**The lifecycle contract (non-negotiable, ties the whole epic together):**

- **Pulls never run past permission.** Expired/revoked/paused consent → no pull, no silent error, honest state.
- **Approaching expiry is surfaced ahead of time**, not at the moment it breaks (guided re-consent from 59.1).
- **Cadence is O(schedule), not O(spam).** Default 14–30 days; user-configurable; pausable; and it reuses the calendar auto-sync scheduler pattern rather than inventing a new timer abstraction.

## Acceptance Criteria

1. **AC1 — Configurable-cadence scheduler pulls snapshots.** A scheduler triggers a Story 59.2 pull on a configurable cadence with a default within 14–30 days (a single default constant; user-adjustable via a setting). The scheduler mirrors `CalendarAutoSyncScheduler` (`src/plugins/calendar/services/CalendarAutoSyncScheduler.ts`): a `setInterval`-backed poll that checks "is it time for the next pull?" against the last successful snapshot's `pulled_at` (from 59.2's snapshot store) — NOT a naive "fire every N ms from process start" (so app restarts don't reset the clock or double-pull). (FR-AR51)

2. **AC2 — Pausable per the standard connector controls.** The DMA connector exposes pause/resume through the same connector-control surface every other connector uses (start/stop/enable/disable, mirroring the calendar scheduler's `enable()`/`disable()`/`isRunning()`). Paused → the interval is cleared and no pull runs until resumed. Pause state persists across app restarts (a setting, like the calendar auto-sync-enabled flag).

3. **AC3 — Scheduler self-gates on connection + consent + geo.** On each tick (and on start), the scheduler pulls ONLY when: the DMA connector is connected, `getDmaConsent()` (59.1) reports `granted` and not expired, and geo-eligibility holds. Any failing gate → skip this tick silently (logged, not errored), exactly like the calendar scheduler's `isConnected()` pre-check. It never throws to the user for a gate miss.

4. **AC4 — Approaching consent expiry surfaces a re-consent prompt.** When the DMA consent's `expires_at` (59.1) is within the configurable warning window (default 30 days), the scheduler/lifecycle surfaces the guided re-consent action (59.1 AC4) via a user-visible prompt on the connector/Settings surface (and/or a Review-Inbox-style notification where appropriate). The prompt appears ahead of expiry, once approaching — not repeatedly spammed each tick (de-dupe the prompt).

5. **AC5 — Expired consent pauses pulls and never errors silently.** When `expires_at` has passed, the scheduler stops pulling and the connector reports an honest `consent expired` state (distinct from `disconnected` and from `error`). No pull is attempted; no silent failure; the remedy (re-consent) is surfaced. Resuming requires successful re-consent (which refreshes `expires_at` per 59.1 AC3).

6. **AC6 — Revocation (detected via API auth failure) stops pulls immediately and marks state honestly.** If a pull's API call returns an auth failure indicating the user revoked consent on LinkedIn's side (401/403 / DMA-specific revocation signal per the spike doc), the scheduler stops pulling immediately, marks the DMA connector state honestly (`consent revoked` / requires re-consent), and updates the `Consent` entity to reflect the revocation (mirror 59.1's `revokeConsent` path). It does NOT retry-loop against a revoked grant, and it does NOT delete source records automatically (deletion remains the user-offered action from 59.1 AC6). (FR-AR51 "consent … never outlives permission")

7. **AC7 — No overlapping/duplicate pulls.** The scheduler never starts a pull while one is `in_progress` (single-flight): a tick that fires during an active pull is a no-op. This preserves 59.2's atomic-snapshot invariant (no concurrent runs racing the seal).

8. **AC8 — Audit continuity.** Scheduled pulls write the same audit record as on-demand pulls (59.2 AC7) plus the trigger reason (`scheduled` vs `manual`), and lifecycle transitions (paused, expiry-warned, expired, revoked) are recorded so the diagnostics/connector panel tells an honest story. No new snapshot semantics — 59.4 only _triggers_ 59.2's pull and _reacts_ to its outcome.

## Tasks / Subtasks

- [x] **Task 1 — DMA snapshot scheduler (AC: 1, 2, 7)**
  - [x] 1.1 Create `src/plugins/linkedin/dma/LinkedInDmaSnapshotScheduler.ts` (commercial license header), structurally mirroring `CalendarAutoSyncScheduler`: `start()`/`stop()`/`isRunning()`/`enable()`/`disable()`, a `poll_interval` + `poll_ms`, and a `tick()` that decides whether to pull.
  - [x] 1.2 Cadence decision: `tick()` reads the last `complete` snapshot's `pulled_at` (59.2 store) and pulls only if `now - pulled_at >= cadence`. Default cadence within 14–30 days from a single config constant; user-adjustable via a setting (persist like calendar auto-sync). This makes the schedule survive restarts (no fire-from-process-start drift).
  - [x] 1.3 Single-flight guard (AC7): a module-level "pull in progress" flag (or check for an `in_progress` snapshot from 59.2) makes a tick during an active pull a no-op.
  - [x] 1.4 Pause/resume via `enable()`/`disable()`; persist the enabled flag as a setting so pause survives restart.

- [x] **Task 2 — Self-gating (AC: 3)**
  - [x] 2.1 On `start()` and each `tick()`, check connected + `getDmaConsent()` granted/not-expired + geo-eligible (59.1 helpers). Any failing gate → skip silently (log at info), never throw. Mirror the calendar scheduler's `isConnected()` pre-check + "not connected, not starting" logging.

- [x] **Task 3 — Consent-expiry warning + re-consent prompt (AC: 4, 5)**
  - [x] 3.1 Add a warning-window check (default 30 days, configurable) against `expires_at`. When approaching, surface the guided re-consent action (59.1 AC4) once — de-dupe so it's not re-emitted every tick (track "last warned at" / a warned flag reset on re-consent).
  - [x] 3.2 When `expires_at` has passed, transition the DMA connector to an explicit `consent expired` state, stop pulling, and surface re-consent as the remedy. Resuming pulls requires a successful re-consent that refreshes `expires_at`.

- [x] **Task 4 — Revocation detection (AC: 6)**
  - [x] 4.1 In the pull path (59.2 client), classify auth failures: a 401/403 / DMA revocation signal (per the spike doc) → propagate a typed "consent revoked" outcome (distinguish from transient network/quota errors, which 59.2 already backs off on).
  - [x] 4.2 On a revoked outcome: stop the scheduler immediately, mark the connector state honestly, update the `Consent` entity (reuse 59.1's `revokeConsent` pattern), and do NOT auto-delete source records (user-offered per 59.1 AC6). Do not retry-loop against a revoked grant.

- [x] **Task 5 — Lifecycle state + audit surface (AC: 5, 6, 8)**
  - [x] 5.1 Model the DMA connector's distinct states honestly: `disconnected`, `connected`, `paused`, `consent_expiring`, `consent_expired`, `consent_revoked`, `error` — each mapped to an honest user-facing status (i18n keys). Do not collapse expired/revoked into a generic `error`.
  - [x] 5.2 Record scheduled-pull audits with `trigger: 'scheduled'` and lifecycle transitions (paused/warned/expired/revoked) in 59.2's audit store so the diagnostics/connector panel is truthful.
  - [x] 5.3 Wire pause/resume/re-consent controls into the existing connector-settings surface (reuse; add i18n keys). If a new IPC channel is added for pause/resume, update the contract-integrity snapshot + registration-count tests in the same PR.

- [x] **Task 6 — Lifecycle wiring (AC: 1–8)**
  - [x] 6.1 Start the scheduler when the DMA connector loads/connects (mirror where the calendar plugin starts its scheduler — `src/plugins/calendar/index.ts`); stop it on plugin unload / DMA disconnect (symmetry with 59.1's disconnect).
  - [x] 6.2 On a successful scheduled pull, let 59.3's diff run (59.3 already hooks the snapshot-seal); 59.4 does not re-implement the diff.

- [x] **Task 7 — Tests (AC: 1–8)**
  - [x] 7.1 Unit: `tick()` pulls when `now - lastPulledAt >= cadence`, skips when within cadence; uses last-snapshot time, not process-start (fake timers + a mocked snapshot store).
  - [x] 7.2 Unit: pause clears the interval and blocks pulls; resume restores; enabled flag persists via the settings mock. Mirror `CalendarAutoSyncScheduler` tests.
  - [x] 7.3 Unit: gate misses (disconnected / consent expired / geo-ineligible) skip the tick silently, no throw (AC3).
  - [x] 7.4 Unit: single-flight — a tick during an `in_progress` pull is a no-op (AC7).
  - [x] 7.5 Unit: approaching expiry surfaces the re-consent prompt once (de-duped); expired consent transitions to `consent_expired` and stops pulling (AC4/AC5).
  - [x] 7.6 Unit: a 401/403 revocation outcome stops the scheduler, marks `consent_revoked`, updates the Consent entity, and does not auto-delete source records or retry-loop (AC6). Transient network error does NOT trigger revocation (classified as retriable). Native-module-free (mock db handle, settings, keychain, `fetch`); fake timers for the interval.

## Dev Notes

### Previous Story Intelligence (from 59.1 / 59.2 / 59.3 — read `59-3-snapshot-to-snapshot-job-change-diff.md`)

- **Consent read helper is the source of truth.** 59.1 added `getDmaConsent()` → `{ granted, granted_at, expires_at }`, with `expires_at = min(linkedInLifetime, granted_at + 365d)` and `consent_type: 'linkedin_dma'`. 59.4's expiry/warning/expired logic reads this — do not re-derive expiry or invent a second consent store.
- **Re-consent flow exists.** 59.1 AC4 shipped a guided re-consent action that re-runs OAuth and refreshes `expires_at`. 59.4 _triggers_ it (approaching/expired); it does not re-build it.
- **Disconnect + revoke pattern exists.** 59.1 established keychain-token deletion + `revokeConsent()` (Consent entity `granted: false`, `revoked_at`) + user-offered source-record deletion. 59.4's revocation path (AC6) reuses `revokeConsent()` and keeps deletion user-offered — never automatic.
- **Snapshots are atomic + status-tracked; pull is single-run.** 59.2's snapshot store has `pulled_at` and an `in_progress`/`complete`/`failed` lifecycle with a last-write seal. 59.4 reads `pulled_at` for cadence and the `in_progress` state for single-flight. Never bypass 59.2's pull to write snapshots directly.
- **59.2's pull already gates on connection/consent/geo and returns typed reasons (no throw).** 59.4's scheduler leans on that — a scheduled trigger that hits a gate gets a clean "cannot pull: reason", which 59.4 turns into a silent-skip / honest-state transition.
- **59.3's diff auto-runs on snapshot seal.** 59.4 does not call the diff; a successful scheduled pull seals a `complete` snapshot, which 59.3 already reacts to.
- **`source: 'linkedin_dma'` provenance is consistent across the epic.** No change here.

### Reuse the calendar scheduler pattern — do NOT invent a new timer abstraction

`src/plugins/calendar/services/CalendarAutoSyncScheduler.ts` is the exact shape to mirror:

- `poll_interval: ReturnType<typeof setInterval> | null`, `poll_ms` (calendar default 900_000); `start()` early-returns if already running, checks an enabled setting, checks `isConnected()`, then `setInterval(() => void this.tick(), poll_ms)`.
- `stop()` clears the interval; `isRunning()` returns `poll_interval !== null`; `enable()`→`start()`, `disable()`→`stop()`.
- Injected `deps` (a `syncTrigger` with `syncAll()`/`isConnected()`, and a `settingsService`) — testable with fake timers and mocked deps, no native modules.

The DMA scheduler differs only in: its `tick()` is cadence-aware (days, not "every poll"), it gates on consent+geo (not just connected), and it handles the expiry/revocation lifecycle. Keep the poll frequency short (e.g. hourly) but the _cadence_ long (14–30 days) — the poll decides "is it time yet?" against `pulled_at`; it does not itself equal the cadence. This is the restart-safe design (AC1).

### Honest state, never silent errors — the epic's throughline

Project rule and FR-AR51: consent must never outlive permission, and failures must be honest. 59.4 is where this becomes visible:

- Distinct connector states (`paused` / `consent_expiring` / `consent_expired` / `consent_revoked`) mapped to distinct, truthful user copy — never a generic "error."
- A gate miss is a silent _skip_ (logged), not an error toast.
- A revocation is an immediate _stop_ + honest state, not a retry storm.
- The re-consent prompt appears _ahead_ of expiry, de-duped.

### Files to READ before writing (current state)

- `src/plugins/calendar/services/CalendarAutoSyncScheduler.ts` — THE scheduler pattern to mirror (structure, gating, testability).
- `src/plugins/calendar/index.ts` — where/how a plugin starts/stops its scheduler on load/unload (mirror for DMA start/stop symmetry).
- `_bmad-output/implementation-artifacts/59-1-validation-spike-and-consent-flow.md` — `getDmaConsent()`, re-consent flow, `revokeConsent()`, DMA connector states, geo-gate helper.
- `_bmad-output/implementation-artifacts/59-2-connections-snapshot-into-source-records.md` — snapshot `pulled_at`/`in_progress` lifecycle, the pull trigger + typed gate reasons, the audit store, quota-vs-auth error classification (extend it for revocation).
- `src/services/kg/integrations/connectors/types.ts` — `AuthState`/`ConnectorMetadata` for honest state modeling.
- `src/plugins/linkedin/dma/` — the 59.1/59.2/59.3 DMA subfolder the scheduler joins.

### Do NOT touch / do NOT reinvent

- ❌ No new timer/scheduler abstraction — mirror `CalendarAutoSyncScheduler`.
- ❌ No second consent/expiry computation — read `getDmaConsent()` (59.1).
- ❌ No direct snapshot writes — trigger 59.2's pull.
- ❌ No re-implemented diff — 59.3 runs on seal.
- ❌ No auto-deletion of source records on revocation (user-offered only, 59.1 AC6).
- ❌ No retry-loop against a revoked grant; no wall-clock conflict logic (cadence uses `pulled_at` interval math, which is scheduling, not sync-conflict resolution).
- ❌ No collapsing expired/revoked into a generic `error` state.

### Naming conventions

Backend snake_case for settings keys and DB/audit fields (`dma_cadence_days`, `dma_auto_sync_enabled`, `pulled_at`, `trigger`, `consent_expired`, `consent_revoked`); camelCase for TS scheduler methods/fields (`pollInterval`/`poll_ms` may follow the calendar scheduler's existing snake-ish field style for consistency — match the file you mirror). All user-facing status/prompt copy via i18n keys.

### Testing strategy

Mirror the calendar scheduler's test approach: fake timers + injected mocked deps (settings, snapshot store, pull trigger, consent reader), fully native-module-free. Pin the lifecycle truth table: within-cadence skip; due-cadence pull; paused no-op; gate-miss silent skip; single-flight no-op; approaching-expiry one prompt; expired stop; revoked immediate stop + honest state + no auto-delete + no retry; transient error ≠ revocation. Fake-timer determinism is essential — no real waits.

### Project Structure Notes

Files to CREATE:

- `src/plugins/linkedin/dma/LinkedInDmaSnapshotScheduler.ts` (cadence + lifecycle)
- Tests under `tests/` mirroring the above (fake-timer scheduler tests + lifecycle tests).

Files to UPDATE:

- `src/plugins/linkedin/index.ts` (or the DMA connector's load path) — start/stop the scheduler on connect/disconnect (symmetry with 59.1's disconnect).
- `src/plugins/linkedin/dma/` pull path (59.2) — add revocation classification to the auth-error handling; add `trigger: 'scheduled'` to the audit write.
- Connector-settings renderer surface — pause/resume control + cadence setting + re-consent prompt (reuse existing connector controls; add i18n keys). New IPC channel (if any) → update contract snapshot + registration-count tests in the same PR.
- Settings keys for `dma_auto_sync_enabled` + `dma_cadence_days` + warning-window.

NO change to the calendar scheduler (mirror only); no change to the extension capture path.

### References

- Epic: `_bmad-output/planning-artifacts/epics/epic-59-linkedin-dma-connector.md` § "Story 59.4: Cadence + Consent Lifecycle" (lines ~1036–1048); FR-AR51 (line ~89); FR76 "configurable cadence … Consent lasts ≤1 year, is revocable" (prd.md line ~833).
- Scheduler precedent: `src/plugins/calendar/services/CalendarAutoSyncScheduler.ts`; `src/plugins/calendar/index.ts` (start/stop wiring).
- Upstream: `_bmad-output/implementation-artifacts/59-1-validation-spike-and-consent-flow.md` (consent read/expiry/re-consent/revoke, connector states, geo-gate); `59-2-connections-snapshot-into-source-records.md` (pull trigger, snapshot `pulled_at`/`in_progress`, audit, error classification); `59-3-snapshot-to-snapshot-job-change-diff.md` (diff auto-runs on seal).
- Project context: `_bmad-output/project-context.md` → NFR-AR3 "sync operations idempotent under replay; no wall-clock comparisons decide conflicts"; "no contact data leaves the machine without explicit consent … opt-in and clearly labeled"; deletion is a deliberate event.
- MEMORY.md → "Single-flight test by holding the fetch open" (single-flight testing), "Window-scoped singleton: detach not destroy" (scheduler lifecycle on unmount/unload), "Integration skip-vs-error distinction" (gate-miss = skip, not error), "External reset during long sessions" (consent can flip mid-session — re-check each tick).

## Open Questions for Architect (resolve before/while implementing)

1. **Cadence default within 14–30 days — pick the number.** FR-AR51 gives a range; choose the single default (e.g. 21 days) and the poll frequency (e.g. hourly) that decides "is it due?" Balance freshness vs. quota (from the spike's quota findings) and vs. Review-Inbox noise (59.3 emits on each new snapshot's diff).
2. **Revocation signal specificity.** Which exact HTTP status / DMA response distinguishes user-revoked consent (stop immediately) from a transient auth blip (retry/backoff)? Pull the answer from the 59.1 spike doc; if ambiguous, treat only an explicit revocation signal as AC6-revocation and everything else as retriable.
3. **Re-consent prompt channel.** Settings status line only, or also a Review-Inbox / notification entry? De-dupe strategy (warned-flag reset on re-consent) either way.
4. **Warning window.** Default 30 days before expiry for the re-consent prompt — configurable? Confirm it's shorter than the cadence so a user isn't prompted before a single pull has even run.

## Dev Agent Record

### Agent Model Used

claude-sonnet-5, via an orchestrated implementation subagent.

### Debug Log References

- `npm run typecheck` — clean (main + renderer projects).
- `npm run lint` — clean (0 errors, 0 warnings) after two ESLint-driven extractions (see Completion Notes).
- `npm run check:components` — clean; `useLinkedInDmaStatus` was refactored to stay under the per-function line budget.
- `npm run check:repo-coverage` — 22/22 repositories covered (incl. the new `LinkedInDmaLifecycleEventRepository`).
- `tests/unit/architecture/ipc-contract-integrity.test.ts` snapshot updated (`-u`) to include the two new `linkedin:dmaSetAutoSync`/`linkedin:dmaSetCadence` channels — the diff also surfaced that the five pre-existing DMA channels (59.1/59.2) were never in that snapshot; fixed as a side effect of the required update.
- `npm run check:circular` and `node scripts/validate-ipc-contracts.cjs` both show pre-existing, unrelated failures (confirmed via `git stash` before/after comparison) — left untouched, out of this story's scope.
- Full targeted test run: `tests/unit/plugins/linkedin/dma/**`, `tests/unit/repositories/LinkedInDmaSnapshotRepository.test.ts`, `tests/unit/repositories/LinkedInDmaLifecycleEventRepository.test.ts`, `tests/unit/plugins/linkedin/index.test.ts`, `tests/unit/components/settings/panels/LinkedInDmaCard.test.tsx`, `tests/unit/electron/services/linkedinDmaJobChangeApply.test.ts` → 177 passed, 0 failed. Integration migration tests (`tests/integration/migrations/add-linkedin-dma-snapshot*.test.ts`) → 12 passed, 0 failed.

### Completion Notes List

- **Scheduler mirrors `CalendarAutoSyncScheduler` exactly** (`poll_interval`/`poll_ms` fields, `start()`/`stop()`/`isRunning()`/`enable()`/`disable()`), with the DMA-specific additions the story calls for: cadence-vs-poll separation (hourly poll, 14-30 day cadence read from `pulled_at`), consent/geo gating, expiry warning, expired/revoked terminal handling, and single-flight (in-memory flag + `getInProgress()` cross-check).
- **`dma_auto_sync_enabled` defaults to enabled** (only an explicit `false` disables) — documented as a deliberate divergence from the calendar scheduler's opt-in flag, since connecting DMA is itself the opt-in.
- **Revocation classification**: `LinkedInDmaSnapshotClient.fetchPage` now throws a typed `DmaAuthRevokedError` for a 401/403 that isn't the documented "no data found" terminal condition; all other non-ok statuses (incl. 429, handled separately) keep the existing generic-Error/backoff paths untouched. `LinkedInDmaSnapshotIngest.runPull` classifies its catch block's error into `errorKind: 'auth_revoked' | 'other'`. `LinkedInDmaService.handleConsentRevoked()` (called from both the on-demand pull path and the scheduler's `onRevoked` hook) marks every DMA Integration entity `consent_revoked` + `revoked_detected_at` and revokes the Consent entity — it never touches keychain tokens or source records.
- **Lifecycle state**: `computeDmaLifecycleState` (new `dmaLifecycleState.ts`) is the ONE place the full 7-state union is derived, with the documented priority order; `error` is reserved and never produced by this function. `DmaStatus` gained `lifecycle_state`/`auto_sync_enabled`/`cadence_days`, surfaced by `linkedin:dmaGetStatus`.
- **Audit continuity**: new migration `20260718000000-add-linkedin-dma-snapshot-trigger.ts` adds the quoted `"trigger"` column (SQLite reserved word) to `linkedin_dma_snapshots` plus the new `linkedin_dma_lifecycle_events` table. `LinkedInDmaSnapshotRepository.createInProgress` and `LinkedInDmaSnapshotIngest.runPull`/`LinkedInDmaService.pullConnectionsSnapshot` all gained an optional `trigger` (`'manual'` default, `'scheduled'` from the scheduler) threaded end-to-end. `LinkedInDmaLifecycleEventRepository` is a new, narrowly-scoped append+list repository — NOT registered in `RepositoryManager`/`index.ts` since the existing `LinkedInDmaSnapshotRepository` (59.2) isn't registered there either (mirrored, no more).
- **IPC + renderer**: two new channels (`linkedin:dmaSetAutoSync`, `linkedin:dmaSetCadence`) with Zod schemas (cadence clamped 14-30 server-side); `registerLinkedInDmaHandlers` gained an optional `scheduler` parameter (defaults to `null` so every pre-59.4 call site/tests keep compiling) and now records `paused`/`resumed` lifecycle events itself (the scheduler never self-records those — only `expiry_warned`/`consent_expired`/`consent_revoked`, which are tick-detected). `LinkedInDmaCard.tsx` gained an auto-sync checkbox + a 14/21/30-day cadence `<select>` (visible only when connected) and honest status copy for `paused`/`consent_revoked` (revoked reuses the existing renew-button remedy) — all new copy in `en.json`/`fr.json` (real French, not copied English).
- **Plugin wiring**: `LinkedInPlugin.onLoad` constructs the scheduler only when `ctx.db` exists (db-gated, like other repository-backed features — logs and skips otherwise), wires `LinkedInDmaService.onDidConnect`/`onDidDisconnect` callbacks to `scheduler.start()`/`scheduler.stop()` for connect/disconnect symmetry mid-session, and calls `await scheduler.start()` (which self-gates on disabled/disconnected, mirroring the calendar plugin). `onUnload` stops and nulls the scheduler.
- **ESLint-driven extractions (no behavior change)**: `LinkedInDmaService.ts` exceeded `max-lines` (500) and `pullConnectionsSnapshot` exceeded the `complexity` budget (15) once the 59.4 surface area landed. Split into three new sibling files — `dmaOAuthHelpers.ts` (PKCE/token-exchange/state-storage, extracted from private methods), `dmaStatusService.ts` (`computeDmaStatus`/`handleDmaConsentRevoked`, extracted from `getDmaStatus`/`handleConsentRevoked` + their settings-reading helpers), and a new private `checkPullGates()` method (kept in-class, splits `pullConnectionsSnapshot`'s gate-checking branches out to cut its complexity). `DmaOAuthConfig`/`DmaStatus`/`DmaConsentStatus` are re-exported from `LinkedInDmaService.ts` so every existing import path keeps working. `LinkedInDmaSnapshotClient.ts`'s `fetchPage` similarly had its non-ok-response classification split into a `throwForFailedPage` helper to stay under the `sonarjs/cognitive-complexity` budget. `useLinkedInDmaStatus.ts`'s hook body was pushed over `check:components`'s per-function line budget by the two new mutations; extracted a `useDmaMutations` sub-hook (all five `linkedin:dma*` mutations) called from the top level of `useLinkedInDmaStatus`.
- **Deviations from the brief**: none of substance. `registerLinkedInDmaHandlers`'s scheduler parameter defaults to `null` (brief said "extend its signature" without specifying optionality) — chosen so the pre-existing test call sites and any other caller that hasn't been updated to pass a scheduler keep compiling/working; the handler degrades gracefully (persists the setting, records the lifecycle event, skips `enable()`/`disable()`) when no scheduler is wired. `computeDmaStatus`/`handleDmaConsentRevoked` extraction into `dmaStatusService.ts` (not explicitly named in the brief) was necessary to satisfy the `max-lines`/`complexity` ESLint gates the brief's "Definition of done" requires be clean — a structural move only, zero behavior change, covered by the same tests that exercised the original class methods.

### File List

**Created:**

- `src/plugins/linkedin/dma/dmaSchedulerConstants.ts`
- `src/plugins/linkedin/dma/dmaLifecycleState.ts`
- `src/plugins/linkedin/dma/LinkedInDmaSnapshotScheduler.ts`
- `src/plugins/linkedin/dma/dmaOAuthHelpers.ts`
- `src/plugins/linkedin/dma/dmaStatusService.ts`
- `src/database/migrations/20260718000000-add-linkedin-dma-snapshot-trigger.ts`
- `src/repositories/LinkedInDmaLifecycleEventRepository.ts`
- `tests/integration/migrations/add-linkedin-dma-snapshot-trigger.test.ts`
- `tests/unit/repositories/LinkedInDmaLifecycleEventRepository.test.ts`
- `tests/unit/plugins/linkedin/dma/LinkedInDmaSnapshotScheduler.test.ts`
- `tests/unit/plugins/linkedin/dma/dmaLifecycleState.test.ts`

**Modified:**

- `src/plugins/linkedin/dma/LinkedInDmaService.ts`
- `src/plugins/linkedin/dma/LinkedInDmaSnapshotClient.ts`
- `src/plugins/linkedin/dma/LinkedInDmaSnapshotIngest.ts`
- `src/plugins/linkedin/dma/dmaHandlers.ts`
- `src/repositories/LinkedInDmaSnapshotRepository.ts`
- `src/plugins/linkedin/index.ts`
- `src/electron/validation/integrationSchemas.ts`
- `src/renderer/src/hooks/app/useLinkedInDmaStatus.ts`
- `src/renderer/src/components/settings/panels/LinkedInDmaCard.tsx`
- `src/renderer/src/i18n/locales/en.json`
- `src/renderer/src/i18n/locales/fr.json`
- `tests/unit/plugins/linkedin/dma/dmaHandlers.test.ts`
- `tests/unit/plugins/linkedin/dma/LinkedInDmaSnapshotClient.test.ts`
- `tests/unit/plugins/linkedin/dma/LinkedInDmaSnapshotIngest.test.ts`
- `tests/unit/plugins/linkedin/dma/dmaPullConnections.test.ts`
- `tests/unit/repositories/LinkedInDmaSnapshotRepository.test.ts`
- `tests/unit/plugins/linkedin/index.test.ts`
- `tests/unit/components/settings/panels/LinkedInDmaCard.test.tsx`
- `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap`
