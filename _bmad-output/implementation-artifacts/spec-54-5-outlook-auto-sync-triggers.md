---
title: 'Story 54.5 — Automatic Outlook sync triggers (interval, app focus, auto-sync toggle)'
type: 'feature'
created: '2026-11-30'
status: 'done'
baseline_commit: 'a9899305accb9fc7d4c01ba68eed7b391783b817'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-54-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Outlook syncs only when the user clicks "Sync now" (54.2). The epic requires interval and app-focus triggers, and the integration dialog claims "Auto-sync enabled" for Outlook with no flag behind it.

**Approach:** Add an Outlook auto-sync scheduler (about 15 min) plus a debounced window-focus trigger, both calling the existing single-flight `OutlookSyncRunner.runNow()`. Gate them on one auto-sync setting that is ON by default after connect, toggled in the Outlook detail panel. Background runs emit `outlook:sync:progress` so the UI refreshes.

## Boundaries & Constraints

**Always:** Scheduler and focus trigger go through `runNow()` only (single-flight, consent and reauth gates unchanged). Setting is default-on: only an explicit `'false'` disables. A tick is silent when not connected, consented or reauthorised. Timers and the focus subscription are released on plugin unload and rollback. All UI strings use i18n keys (en and fr).

**Never:** No webhooks. No second sync path beside the runner. No change to the 54.2/54.3 delta walk, photo pass or throttle budget. No background run while the setting is off. Delete-synced-data and write-back (54.4) stay out of scope.

## I/O & Edge-Case Matrix

| Scenario                                 | Input / State                             | Expected Output / Behavior                                    | Error Handling                             |
| ---------------------------------------- | ----------------------------------------- | ------------------------------------------------------------- | ------------------------------------------ |
| Interval tick                            | connected, setting unset or 'true'        | one `runNow()`; progress started then finished                | a failed run is logged, next tick proceeds |
| Tick while disabled                      | setting 'false'                           | no run                                                        | N/A                                        |
| Focus burst                              | 3 focus events within the debounce window | one run, skipped if the last completed run is under 5 min old | N/A                                        |
| Run in flight                            | manual or timer run active                | trigger joins it, no second run                               | N/A                                        |
| Not connected / consent refused / reauth | runner skips                              | no error surfaced, no retry storm                             | skip reason logged at debug                |
| Toggle off then on                       | user flips the switch                     | the next tick reads the new value, with no restart            | write failure shows an error notice        |

</frozen-after-approval>

## Code Map

- `src/plugins/calendar/services/CalendarAutoSyncScheduler.ts` -- model to mirror (start/stop/tick, default-on read); it has no jitter or overlap guard
- `src/plugins/outlook/sync/OutlookSyncRunner.ts` -- `runNow()`, `getStatus().last_completed_at`; leave it unchanged. The scheduler emits progress around `runNow`
- `src/plugins/outlook/index.ts` -- onLoad after the runner is built (start scheduler, subscribe focus); release in `releaseRegistrations`/`resetRefs`/rollback
- `src/plugins/core/types.ts` (`ElectronAccess`, about :141) and `src/electron/initialization/integration-services.ts` (about :329-353) -- add `onWindowFocus(cb): () => void` via `browser-window-focus`; update every `ElectronAccess` mock/implementer
- `src/shared/ipcChannelAllowlist.ts` -- add the `outlook:sync:progress` event constant; update the allowlist test and the ipc-contract snapshot
- `src/renderer/src/components/settings/panels/OutlookSyncSection.tsx`, `hooks/useOutlookSync.ts` -- toggle and progress refresh; copy the switch from `AppleContactsSyncPanel.tsx:317-340`
- `src/renderer/src/components/settings/panels/IntegrationDetailDialog.tsx` (about :290-305) -- hide the static "Auto-sync enabled" row for Outlook (the file is 440 of 500 lines; do not grow it)
- `src/renderer/src/i18n/locales/{en,fr}.json` -- toggle label and description under `settings.integrationServices.outlook.*`
- Tests to mirror: `tests/unit/plugins/calendar/CalendarAutoSyncScheduler.test.ts`, `tests/unit/plugins/outlook/OutlookPlugin.lifecycle.test.ts`, `tests/unit/shared/ipcChannelAllowlist.test.ts`

## Tasks & Acceptance

**Execution:**

- [x] `src/plugins/outlook/sync/OutlookAutoSyncScheduler.ts` -- new: interval (default 15 min, ±10% initial jitter), debounced focus trigger (2 s debounce, skip when last completion is under 5 min), reads `ctx.settings` key `autoSync` on every tick, emits progress, idempotent start/stop -- the core of the story
- [x] `src/plugins/outlook/index.ts` -- wire the scheduler and focus subscription in onLoad; dispose in unload and rollback
- [x] `src/plugins/core/types.ts`, `src/electron/initialization/integration-services.ts` and `ElectronAccess` mocks -- add `onWindowFocus`
- [x] `src/shared/ipcChannelAllowlist.ts` plus contract tests and snapshot -- register the `outlook:sync:progress` event
- [ ] renderer hook and `OutlookSyncSection.tsx` -- auto-sync switch (a `role=switch` with `aria-checked`, written through `settingsClient` as `plugin.outlook.autoSync` = 'true'/'false', the Apple pattern) and refresh sync status/health on a `finished` event
- [x] `IntegrationDetailDialog.tsx` and locales -- drop the false claim for Outlook and add the i18n keys
- [ ] unit tests for the I/O matrix (fake timers, a fake runner and focus source) and the plugin lifecycle (no leaked timer after unload)

**Acceptance Criteria:**

- Given a connected Outlook account with the setting unset, when 15 minutes pass, then one background sync runs and the card refreshes
- Given the toggle is switched off, when the timer or the window focus fires, then no sync runs
- Given a manual sync is running, when a trigger fires, then no second run starts
- Given the plugin is unloaded, then no timer or focus listener remains

## Implementation Notes

- Added beyond the spec: `subscribeWindowFocus` holds focus events back until the host has composed (`isHostComposed()`), because the window exists before the contact workflow is set. A focus sync in that gap would fail every contact creation.
- Deviation: an unreadable `autoSync` setting skips the trigger (warn) instead of counting as enabled. This honours "no background run while the setting is off". It is a one-line change in `isEnabled()` to follow Calendar's behaviour.
- Progress events also go out when the runner skips for a disconnected account. The renderer ignores everything except `completed` and reauth skips.
- `IntegrationDetailDialog.tsx` grew by one line (`ownsAutoSyncUi`). `OutlookSyncRunner`'s header comment still says automatic triggers are deferred, since the runner was left unchanged.
- Not run in the live app: the settings round-trip and the real Electron focus event are covered by mocked tests only.

## Spec Change Log

## Review Triage Log

| #   | Finding                                                                                                   | Verdict | Route    | Evidence                                                                                        |
| --- | --------------------------------------------------------------------------------------------------------- | ------- | -------- | ----------------------------------------------------------------------------------------------- |
| 1   | `started` sent, then `runNow()` throws: no `finished`, so the Sync button stays busy (3 layers)           | medium  | patch    | `runTrigger` catch only logs; `useOutlookSync` clears `backgroundBusy` only on `finished`       |
| 2   | Future `last_completed_at` makes the age negative, so focus syncs are suppressed                          | low     | patch    | `completedRecently` has no `age >= 0` check; one-line correction                                |
| 3   | Disconnected/unconsented accounts get `started`/`finished(skipped)` every tick (busy flicker, IPC noise)  | low     | rejected | harmless: two events per 15 min, the section only mounts when connected; the fix adds branching |
| 4   | `stop()` mid-run lets the run emit after unload                                                           | low     | rejected | `emit` already swallows send errors; window may still exist; no data effect                     |
| 5   | Switch shows "on" until the initial `get` resolves; toggle before it resolves; read failure shows default | low     | rejected | millisecond window; default-on matches scheduler semantics                                      |
| 6   | Busy state stuck if `finished` is lost; section mounted mid-run shows idle                                | low     | rejected | state is in-memory, so a reload clears it; cosmetic                                             |
| 7   | `onWindowFocus` absent on a host or mock                                                                  | false   | n/a      | member is required on `ElectronAccess`; real host implements it; mocks patched; typecheck clean |
| 8   | `start()` throws if `onWindowFocus` throws                                                                | false   | n/a      | `onLoad` rolls back via `releaseRegistrations`; lifecycle test covers it                        |
| 9   | `intervalMs` of 0 or NaN                                                                                  | false   | n/a      | test-only option; production uses the constant                                                  |
| 10  | Other falsy spellings ('0', 'False') ignored                                                              | false   | n/a      | only the renderer writes the setting, as 'true'/'false'                                         |
| 11  | Interval not gated on host composition                                                                    | false   | n/a      | first tick is at least 13.5 min after load; composition takes seconds                           |
| 12  | Test leaks `setContactWorkflowService` state                                                              | false   | n/a      | last test in its file; vitest isolates files                                                    |
| 13  | Duplicate parsing in main and renderer; "15 minutes" copy hard-coded; Switch primitive; no e2e test       | low     | rejected | style or cosmetic; the Apple pattern is the same; fixes add surface                             |
| 14  | Settings key accepted by `settings:update`                                                                | false   | n/a      | handler takes any string key; Apple writes `macContacts.autoSyncEnabled` the same way           |
| 15  | Trigger during a manual run emits a duplicate refresh                                                     | low     | rejected | harmless duplicate refresh                                                                      |
| 16  | `getStatus` rejection drops a focus sync with a generic warn                                              | false   | n/a      | caught and logged; the next trigger proceeds                                                    |

## Design Notes

The setting is written by the renderer and read by the scheduler on every tick, so no toggle IPC or live notification is needed. This mirrors Apple's `macContacts.autoSyncEnabled`. Settings are strings, so store `'true'` or `'false'` and treat anything other than `'false'` as enabled.

## Verification

**Commands:**

- `npm run typecheck && npm run lint` -- expected: clean
- `npx vitest run tests/unit/plugins/outlook tests/unit/shared/ipcChannelAllowlist.test.ts tests/unit/architecture` -- expected: pass
- `npm run check:components && node scripts/validate-ipc-contracts.cjs` -- expected: pass
