---
title: 'Story 70.6 — Turning access off, quitting or updating is handled cleanly'
final_revision: 280c2386573902658b63c64a6ec1484809a0f23d
type: 'feature'
created: '2026-11-24'
status: 'done'
baseline_commit: '4a0792319b94e54c3688aa94e268cead20964cbd'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-70-context.md'
  - '{project-root}/src/electron/CLAUDE.md'
  - '{project-root}/src/renderer/CLAUDE.md'
  - '{project-root}/tests/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** With agent access on, closing the last window still quits PersonalFLOW on Windows and Linux, so the assistant is cut off. Turning access off closes every ledger connection at once: the reply of a call already executing is dropped, and the proxy reports `MCP_DISABLED` for a call that ran. On quit, the `shutdown` notify is sent from an async step Electron does not wait for. `quitAndInstall` closes windows before `before-quit` fires. A second launch (user or `start-personalflow`) shows "PersonalFLOW Failed to Start" instead of handing over. `start-personalflow` always opens a window (DW-315).

**Approach:** While access is on, closing the main window hides it and shows a minimal tray (Open PersonalFLOW, Agent Activity, Quit). Turning access off drains: queued and new calls answer `MCP_DISABLED`, executing calls finish and deliver their replies, then the sessions close. Quit and update run one synchronous ledger shutdown first: `notify shutdown`, refuse new calls, remove descriptor, socket and marker. The single-instance lock is taken before any window exists, and a second instance hands over and quits. `start-personalflow` launches with `--background`: the window stays hidden and the tray shows when access is on.

**Decisions (Olivier, 2026-11-24, "Recommandations": option A on each question; D1–D9 in Design Notes stand):**

- **Q1 Quit does not wait** for an executing agent call. Exit timing stays as today; that call's reply may be lost and the proxy returns `LEDGER_NOT_RUNNING`. Only reads are served until Epic 77. A new DW entry asks the first write story to revisit it.
- **Q2 Keep-alive hides the window** (the renderer stays alive); nothing destroys and recreates it.
- **Q3 Windows stays alive in the tray too** when access is on, per the AC "on any platform", although the ledger does not listen on Windows yet.
- **Q4 The marker is the single source for "disabled"** (amends 70.5 D2). The ledger writes it before notifying. The proxy's notify flag is cleared on `notify shutdown` and whenever an open attempt finds neither a descriptor nor a live marker, so quitting while access is off reads `LEDGER_NOT_RUNNING`.
- **Q5 A second instance quits silently** and the running app shows and focuses its window, unless the argv carries `--background`.
- **Q6 One spec, one PR.**

## Boundaries & Constraints

**Always:**

- **Access state, sync.** The lifecycle keeps `isAgentAccessOn()`: true only when the last reconcile read `mcp_enabled === true`. Before services are ready, or when the setting is unreadable, it is false and today's close behaviour applies (fail closed).
- **Close to tray.** The main window's `close` is prevented and the window hidden only when access is on and no quit is in progress. The tray exists exactly while the window is hidden this way, or by a background start, and is destroyed when the window is shown. `activate` (macOS dock) and Open PersonalFLOW show and focus the window. Quit calls `app.quit()`. Agent Activity shows the window and opens Privacy → Audit Log, today's Agent Activity target, through one new main → renderer event. Tray labels come from a main-process en/fr catalog keyed on `app.getLocale()`, as in `taskReminderMessages.ts`. The icon is the app icon, embedded as base64 PNG data, so packaging is unchanged.
- **Access off is unchanged when off.** With access off, `window-all-closed` keeps today's per-platform behaviour.
- **Quitting flag.** `beginAppQuit()` sets it before any window closes: first in `before-quit`, and in `version:install` just before `quitAndInstall`. While it is set, `close` is never prevented and `window-all-closed` does nothing.
- **Turning access off (`stop('disabled')`), in this order:**
  1. Write the disabled marker.
  2. Stop accepting connections and remove the descriptor.
  3. Send `notify disabled` to every session and mark it disabled.
  4. Queued calls not yet started are answered `MCP_DISABLED` at once, with their slots released. Any later `call` frame is answered `MCP_DISABLED` inline and never queued.
  5. Executing calls run to completion and their replies are written. The wait is capped at `LEDGER_CALL_TIMEOUT_MS` (30 s). After that the sessions close, the listener closes and the socket is unlinked.

  Calls whose gate runs after the setting write already get `MCP_DISABLED` from `hostGrantGate` (re-read per call). No `call` starts its tool after the switch is off.

- **Quit / update (`discardAgentLedgerFilesSync`, synchronous, first).**
  - It sets `shuttingDown`.
  - Every session, including those of a server still draining a disable, gets `notify shutdown` written synchronously and is marked shutting down. Queued calls are answered `LEDGER_NOT_RUNNING` and never run. Later `call` frames are answered `LEDGER_NOT_RUNNING` inline.
  - It stops accepting connections and removes the descriptor, the socket and the marker (as today).
  - The executing call is not awaited. It may finish and reply before exit. Otherwise the proxy returns `LEDGER_NOT_RUNNING`.
  - The async `stopAgentLedger()` then closes sessions and awaits the coalesced audit summary writes. `before-quit` awaits it before `shutdownServices()`.
- **Proxy.** On `notify disabled` or `notify shutdown`, the session is retired: no new request goes on it, pending replies still resolve until the socket closes, and the next call opens a fresh session and re-reads the descriptor. The proxy never exits on a ledger event; it exits only on stdin end or a signal, as today.
- **Background start.** `--background` in argv creates the main window with `show: false`. Once the first reconcile resolves: access on → stay hidden and show the tray. Access off, unreadable, or service init failed → show the window. `start-personalflow` passes `--background` and keeps `ELECTRON_RUN_AS_NODE` stripped.
- **Single instance.** In production (the predicate `InitializationManager` uses), `requestSingleInstanceLock()` runs before `whenReady` work. A secondary instance calls `app.quit()` before creating any window, binding anything or touching ledger files. The primary's `second-instance` handler shows and focuses the window unless the argv carries `--background`.
- **Crash or kill.** A leftover descriptor, socket or marker from a killed process resolves to `LEDGER_NOT_RUNNING` in the proxy. The next launch clears it (probe-then-unlink, fresh descriptor and key).
- **Tests first,** structural, with fake timers and no wall-clock thresholds. Lifecycle ordering is tested through extracted modules with injected Electron seams. A real-UDS test kills a child ledger with SIGKILL.

**Never:**

- Change update channels, `autoDownload`, `autoInstallOnAppQuit`, signing, electron-builder config or release workflows. The only update-path change is `beginAppQuit()` before `quitAndInstall`.
- Change the wire protocol version, `hello`, the dispatcher pipeline or gate order, or the 32-call bound.
- Keep the listener open while access is off, or serve any call from a session after its `disabled` / `shutdown` notify.
- Add a TCP listener, touch real host config files, or launch the installed app in tests.

## I/O & Edge-Case Matrix

| Scenario           | Input / State                 | Expected                                                                                | Error handling                        |
| ------------------ | ----------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------- |
| Close, access on   | last window closed            | window hidden, tray shown, process alive, ledger keeps serving                          | N/A                                   |
| Close, access off  | last window closed            | today's behaviour (Win/Linux quit, macOS stays)                                         | unreadable setting = off              |
| Off, idle sessions | toggle off                    | each session gets `notify disabled`; next call `MCP_DISABLED`; proxy stdio stays open   | marker written before notify          |
| Off mid-call       | 1 executing, 3 queued         | executing reply delivered; 3 queued → `MCP_DISABLED`; tools never start                 | drain capped at 30 s                  |
| Quit               | sessions open                 | sync `notify shutdown`; descriptor, socket, marker gone; proxies → `LEDGER_NOT_RUNNING` | queued → `LEDGER_NOT_RUNNING`         |
| Update install     | `version:install`             | quitting flag before windows close; same as Quit                                        | close never prevented                 |
| Back after quit    | app relaunched, new key       | next proxy call re-reads descriptor, succeeds, no host restart                          | N/A                                   |
| Killed app         | SIGKILL, files left           | proxy `LEDGER_NOT_RUNNING`; next launch recovers                                        | stale marker never grants             |
| Second launch      | instance running              | secondary quits silently; no second ledger; primary shows window                        | `--background` → primary stays hidden |
| Background start   | `--background`, access on/off | on: hidden + tray; off/unreadable/init failure: window shown                            | N/A                                   |

</frozen-after-approval>

## Code Map

- `src/electron/main/agentLedger/agentLedgerLifecycle.ts`
  - `reconcile` (L177): record the access state and write the marker before `unbind('disabled')`.
  - `discardAgentLedgerFilesSync` (L110): add the sync shutdown and track a `stopping` server.
  - `stopAgentLedger` (L121): await the flush.
- `agentLedgerServer.ts`
  - `stop` (L185): split into `beginShutdownSync()` / `beginDisable()` / drain / close.
  - `discardFilesSync` (L175).
  - `STOP_DRAIN_MS`.
- `ledgerConnection.ts`
  - `admitCall` (L289), `dispatch` (L325): the per-session `ending` state answers `MCP_DISABLED` or `LEDGER_NOT_RUNNING`.
  - `writeFrame` already skips ended sockets.
- `agentCallQueue.ts`:
  - `dropSession` (L75) becomes answer-then-drop: each queued call needs a refusal callback.
  - Add `executingFor(session)` / `whenIdle(session)` for the drain.
- `agentSessionRegistry.ts`: `closeAll` (L71) splits into notify-and-mark then close.
- `src/electron/main/agentDispatcher/agentCallAuditor.ts:147-188`: `flush` returns the summary-write promises (`void writeSummary` today). The `flush?` return type in `ledgerCallHandler.ts` becomes `void | Promise<void>`.
- `src/mcp/proxy/ledgerClient.ts`:
  - `onNotify` (L381) retires the session on `disabled` / `shutdown`.
  - `LedgerSession` gets a `retired` flag that `ensureSession` honours.
  - Sticky flag per Q4.
- `src/mcp/proxy/startPersonalflow.ts:102`: pass `['--background']`. Update the header comment (D3 of 70.5 superseded).
- `src/main/index.ts`
  - Early lock and secondary quit at module level, with a guard in `whenReady`.
  - `createWindow({ show })`.
  - `activate` shows a hidden window.
  - `window-all-closed` delegates.
  - `before-quit` calls `beginAppQuit()` first and awaits the ledger stop before `shutdownServices`.
  - After `startAgentLedger` resolves, call the background reveal.
  - The init-failure branch reveals the window.
- New `src/electron/main/appLifecycle/`, with Electron injected and no `index.ts` logic (coverage excludes it):
  - `backgroundMode.ts`: quitting flag, close-to-tray decision, tray show/hide, background reveal, `second-instance` handler.
  - `trayMenu.ts`: menu template and labels.
  - `trayIconData.ts`: base64 of `assets/icon_16x16.png` and `icon_32x32.png`.
  - `quitSequence.ts`: ordered quit steps.
- `src/electron/windowManager.ts:137`: `createWindow` takes `{ show?: boolean }` (default true).
- `src/electron/handlers/migrated/updateHandlers.ts:281`: `beginAppQuit()` before `quitAndInstall`.
- `src/shared/ipcChannelAllowlist.ts` `IPC_EVENT_CHANNELS`: add `app:open-agent-activity`.
- Renderer: a root listener (preload `on`) routes to Settings and calls `navigateToPrivacyAudit()` once the page is mounted, via router state read by `pages/settings/useSettingsNavigateListener.ts`.
- `src/main/initialization/InitializationManager.ts:337-407`: unchanged; the implementer verifies that a second `requestSingleInstanceLock()` in the primary returns true (Electron checks `HasSingleInstanceLock` first).
- Tests to extend:
  - `tests/unit/electron/main/agentLedger/{agentLedgerLifecycle,agentLedgerServer,agentLedgerQueue,agentCallQueue}.test.ts` and `ledgerTestClient.ts` (real UDS in `mkdtemp`).
  - `tests/unit/mcp/proxy/{ledgerClient,startPersonalflow,proxyServer}.test.ts`, `fakeLedger.ts`.
  - `tests/integration/mcp/proxyLedger.e2e.integration.test.ts` (built bundle against the real ledger): add quit → relaunch → success.

## Tasks & Acceptance

**Execution:**

- [x] `agentCallQueue.ts`, `agentSessionRegistry.ts`, `ledgerConnection.ts`, `agentLedgerServer.ts`, `agentLedgerLifecycle.ts` (+ unit tests). Implement the disable drain, the sync quit shutdown, the access-state getter and the marker-first order. Matrix rows Off, Off mid-call, Quit, Killed app.
- [x] `agentCallAuditor.ts`, `ledgerCallHandler.ts`. `flush` returns its writes, and `stop` awaits them. Closes the 71.2 DW (quit does not await the summary).
- [x] `ledgerClient.ts`, `startPersonalflow.ts` (+ tests). Retire on notify, apply the Q4 flag rule, pass `--background`. Rows Back after quit, Background start.
- [x] `appLifecycle/*.ts` (+ unit tests with a fake `app` / `BrowserWindow` / `Tray`). Rows Close, Update install, Second launch, Background start. Tests cover ordering: quitting flag before close, ledger sync step before every other quit step, ledger stop before `shutdownServices`.
- [x] `src/main/index.ts`, `windowManager.ts`, `updateHandlers.ts`. Wiring only.
- [x] `ipcChannelAllowlist.ts`, the preload event module, the renderer listener, settings router state, `en.json` / `fr.json` (renderer side) and the `tests/setup/vitest.setup.ts` i18n mock. Agent Activity.
- [x] Real-UDS test: a child process binds a socket and writes a descriptor, then is SIGKILLed. The proxy client returns `LEDGER_NOT_RUNNING`. A new `AgentLedgerServer` recovers, and the client's next call succeeds with the new key.
- [x] `tests/e2e/smoke/agent-background.spec.ts` (Linux CI) on the dev build. With access on, closing the window leaves the process alive with the window hidden. `app.quit()` then removes the descriptor. Closes the 70.1 "index.ts wiring untested" DW.
- [x] `deferred-work.md`: close DW-315 and the 71.2 summary-flush entry. Add new DW ids (re-checked against `origin/dev` and open PRs before the push) for the Q1 residual, the Linux tray that has no StatusNotifier host (relaunch shows the window), and the non-template macOS tray icon.

**Acceptance Criteria:**

- Given access on and the window hidden to the tray, when an assistant calls, then the call is served; Quit from the tray stops serving with the quit sequence.
- Given `npm run test:mcp` and `tests/integration/mcp`, then existing proxy and ledger behaviour is unchanged apart from the rows above.

## Design Notes

Decisions not dictated by the epic:

- **D1** Close-to-tray hides rather than destroys (Q2). The tray exists only while the window is hidden.
- **D2** The access state is read synchronously from the last reconcile, because `close` needs a synchronous answer. Fail closed means today's close behaviour.
- **D3** Disable drains: queued calls are answered `MCP_DISABLED` instead of being silently dropped, and executing replies are delivered. The cap is 30 s, the same as the proxy's call timeout.
- **D4** Quit answers queued calls `LEDGER_NOT_RUNNING` and does not await the executing call (Q1).
- **D5** `--background` is the hidden-start flag. A background start reveals the window when access is not confirmed on, so the app is never invisible without a tray.
- **D6** Agent Activity opens Privacy → Audit Log, the target the Settings "Agent Activity" entry uses until 71.6.
- **D7** Tray strings use a main-process en/fr catalog (precedent `taskReminderMessages.ts`). The icon is embedded base64, with no electron-builder change.
- **D8** `beginAppQuit()` before `quitAndInstall` is the only update-path change. Without it, close-to-tray would block the update's window close.
- **D9** One Playwright smoke spec covers the `index.ts` wiring that unit tests cannot reach.

## Verification

**Commands:**

- `SKIP_REBUILD=true npx vitest run tests/unit/electron tests/unit/mcp tests/unit/architecture` -- green
- `npm run build:mcp && npx vitest run tests/integration/mcp` -- green
- `npm run typecheck && npm run lint && npm run check:circular && npm run check:components && npm run check:sprint-status` -- clean
- `node scripts/diff-coverage.cjs --base origin/dev` -- ≥ 80 %

**Environment:** `node_modules` is a symlinked overlay shared with other sessions. Never run `npm install`, `npm ci` or `npm rebuild`, or the native-ABI-switching wrappers. Test against the dev build only, with its own user-data directory; never launch, quit or update the installed app, and stop every instance you start. Never touch real Claude Desktop / Cursor / Claude Code config files. Do not commit, push, or edit `sprint-status.yaml` (the orchestrating session does that). New DW ids are assigned by the orchestrating session: write new entries with placeholder ids `DW-326`, `DW-327`, ….

## Implementation Notes

- **Second lock call verified empirically.** The Playwright smoke spec runs with `NODE_ENV=test` (production predicate): `claimPrimaryInstance` takes the lock at module level, then `InitializationManager` calls `requestSingleInstanceLock()` again. Services initialised and the ledger bound (descriptor written), so the second call returned true. `InitializationManager` is unchanged.
- **`LEDGER_CALL_TIMEOUT_MS` moved** to `src/shared/agentLedger/wire.ts` so the ledger's drain cap and the proxy's call timeout share one constant; `ledgerClient.ts` re-exports it.
- **`--background`** lives in `src/shared/appLaunch.ts` (pure, proxy-bundle safe), shared by `startPersonalflow.ts` and `src/main/index.ts`.
- **Electron tray construction** is in `appLifecycle/electronTray.ts` (icon from `trayIconData.ts`, `Tray` + `Menu`), unit-tested with a mocked `electron`; `backgroundMode.ts` receives it as the `createTray` seam.
- **Hello audit flush too.** `LedgerAuditor.flush()` (70.1 hello refusals) now also returns its in-flight writes, and `AgentLedgerServer.stop()` awaits it with the call handler's flush, so the 71.2 DW closes for both auditors.
- **Router state through `navigateClassic`.** `navigateClassic(path, state?)` threads an optional router state to the registered router (`ClassicRouter.navigate(path, onCommitted?, state?)`); callers without state are unchanged. `useSettingsNavigateListener` applies the audit request once per location key, after its tab-reset effect.
- **Renderer copy (addition beyond the frozen scope).** One new key, `settings.integrations.mcp.keepsRunningInTray` (en/fr), shown in the AI Agent Access panel while access is on. After review row 10 it names the system tray and, on macOS, the menu bar, so it is accurate on every platform. The test i18n setup (`tests/setup/i18n-setup.ts`) loads `en.json` as its resources, so no separate mock entry is needed; `MCPSettingsSection.test.tsx` asserts the en.json text.
- **`openDevTools` is skipped for a hidden (background) window in dev**, so a background start shows no stray DevTools window.
- **DW ids (2026-11-24, before the PR).** origin/dev runs to DW-325 (#1088, now merged, held DW-320..322); no open PR adds a DW id. This story's entries are DW-326 (Q1 residual, also covering the audit-summary exit race), DW-327 (Linux without a StatusNotifier host) and DW-328 (macOS template icon).
- **Review pass 1 patches (rows 1–11):** late hello sessions are marked and notified with the registry's ending type; Agent Activity waits for `did-finish-load`; `activate` is ignored during a pending background start and during a quit, `second-instance` during a quit; the tray is created before the window hides (a tray failure lets the close proceed); Windows `query-session-end` / `session-end` mark the quit; a throwing `quitAndInstall` clears the flag (`cancelAppQuit`); win32 tray left-click opens the window; the lifecycle doc comment is corrected; the panel copy names the macOS menu bar; new tests for the hello-audit flush, the panel copy, the tray icon bytes, and three e2e cases (access-off marker, access-on descriptor and close-to-tray, `--background` with access off).

- **Final verification (2026-11-24, orchestrating session, after merging origin/dev `ea0088097`):**
  - `npm run typecheck`, `npm run lint`, `check:circular`, `check:components`, `check:repo-coverage`, `check:sprint-status`, `validate-ipc-contracts` (no new drift), `validate:i18n`: clean.
  - Unit: `tests/unit/{electron,mcp,architecture}`, update handlers, app hooks, stores, settings pages and renderer settings components: 204 files, 2796 tests pass.
  - `npm run build:mcp` (bundle check passes), then `tests/integration/mcp`: 8 files, 70 tests pass.
  - Playwright `tests/e2e/smoke/agent-background.spec.ts` on the dev build (macOS): 3 of 3 pass; no Electron process left.
  - `node scripts/diff-coverage.cjs --base origin/dev` on the committed diff: 99.6% of 267 changed lines; the one uncovered line is `windowManager.ts:181` (dev-only `openDevTools` guard). `mutation-diff`: no allowlisted file changed.

## Spec Change Log

## Review Triage Log

Pass 1 (2026-11-24): Blind Hunter (BH), Edge Case Hunter (EC), Verification Gap (VG). Duplicate findings are merged by root cause.

| #   | Finding                                                                                                                             | Verdict | Evidence                                                                                                                                                                                       | Route                                                                                                |
| --- | ----------------------------------------------------------------------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 1   | A connection mid-`hello` when access goes off or quit begins gets a session with no `ending`, and its calls are dispatched (BH, EC) | medium  | `LedgerConnection` keeps `deps.key`; `onHelloProof` added the session after `markEnding` ran. For `disabled` the gate still refused `MCP_DISABLED`; for `shutdown` calls could run during quit | patch: the registry remembers its ending type and marks + notifies late sessions; two real-UDS tests |
| 2   | Agent Activity event sent while the page is still loading is lost (BH, EC)                                                          | medium  | `showWindow().webContents.send` right after `createWindow`, or before the renderer booted on a background start                                                                                | patch: send on `did-finish-load` when `isLoading()`; tests                                           |
| 3   | macOS `activate` at first launch shows the window during a `--background` start (BH)                                                | medium  | Electron emits `activate` on first launch; `handleActivate` always called `showWindow`                                                                                                         | patch: ignored while the background start is pending; test                                           |
| 4   | `activate` / `second-instance` during a quit can create a new window (EC)                                                           | low     | No `appQuitting` check in either handler; direct fix                                                                                                                                           | patch: early return; tests                                                                           |
| 5   | A throwing `createTray` after hide leaves no window and no tray (EC)                                                                | medium  | `preventDefault` and `hide` ran before `showTray`                                                                                                                                              | patch: tray first, hide only once it exists; test                                                    |
| 6   | Windows logoff closes windows without `before-quit`; close-to-tray would block it (EC)                                              | medium  | Close handler only checked `appQuitting`                                                                                                                                                       | patch: `query-session-end` / `session-end` call `beginAppQuit`; test                                 |
| 7   | A throwing `quitAndInstall` leaves the quitting flag set (EC)                                                                       | medium  | The flag was never cleared, so close never hides and `window-all-closed` does nothing                                                                                                          | patch: `cancelAppQuit()` on throw; test                                                              |
| 8   | Left-click on the tray icon does nothing on Windows (BH)                                                                            | low     | Only `setContextMenu`; direct one-line fix                                                                                                                                                     | patch: win32 `click` opens the window; test                                                          |
| 9   | Lifecycle doc says the sync step runs before `quitAndInstall` (EC)                                                                  | low     | Only `beginAppQuit` runs there; the sync step runs in `before-quit`                                                                                                                            | patch: comment corrected                                                                             |
| 10  | Panel copy says "tray", which is the menu bar on macOS (BH)                                                                         | low     | Direct text correction                                                                                                                                                                         | patch: en/fr reworded                                                                                |
| 11  | Missing tests: hello-audit flush awaited by `stop`, panel copy, tray icon bytes, `index.ts` background/marker wiring (VG, BH)       | medium  | Dropping the awaits, the guard or the `settleBackgroundStart` calls left every test green                                                                                                      | patch: four test additions, three e2e cases                                                          |
| 12  | Re-enabling access during a drain waits up to 30 s (BH)                                                                             | low     | By design (D3): reconcile is serialized and the drain is capped at 30 s; rare and self-healing                                                                                                 | reject                                                                                               |
| 13  | A background start stays invisible if service init hangs (BH)                                                                       | low     | A hung init already breaks the app; relaunching (no `--background`) shows the window through `second-instance`; a timeout adds new behaviour                                                   | reject                                                                                               |
| 14  | Tray not refreshed when access changes while the window is hidden (BH, EC)                                                          | false   | `mcp_enabled` can only be written from the window (Settings); `stopAgentLedger` runs only at quit                                                                                              | reject                                                                                               |
| 15  | A quit cancelled after `before-quit` leaves the ledger stopped (BH)                                                                 | low     | Pre-existing: the old `before-quit` also stopped the ledger and services; no code vetoes a quit                                                                                                | reject                                                                                               |
| 16  | Tray language follows the OS, not the app setting (BH)                                                                              | low     | Decision D7 (precedent `taskReminderMessages.ts`)                                                                                                                                              | reject                                                                                               |
| 17  | DW closures claim more than the tests prove (BH)                                                                                    | low     | The e2e now asserts the marker after services are ready and its removal on quit, and the descriptor with access on (row 11); the summary exit race is recorded in DW-326                       | reject (covered by rows 11 and DW-326)                                                               |
| 18  | `second-instance` with `--background` ignores access-off (BH)                                                                       | false   | `start-personalflow` refuses `MCP_DISABLED` without spawning when the marker is live; a pending background start settles itself                                                                | reject                                                                                               |
| 19  | Tracker and spec status disagree; DW ids are placeholders (BH)                                                                      | false   | Process state, settled in the PR commit (spec `in-review`, tracker `review`, DW-326..328)                                                                                                      | reject                                                                                               |
| 20  | Spec claim "queued and new calls answer `MCP_DISABLED`" not held for late sessions (EC, claim)                                      | medium  | Same root cause as row 1                                                                                                                                                                       | patch (row 1)                                                                                        |
| 21  | Spec claim that update runs the sync ledger step "first" (EC, claim)                                                                | low     | For an update it runs in `before-quit`, after `quitAndInstall` closed the windows; the spec only requires `beginAppQuit` before `quitAndInstall`                                               | patch (row 9, comment)                                                                               |
