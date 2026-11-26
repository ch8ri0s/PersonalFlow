---
title: 'Story 71.9 — A host''s first call in a session raises a notice'
type: 'feature'
created: '2026-11-26'
status: 'draft'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-71-context.md'
  - '{project-root}/src/electron/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** An assistant can start reading the user's network with nothing visible happening: the ledger serves from the tray with the window closed, and the user learns about it only by opening the audit log (FR-15).

**Approach:** When a session's first call reaches the consent gate from an enabled or a pending host, main raises a non-blocking native notification that names the host. Clicking it opens Agent Activity through the existing tray deep link, which also works with the window closed. The notification is fired without awaiting, so it never delays the call.

## Boundaries & Constraints

**Always:**
- **Trigger.** The notice fires on the first call of a session whose host's grant state at the gate is `enabled` or `pending` (including `none` turned pending on first contact).
  - It fires at most once per session, tracked by a flag on the ledger session.
  - Calls stopped before the gate (bad envelope, unknown tool, audit not ready, rate-limited, busy) do not fire it and do not consume the flag.
  - A `revoked` host, or `mcp_enabled` off, never fires it.
- **Wiring.** The gate result carries the grant state to a new notifier seam in the dispatcher install. That is the only new seam, reusing the gate's existing `hostGrantSnapshots`. The notifier is called fire-and-forget after the gate decides, and any error is caught and logged. The call's result and timing never depend on it.
- **Click.** A click calls `BackgroundMode.openAgentActivity()`, the 70.6 tray path. It shows or creates the window and sends `app:open-agent-activity`.
- **Platform.** If `Notification.isSupported()` is false, the notice is skipped silently. The OS Do Not Disturb setting is respected by the OS itself.
- **Text.** A typed `Record<'en' | 'fr', …>` catalog keyed on `app.getLocale()`, as `trayMenu.ts` does, with a parity test. It includes a host-name map for every `ASSISTANT_HOST_IDS` entry; `legacy-unnamed` reads "an assistant (before upgrade)". The text says the host started using PersonalFLOW; it never names contacts or tools.
- **Testing.** Electron `Notification` and `BackgroundMode` are injected in tests (the `FakeNotification` pattern in `taskReminders.test.ts`).

**Never:**
- A modal, a sound of our own, a blocking await on the call path, or a change to the gate decision, the audit row or `hello`.
- A notification for every call.
- A new app-level notification setting.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Enabled first call | `claude-code` enabled, new session, first call | one notice naming Claude Code; the call result is unchanged | N/A |
| Second call | same session | no notice | N/A |
| Pending host | `cursor` pending, first call (refused `HOST_NOT_ENABLED`) | one notice naming Cursor; the refusal is unchanged | N/A |
| Revoked host | `codex-cli` revoked | no notice | N/A |
| Access off | `mcp_enabled` false | no notice | N/A |
| Stopped before gate | first frame rate-limited or invalid | no notice; the next call that reaches the gate fires it | N/A |
| Window closed | app in tray, notice clicked | window shown, Agent Activity opens | N/A |
| Unsupported | `Notification.isSupported()` false | no notice, call unaffected | N/A |
| Notifier throws | fault injected | call result and timing unaffected; error logged | logged |
| French locale | `app.getLocale()` = `fr-CH` | French text | N/A |

</frozen-after-approval>

## Open Questions

1. **How often per host.** The story says once per session, but a session is one proxy connection. Claude Code and Codex open a new connection per conversation, so an active user could get many notices a day. Options:
   - (a) Once per session, as written. The most visible; every new conversation notifies, which can feel noisy.
   - (b) Once per host per app run, then again only after that host has been quiet for, say, 30 minutes. Far fewer notices, but a second conversation started shortly after the first is not announced.
2. **What a pending host's notice says and opens.** A pending host's calls are refused until the user enables it, and Agent Activity cannot enable a host; only AI Agent Access can. Options:
   - (a) The same notice for every host, linking to Agent Activity, as written. Consistent, but a pending notice leads where the user can't act.
   - (b) Pending gets its own text ("Cursor wants to use PersonalFLOW — review it in AI Agent Access") and opens AI Agent Access. This needs a second deep link: a new `app:` event, plus routing to the AI Agent Access panel.

## Code Map

- **Gate:** `src/electron/main/agentDispatcher/hostGrantGate.ts`.
  - :85-138: the `mcp_enabled` check is at :87-88. The state is read at :95 (`snapshots.read`). `none`/`pending` → `HOST_NOT_ENABLED` at :96-110; `revoked` → `CONSENT_REVOKED`.
  - Expose the decided state to the notifier without changing the decision.
- **Dispatcher:** `agentDispatcher.ts` `dispatch()` :340-411 (gate at :388); `installAgentDispatcher.ts` :49-72 shares `snapshots` between the gate, filter and auditor. Wire the notifier there.
- **Session:** `src/electron/main/agentLedger/agentSessionRegistry.ts` `AgentSession` :21-38. Add the per-session first-call flag here, set where the notifier fires. `ledgerConnection.ts` `contextOf(session)` gives the context the dispatcher sees.
- **Existing notice pattern:** `agentLedgerLifecycle.ts` `notice()` :389-406 (`Notification.isSupported()` + `new Notification(...).show()` in a try/catch, with a `showNotice` seam :77).
- **Deep link:** `src/electron/main/appLifecycle/backgroundMode.ts` `openAgentActivity()` :195-205 and `showWindow()` :181-193. The instance is `backgroundMode` in `src/main/index.ts:169`; inject it into the notifier.
- **Locale precedent:** `src/electron/main/appLifecycle/trayMenu.ts` (`CATALOG` :19-32, `resolveTrayLocale` :34). Host ids are in `src/shared/agentSurface/agentSurfaceTypes.ts:18-29`.
- **Tests:** `tests/unit/electron/taskReminders.test.ts` :11-47 (`FakeNotification`), `tests/unit/electron/main/appLifecycle/backgroundMode.test.ts`, `tests/unit/electron/main/agentDispatcher/*`, `hostGrantGate.test.ts`, and integration `tests/integration/mcp/agentDispatcherLedger.integration.test.ts`.

## Tasks & Acceptance

**Execution:**
- [ ] new `src/electron/main/agentNotice/firstCallNotice.ts` (+ en/fr catalog and host-name map) -- builds and shows the notice; click opens Agent Activity -- the notifier.
- [ ] `hostGrantGate.ts`, `agentDispatcher.ts`, `installAgentDispatcher.ts`, `agentSessionRegistry.ts`, `src/main/index.ts` -- grant state to the notifier, a once-per-session flag, fire-and-forget wiring, `BackgroundMode` injection.
- [ ] Tests -- every I/O matrix row; the call result and timing are unchanged when the notifier is slow or throws; locale parity; the click path through `openAgentActivity`.

**Acceptance Criteria:**
- Given the app in the tray with the window closed, when an enabled host's first call arrives, then a native notice names the host and clicking it opens Agent Activity.
- Given a notifier that hangs, when a first call arrives, then the call returns as fast as without the notifier.

## Verification

**Commands:**
- `CI=true npx vitest run tests/unit/electron tests/unit/architecture` -- expected: green
- `CI=true npx vitest run --project node-db tests/integration/mcp` -- expected: green
- `npm run typecheck && npm run lint && npm run check:circular` -- expected: clean

## Implementation Notes

## Spec Change Log

## Review Triage Log
