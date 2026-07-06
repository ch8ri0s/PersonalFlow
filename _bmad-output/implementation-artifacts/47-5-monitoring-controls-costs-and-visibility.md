# Story 47.5: Monitoring Controls, Costs & Visibility

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user running standing monitoring,
I want pause/resume controls, monitoring cost visibility, and Activity Center presence,
so that I stay in control of an autonomous background feature at all times.

**Epic context:** Story 47.3 made monitoring run unattended, gated on pause/offline/cap flags and priced into the ledger; Story 47.4 delivered the resulting suggestions. Story 47.5 gives the user the **control surface** over that autonomous machinery: pause/resume globally or per contact (preserving the watchlist), a monitoring-cost view separated from research costs, Activity Center cards for monitor checks, a cap-auto-pause notification that deep-links to settings, and correct offline presentation. This is the "the user is never surprised by a background feature" story that the epic's Red-Team framing demands.

**Audience:** Mostly renderer + a thin backend for pause-state persistence and the Activity Center registration. The scheduler and its pause/offline/cap gates already exist (Story 47.3); this story surfaces and controls them.

**Hard prerequisites:** Story 47.3 (the scheduler already reads the pause flags `parallel.monitoring.paused` (global) and `vip_watchlist.paused` (per-contact), tags monitoring ledger entries distinctly, silently skips offline, and auto-pauses + fires a notification at the cap). Epic 60 Story 60.2 (ledger + cumulative-cost summary in the Parallel settings section). Epic 15 Activity Center (`ActivityRegistryService`).

## Acceptance Criteria

1. **AC1 — Pause/resume, globally and per contact, with zero outbound calls for the paused scope.** When the user pauses globally or per contact, zero outbound calls occur for the paused scope while the watchlist is preserved; resume restores monitoring without re-curation (FR-PE16). Global pause suspends all checks; per-contact pause excludes just that contact from checks.

2. **AC2 — Monitoring costs displayed separately from research costs.** In the Parallel settings section, monitoring costs are shown separately from research costs within the cumulative ledger summary (FR-PE17, UX-PE4). The split reads the ledger's monitoring-vs-research tag written in Stories 47.3 / 60.3.

3. **AC3 — Monitor checks visible in the Activity Center with status.** When monitor checks run in the background, opening the Activity Center shows monitor-check activity with status (UX-PE6). Routine no-change checks should not spam the user (see Dev Notes on `notification_tier`).

4. **AC4 — Cap-triggered auto-pause notification deep-links to settings.** A spend-cap-triggered auto-pause produces a notification that links to the Parallel settings section (FR-PE18 tie-in). (Story 47.3 fires the notification on hitting the cap; this story provides the deep-link target and the navigation.)

5. **AC5 — Offline: scheduled check skipped silently + status reflects offline.** When the device goes offline and a scheduled check would fire, it is skipped silently, and the integration's status visibly reflects the offline state (NFR-PE4, UX-PE7). No error, no toast for the skipped check — only the status indicator changes.

6. **AC6 — i18n + accessibility.** All strings use `useTranslation()` keys; the pause/resume controls, cost view, and Activity Center presence meet the accessibility checklist — controls have accessible names, state is not conveyed by color alone, and toggles announce their state to assistive tech (NFR-PE7).

## Tasks / Subtasks

- [ ] **Task 1 — Global pause/resume control** (AC: 1, 6)
  - [ ] 1.1 Add a global pause/resume toggle in the Integrations → Parallel settings section that reads/writes the `parallel.monitoring.paused` setting (via `SettingsServiceFacade.getSetting`/`setSetting`). The Story 47.3 scheduler already gates on this flag — verify pausing produces zero detector calls (no new gate needed, just the control).
  - [ ] 1.2 On pause, the scheduler must effectively stop firing checks for the paused scope; on resume, checks continue against the SAME watchlist (no re-curation). If the scheduler caches the flag, ensure the control's write is observed by the next tick (the scheduler reads the setting each tick per the Calendar template — confirm).
  - [ ] 1.3 Accessible switch with an announced on/off state; i18n strings.

- [ ] **Task 2 — Per-contact pause/resume** (AC: 1, 6)
  - [ ] 2.1 Surface a per-contact pause in the watchlist management view (from Story 47.2) and/or on the contact's watch control: toggles `vip_watchlist.paused` for that `entity_id`. Add the IPC + service methods to set per-contact pause (e.g. `parallel:watchlist:setPaused { entity_id, paused }`); the two-tests-red rule applies (contract snapshot + registration count).
  - [ ] 2.2 The scheduler's `checkForEvents` set excludes paused contacts (coordinate with Story 47.3's tick — it should read `paused = 0` rows only). Verify a per-contact-paused contact receives zero outbound calls while the rest keep running.
  - [ ] 2.3 Resume restores that contact's monitoring without removing it from the watchlist.

- [ ] **Task 3 — Monitoring cost view (separated from research)** (AC: 2, 6)
  - [ ] 3.1 In the Parallel settings cumulative-cost summary (Story 60.2), add a breakdown that separates monitoring costs from research costs, reading the ledger's `action_type`/`processor` monitoring tag written by Story 47.3.
  - [ ] 3.2 Reuse Epic 60 Story 60.2's cost-summary component/hook — extend it with the split rather than building a second cost view. Format currency via i18n; do not hardcode symbols.

- [ ] **Task 4 — Activity Center integration** (AC: 3)
  - [ ] 4.1 Add `'vip_monitor_check'` to the `WorkflowType` closed union (`src/services/kg/orchestration/ActivityRegistry.types.ts:10`) AND a matching entry in `WORKFLOW_NOTIFICATION_TIERS` (`ActivityRegistry.types.ts:27`, a `Record<WorkflowType, NotificationTier>` — TS will not compile until every member has a tier). Use `'silent'` for routine checks so background no-change runs don't spam toasts (mirrors `embedding_generation: 'silent'`). (If Story 47.3 already added this union member, skip — coordinate to avoid a double-add; see 47.3 Open Question 4.)
  - [ ] 4.2 From the scheduler tick (Story 47.3's seam), register the run: `activityRegistryService.registerActivity({ workflow_type: 'vip_monitor_check', title, status: 'running', items_total: <#watched>, context })`, `updateActivity(id, { items_processed, current_stage })` during, and `completeActivity(id)` / `failActivity(id, msg)` at the end. `ActivityStatus` is `pending|running|completed|failed|cancelled` (no `'queued'`). Mirror `GmailScanService` L193–204/L482.
  - [ ] 4.3 Add `WORKFLOW_STAGES['vip_monitor_check']` + `activity.stages.*` i18n keys in `src/renderer/src/components/activity/activityConstants.ts` (L9–36), else stage indicators render nothing. `workflowType` is typed as plain `string` on the frontend, so no renderer TYPE edit is needed — but the label/stage maps do.
  - [ ] 4.4 (Optional) Add an `ActivityCard.getArtifactLink` branch (`ActivityCard.tsx` L36–62) to deep-link a completed check that produced a detection to the resulting suggestion / the changed contact, using `context`. (Optional) Add a `reinvokeWorkflow` case (`activityHandlers.ts` L89–130) so `activity:retry` can re-run a check.
  - [ ] 4.5 Filtering: terminal `'silent'` activities are filtered out of the recent list (`useActivityCenter.ts` L270–278) — so a routine no-change monitor check completes quietly; only checks that detected a change (or failed) should surface. Decide the surfacing rule (e.g. register with a higher tier only when a `DetectionEvent` was found, or leave detection surfacing entirely to the Story 47.4 suggestion). Document the choice.

- [ ] **Task 5 — Cap-auto-pause notification deep-link** (AC: 4)
  - [ ] 5.1 Provide the navigation target for the notification Story 47.3 fires at the cap: clicking it opens the Integrations → Parallel settings section (reuse the app's settings-navigation pattern). The notification string is i18n and states the reason (cap reached, monitoring auto-paused).
  - [ ] 5.2 On auto-pause, the global pause control (Task 1) reflects the paused state so the user can resume after raising the cap.

- [ ] **Task 6 — Offline presentation** (AC: 5)
  - [ ] 6.1 Ensure the Parallel affordances (settings section, contact watch control) reflect the offline state via the existing connectivity pattern (`NetworkStatusService` / `useIntegrationStatus`). A scheduled check skipped while offline is silent (Story 47.3 already does this) — this story only ensures the STATUS indicator is visible and no error/toast fires for the skip.

- [ ] **Task 7 — Tests** (AC: 1–6)
  - [ ] 7.1 Global pause: setting flips; scheduler tick makes zero detector calls while paused; resume restores; watchlist unchanged across pause/resume.
  - [ ] 7.2 Per-contact pause: paused contact excluded from `checkForEvents`; others unaffected; resume restores; watchlist membership preserved.
  - [ ] 7.3 Cost view: monitoring vs research split reads the correct ledger tag; renders both; i18n.
  - [ ] 7.4 Activity Center: a monitor check registers a `vip_monitor_check` run with correct status transitions; routine no-change run is `'silent'` and does not toast; a detection-bearing or failed run surfaces per the chosen rule.
  - [ ] 7.5 Cap notification: clicking navigates to the Parallel settings section; global pause control shows paused.
  - [ ] 7.6 Offline: status indicator reflects offline; skipped check fires no toast/error.
  - [ ] 7.7 Contract + registration-count tests updated for the per-contact-pause channel.

## Dev Notes

### This story is control + visibility over an existing engine

The scheduler, its pause/offline/cap gates, and the ledger tagging already exist (Story 47.3). Do NOT re-implement gating logic here — surface it. The most common failure mode would be adding a SECOND pause mechanism that the scheduler doesn't read. There is exactly one global flag (`parallel.monitoring.paused`) and one per-contact flag (`vip_watchlist.paused`); this story adds the controls that write them and the views that reflect them.

### Activity Center — exact integration surface (from Epic 15)

- `ActivityRegistryService` (singleton, `src/services/kg/orchestration/ActivityRegistryService.ts`): `registerActivity(options): WorkflowActivity` (L92), `updateActivity(id, data): void` (L137), `completeActivity(id): void` (L160, forces `progress_percent=100`), `failActivity(id, msg?): void` (L180, overrides tier to `'persistent'`), `cancelActivity` (L202), `retryActivity` (L222).
- `WorkflowType` is a CLOSED union (`ActivityRegistry.types.ts:10`) and `WORKFLOW_NOTIFICATION_TIERS` (L27) is an exhaustive `Record<WorkflowType, NotificationTier>` — adding `'vip_monitor_check'` requires BOTH edits or it won't compile. `NotificationTier` = `'silent' | 'toast' | 'persistent'`.
- `ActivityStatus` = `'pending' | 'running' | 'completed' | 'failed' | 'cancelled'` (no `'queued'`; `registerActivity` defaults to `'running'`).
- The `workflow_activities` table has a `notification_tier` column (added by migration `20260221000000-add-notification-tier.ts` — confirmed present, so a fresh DB has it).
- Persistence is on state transitions only; emissions throttle to 1/sec; `completeActivity`/`failActivity` remove the run from the in-memory Map (it then only appears via `getRecentActivities`).
- Toast: `useActivityCenter.ts` fires `react-hot-toast` on TERMINAL states when `notification_tier === 'toast'`; `'silent'` fires none and is filtered out of the recent list on completion. So routine no-change monitor checks → `'silent'`. **There is no pre-built "cap reached" notification** — that surface is Story 47.3's; this story only supplies the deep-link.
- Crash recovery marks `running`/`pending` rows older than 5 min as `failed` on next boot — a monitor check should complete quickly (it's a poll), so this shouldn't bite, but don't leave a run `running` across app exit.
- No IPC/preload/`useActivityCenter` changes are needed for cards to render — registering the run is enough (channels `activity:getActive|getRecent|cancel|retry|progress` already exist).

### Cost view — extend, don't fork

Epic 60 Story 60.2 built the cumulative-cost summary + per-action history in the Parallel section. Story 47.3 writes monitoring ledger rows with a monitoring tag (distinct `action_type`/`processor`). This story extends the existing summary with a monitoring-vs-research split. Reuse the same hook/component — a second cost view would drift.

### Settings + pause semantics

- `SettingsServiceFacade` (`src/services/kg/settings/SettingsServiceFacade.ts`): `getSetting(key, userId?)` (L112), `setSetting(options)` (L119). Global pause = `parallel.monitoring.paused`.
- Per-contact pause = `vip_watchlist.paused` (column from Story 47.2). The scheduler's tick should select watched rows with `paused = 0`; a per-contact pause simply flips the row. Confirm the Story 47.3 tick reads the column (coordinate — this is the seam between 47.3 and 47.5).

### Previous Story Intelligence

- **47.3:** the scheduler gates on `parallel.monitoring.paused`, `NetworkStatusService.isOnline()`, and the spend cap; it fires the cap notification on hitting the cap; it writes monitoring-tagged ledger entries; and it exposes an activity-registration seam. If 47.3 already added `'vip_monitor_check'` to `WorkflowType` (its Open Question 4), do not re-add it here.
- **47.4:** suggestions land in the inbox on detection; consider whether a detection-bearing monitor-check Activity Card should deep-link to the suggestion (Task 4.4) or whether surfacing is left entirely to the inbox. Keep the two from double-notifying the user.
- **47.2:** the watchlist view and per-contact remove control already exist — add per-contact pause alongside remove (do not build a separate list).

### What this story does NOT do

- ❌ No detection mechanism, no scheduler gating logic, no reconciliation (Stories 47.1/47.3 — reuse, don't reimplement).
- ❌ No suggestion creation or KG writes (Story 47.4).
- ❌ No new watchlist storage (Story 47.2) beyond the per-contact pause control wiring.

### Project Structure Notes

Files to CREATE:

- Renderer: global pause control + per-contact pause control + monitoring-cost split view (extending Epic 60's), a `useParallelMonitoringControls` hook
- Per-contact-pause IPC client/handler/preload + tests

Files to UPDATE:

- `src/services/kg/orchestration/ActivityRegistry.types.ts` (add `'vip_monitor_check'` to `WorkflowType` + `WORKFLOW_NOTIFICATION_TIERS`) — unless done in 47.3
- `src/renderer/src/components/activity/activityConstants.ts` (`WORKFLOW_STAGES` + i18n) and optionally `ActivityCard.tsx` / `activityHandlers.ts`
- The Story 47.3 scheduler tick (add `registerActivity`/`update`/`complete` calls if the seam was left for this story)
- Epic 60 Story 60.2's cost-summary component (add the monitoring/research split)
- The Parallel settings section (add global pause; wire the cap-notification deep-link)
- Contract-integrity snapshot + registration-count test (per-contact-pause channel)

### References

- Epic file: `epic-47-job-change-monitoring.md` § "Story 47.5"; UX-PE4/PE6/PE7, NFR-PE4/PE7, FR-PE16/PE17/PE18
- Activity Center: `src/services/kg/orchestration/ActivityRegistryService.ts` (L92/137/160/180), `ActivityRegistry.types.ts` (`WorkflowType` L10, `WORKFLOW_NOTIFICATION_TIERS` L27, `ActivityStatus` L45), `src/renderer/src/components/activity/activityConstants.ts` (L9–36), `ActivityCard.tsx` (L36–62), `useActivityCenter.ts` (L270/L315), `activityHandlers.ts` (L89–130); notification_tier migration `20260221000000-add-notification-tier.ts`
- Activity registration precedent: `src/plugins/gmail/services/GmailScanService.ts` L193–204/L482
- Settings: `src/services/kg/settings/SettingsServiceFacade.ts:112/119`
- Network/offline: `src/services/NetworkStatusService.ts`, `src/renderer/src/hooks/app/useIntegrationStatus.ts`
- Cost summary to extend: Epic 60 Story 60.2 (`epic-60-parallel-contact-research.md` § "Story 60.2")
- Previous stories: `47-3-watch-lifecycle-scheduled-checks-and-lifecycle-safety.md`, `47-4-job-change-suggestions-update-career-history.md`, `47-2-curate-the-vip-watchlist.md`
- MEMORY: `feedback_ipc-prefix-three-mirrors`, `feedback_optional-prop-no-fetch-site`, `feedback_map-vs-record-object-injection`

## Open Questions for Architect (resolve before merging)

1. **`WorkflowType` union edit ownership.** Does Story 47.3 or 47.5 add `'vip_monitor_check'`? Whichever, add it in exactly one PR to avoid a merge collision on the exhaustive `WORKFLOW_NOTIFICATION_TIERS` record.
2. **Detection surfacing rule.** When a monitor check detects a change, should the Activity Card raise its tier / deep-link to the suggestion, or is surfacing left entirely to the Story 47.4 inbox suggestion to avoid double-notifying? Recommend: inbox suggestion is the primary surface; monitor-check cards stay `'silent'` unless failed.
3. **Per-contact pause placement.** Alongside remove in the settings watchlist view, on the contact's watch control, or both? Confirm the intended UX so it isn't built twice.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
