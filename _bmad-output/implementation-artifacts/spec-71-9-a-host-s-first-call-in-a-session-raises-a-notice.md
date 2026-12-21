---
title: "Story 71.9 — A host's first call in a session raises a notice"
type: 'feature'
created: '2026-11-26'
status: 'done'
baseline_commit: '539538919166bafbe808561328ac28a887c2b61f'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-71-context.md'
  - '{project-root}/src/electron/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** An assistant can start reading the user's network with nothing visible happening: the ledger serves from the tray with the window closed, and the user learns about it only by opening the audit log (FR-15).

**Approach:** When a call from an enabled or a pending host reaches the consent gate, main may raise a non-blocking native notification that names the host. It fires the first time a host calls in this app run, and again after that host has been quiet for 30 minutes.

- **Enabled host:** clicking the notice opens Agent Activity through the existing tray deep link.
- **Pending host:** the notice has its own text and opens AI Agent Access, where the host can be approved.

Both links work with the window closed. The notification is fired without awaiting, so it never delays the call.

## Boundaries & Constraints

**Always:**

- **Trigger.** A call whose host's grant state at the gate is `enabled` or `pending` (including `none` turned pending on first contact) fires the notice when that host has no gate-reaching call recorded in this app run, or its last one was 30 minutes or more ago.
  - Only calls that can raise a notice (`enabled` or `pending` state) record the host's last-call time, in memory and owned by the notifier, so reconnects and parallel sessions share it. Refused calls (access off, `revoked`, gate error) record nothing. A host moving from `pending` to `enabled` fires the "started using" notice at once, even inside the 30 minutes (Olivier, 2026-11-26, review renegotiation).
  - Calls stopped before the gate (bad envelope, unknown tool, audit not ready, rate-limited, busy) neither fire it nor update the time.
  - A `revoked` host, or `mcp_enabled` off, never fires it.
  - The quiet gap is a constant; the clock is injectable.
- **Wiring.** The gate result carries the grant state to a new notifier seam in the dispatcher install. That is the only new seam, reusing the gate's existing `hostGrantSnapshots`. The notifier is called fire-and-forget after the gate decides, and any error is caught and logged. The call's result and timing never depend on it.
- **Click.**
  - On an enabled host's notice, it calls `BackgroundMode.openAgentActivity()`, the 70.6 tray path, which shows or creates the window and sends `app:open-agent-activity`.
  - On a pending host's notice, it calls a sibling `BackgroundMode.openAgentAccess()`, which shows the window the same way and sends a new `app:open-agent-access` event. The renderer routes that event to Settings → AI Agent Access, following the `useOpenAgentActivity` pattern. The new event follows the IPC allowlist ritual.
- **Platform.** If `Notification.isSupported()` is false, the notice is skipped silently. The OS Do Not Disturb setting is respected by the OS itself.
- **Text.** A typed `Record<'en' | 'fr', …>` catalog keyed on `app.getLocale()`, as `trayMenu.ts` does, with a parity test. It includes a host-name map for every `ASSISTANT_HOST_IDS` entry; `legacy-unnamed` reads "an assistant (before upgrade)". Two messages:
  - enabled: "<host> started using PersonalFLOW"
  - pending: "<host> wants to use PersonalFLOW. Review it in AI Agent Access"

  Neither names contacts or tools.

- **Testing.** Electron `Notification` and `BackgroundMode` are injected in tests (the `FakeNotification` pattern in `taskReminders.test.ts`).

**Decisions:**

- **Frequency (Olivier, 2026-11-26).** Per host: the first call in an app run, then again after 30 minutes quiet. This replaces the story's literal "once per session", because one session is one proxy connection and some hosts open one per conversation.
- **Quiet gap counts notice-able calls only (Olivier, 2026-11-26, after review).** Refused calls never restart the 30 minutes. A pending-to-enabled change always fires "started using", so the user is told the first time an assistant actually reads data.
- **Pending host (Olivier, 2026-11-26).** It gets its own text and opens AI Agent Access through a new `app:open-agent-access` deep link.

**Never:**

- A modal, a sound of our own, a blocking await on the call path, or a change to the gate decision, the audit row or `hello`.
- A notification for every call.
- A new app-level notification setting.

## I/O & Edge-Case Matrix

| Scenario            | Input / State                                             | Expected Output / Behavior                                                              | Error Handling |
| ------------------- | --------------------------------------------------------- | --------------------------------------------------------------------------------------- | -------------- |
| Enabled first call  | `claude-code` enabled, first call this run                | one notice naming Claude Code; click opens Agent Activity; the call result is unchanged | N/A            |
| Second call         | same host 5 min later, same or new session                | no notice                                                                               | N/A            |
| Quiet gap           | same host, next call 30 min after its last one            | one new notice                                                                          | N/A            |
| Two hosts           | `claude-code` then `cursor` within a minute               | one notice each                                                                         | N/A            |
| Pending host        | `cursor` pending, first call (refused `HOST_NOT_ENABLED`) | one notice with the pending text; click opens AI Agent Access; the refusal is unchanged | N/A            |
| Revoked host        | `codex-cli` revoked                                       | no notice                                                                               | N/A            |
| Access off          | `mcp_enabled` false                                       | no notice                                                                               | N/A            |
| Stopped before gate | first frame rate-limited or invalid                       | no notice; the next call that reaches the gate fires it                                 | N/A            |
| Window closed       | app in tray, notice clicked                               | window shown; the linked panel opens                                                    | N/A            |
| Unsupported         | `Notification.isSupported()` false                        | no notice, call unaffected                                                              | N/A            |
| Notifier throws     | fault injected                                            | call result and timing unaffected; error logged                                         | logged         |
| French locale       | `app.getLocale()` = `fr-CH`                               | French text                                                                             | N/A            |

</frozen-after-approval>

## Code Map

- **Gate:** `src/electron/main/agentDispatcher/hostGrantGate.ts`.
  - :85-138: the `mcp_enabled` check is at :87-88. The state is read at :95 (`snapshots.read`). `none`/`pending` → `HOST_NOT_ENABLED` at :96-110; `revoked` → `CONSENT_REVOKED`.
  - Expose the decided state to the notifier without changing the decision.
- **Dispatcher:** `agentDispatcher.ts` `dispatch()` :340-411 (gate at :388); `installAgentDispatcher.ts` :49-72 shares `snapshots` between the gate, filter and auditor. Wire the notifier there.
- **Session context:** `ledgerConnection.ts` `contextOf(session)` gives `host_id` to the dispatcher. No session field is needed; the per-host last-call map lives in the notifier.
- **Existing notice pattern:** `agentLedgerLifecycle.ts` `notice()` :389-406 (`Notification.isSupported()` + `new Notification(...).show()` in a try/catch, with a `showNotice` seam :77).
- **Deep links:**
  - `src/electron/main/appLifecycle/backgroundMode.ts`: `openAgentActivity()` :195-205 and `showWindow()` :181-193. Add `openAgentAccess()` beside it, with the same show-then-send logic. The instance is `backgroundMode` in `src/main/index.ts:169`; inject it into the notifier.
  - New event: next to `OPEN_AGENT_ACTIVITY_EVENT` in `src/shared/ipcChannelAllowlist.ts` :102 / :151.
  - Renderer: a new hook beside `src/renderer/src/hooks/app/useOpenAgentActivity.ts`, mounted the same way, routing to Settings → Integrations → AI Agent Access via `pages/settings/settingsNavigation.ts`.
  - Story 71.6 (PR #1106) also edits `useOpenAgentActivity.ts` and `settingsNavigation.ts`. Keep the new code in its own files to make that merge trivial.
- **Locale precedent:** `src/electron/main/appLifecycle/trayMenu.ts` (`CATALOG` :19-32, `resolveTrayLocale` :34). Host ids are in `src/shared/agentSurface/agentSurfaceTypes.ts:18-29`.
- **Tests:** `tests/unit/electron/taskReminders.test.ts` :11-47 (`FakeNotification`), `tests/unit/electron/main/appLifecycle/backgroundMode.test.ts`, `tests/unit/electron/main/agentDispatcher/*`, `hostGrantGate.test.ts`, and integration `tests/integration/mcp/agentDispatcherLedger.integration.test.ts`.

## Tasks & Acceptance

**Execution:**

- [x] new `src/electron/main/agentNotice/firstCallNotice.ts` (+ en/fr catalog and host-name map) -- per-host quiet-gap tracking, the two texts, and the click to Agent Activity or AI Agent Access -- the notifier.
- [x] `hostGrantGate.ts`, `agentDispatcher.ts`, `installAgentDispatcher.ts`, `src/main/index.ts` -- grant state to the notifier, fire-and-forget wiring, `BackgroundMode` injection.
- [x] `backgroundMode.ts`, `ipcChannelAllowlist.ts`, preload/app events, new renderer hook -- the `app:open-agent-access` deep link.
- [x] Tests -- every I/O matrix row; the call result and timing are unchanged when the notifier is slow or throws; locale parity; the click path through `openAgentActivity`.

**Acceptance Criteria:**

- Given the app in the tray with the window closed, when an enabled host's first call arrives, then a native notice names the host and clicking it opens Agent Activity.
- Given a pending host, when its first call arrives, then the notice asks the user to review it and clicking it opens AI Agent Access.
- Given a notifier that hangs, when a first call arrives, then the call returns as fast as without the notifier.

## Verification

**Commands:**

- `CI=true npx vitest run tests/unit/electron tests/unit/architecture` -- expected: green
- `CI=true npx vitest run --project node-db tests/integration/mcp` -- expected: green
- `npm run typecheck && npm run lint && npm run check:circular` -- expected: clean

## Implementation Notes

- **Seam shape.** The gate records the grant state it decided each call on in the shared `hostGrantSnapshots` (`rememberDecision` / `decisionFor`, a `WeakMap` keyed on the dispatch context, beside the 72.4 admitted-snapshot map). The dispatcher's one new option, `onGateDecided(ctx)`, runs right after the gate check (admitted, refused or thrown) through `fireGateDecided`: never awaited, a sync throw or a rejection logged as `Agent dispatcher: gate-decided notifier failed`. `installAgentDispatcher` wires it to `notifier.noteCall(ctx.host_id, snapshots.decisionFor(ctx) ?? null)`. `AgentCallGate.check`'s return type is unchanged.
- **Recorded state.** `none` turned pending is recorded as `pending`; `legacy-unnamed` with no grant as `none` (no pending row is created, so no notice). With `mcp_enabled` off (or unreadable) and on a gate throw, no grant is read, so the notifier gets `null`: it records the last-call time (the call reached the gate) and never fires. A `revoked` host's call also records the time without firing.
- **Notifier.** `src/electron/main/agentNotice/firstCallNotice.ts` (+ `firstCallNoticeMessages.ts`, the en/fr catalog and host-name map). `noteCall` is synchronous and catches everything. Shown notices are held in a set until clicked or closed so the click handler is not lost to GC. The title is "PersonalFLOW"; a body that starts with the `legacy-unnamed` phrase is capitalised ("An assistant (before upgrade) started using PersonalFLOW"). French uses the app's existing "Accès agent IA" label.
- **Deep link.** `BackgroundMode.openAgentAccess()` shares `showAndSend()` with `openAgentActivity()`. Renderer: `useOpenAgentAccess` (mounted in `App.tsx`) → `/settings` with `{ openAgentAccess: true }` router state (`pages/settings/agentAccessNavigation.ts`); `useAgentAccessRouterTarget` (one line in `pages/settings/index.tsx`) clears search, opens the `integrations` tab once per location entry and scrolls `[data-testid="mcp-settings-section"]` into view (retries while the tab renders). `useOpenAgentActivity.ts` and `settingsNavigation.ts` are untouched.

- **Review pass 1 (supersedes the "Recorded state" and "Notifier" notes above where they differ).**
  - Only `enabled`/`pending` calls record the last-call time. `null` (access off, gate throw) and `revoked` record nothing.
  - A host whose last notice was `pending` gets "started using" on its first `enabled` call, even inside the gap.
  - The time is stamped only after `show()` succeeds. The default clock is monotonic. Notices are released on `failed` as well as on click and close.
  - The dispatcher seam runs in `setImmediate`.
  - The AI Agent Access scroll retries for up to 10 s and is cancelled on unmount or location change.

## Spec Change Log

## Review Triage Log

Layers: blind hunter (BH), edge-case hunter (EC), verification gap (VG). Review iteration 0.

| #   | Layer  | Finding                                                                                                    | Verdict | Evidence                                                                 | Route                                                             |
| --- | ------ | ---------------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| 1   | BH, EC | Refused calls restart the quiet gap; a just-approved or re-enabled host's first real call gets no notice   | medium  | `noteCall` stamps before checking the kind; a test pins it               | intent renegotiated by Olivier (frozen block amended), then patch |
| 2   | EC     | Wall clock stepping back suppresses notices                                                                | low     | `pruneTimes`-style gap math on `Date.now`                                | patch (monotonic default)                                         |
| 3   | EC     | A throwing show leaves the host silenced for 30 min                                                        | low     | stamp precedes `new Notification` / `show()`                             | patch                                                             |
| 4   | BH, EC | Notices leak in the `live` set without `close` (no `failed` handler)                                       | low     | entries leave only on click/close                                        | patch                                                             |
| 5   | EC     | The seam runs synchronously in the call's turn                                                             | low     | not awaited, but executed inline; a blocking show delays the call        | patch (`setImmediate`)                                            |
| 6   | BH, EC | Scroll to AI Agent Access gives up after 1 s while a fresh window's Settings loads; timers not cancelled   | medium  | 20×50 ms retry; window-closed is the main scenario                       | patch                                                             |
| 7   | VG     | Once-per-location guard tested only with stable callbacks; real page would lock on Integrations without it | medium  | probe test cannot fail on guard removal                                  | patch (real-page test)                                            |
| 8   | VG     | Preload allowlist entry for `app:open-agent-access` unasserted                                             | medium  | removing it silently kills routing; no test fails                        | patch                                                             |
| 9   | BH     | English pending text lacks a full stop; French wording awkward                                             | low     | copy                                                                     | patch                                                             |
| 10  | BH     | Error logs lack `host_id` / kind                                                                           | low     | direct correction                                                        | patch (with 3, 5)                                                 |
| 11  | VG     | Root wiring (`src/main/index.ts` notifier, `App.tsx` listener) untested                                    | medium  | no composition-root harness; 70.6 shares the gap                         | defer DW-370 (renumbered from DW-356, DW-365)                     |
| 12  | BH     | Notice can appear before the call's audit row                                                              | low     | fires after the gate, before audit; Agent Activity live-refreshes (71.6) | reject                                                            |
| 13  | BH     | "Started using" also shown when the admitted host's call is then refused `TOOL_OFF`                        | low     | the host did start interacting; wording holds                            | reject                                                            |
| 14  | BH     | Grant state passed via a `WeakMap` keyed on `ctx`, not the gate result                                     | low     | no seam copies `ctx`; no named breakage today                            | reject                                                            |
| 15  | BH     | Deep link carries no `host_id` to highlight the row                                                        | low     | enhancement beyond the frozen intent                                     | reject                                                            |
| 16  | BH     | Router-target logic duplicates 70.6's helper                                                               | low     | kept apart on purpose to keep the 71.6 merge trivial; fold after merge   | reject                                                            |
| 17  | BH     | `hostNames` duplicated in en and fr                                                                        | low     | parity test guards drift                                                 | reject                                                            |
| 18  | BH     | Tracker in-progress vs spec in-review                                                                      | false   | tracker and spec flip together at step 5                                 | reject                                                            |
