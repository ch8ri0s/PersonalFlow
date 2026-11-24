---
title: 'Story 70.6 — Turning access off, quitting or updating is handled cleanly'
type: 'feature'
created: '2026-11-24'
status: 'draft'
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

## Open Questions

1. **Quit while a call executes.** Should quit hold the exit (bounded) until an executing agent call finishes?
   - A: no. The exit timing stays as today, and the executing call's reply may be lost (`LEDGER_NOT_RUNNING`). Only reads are served until Epic 77. Add a DW entry so the first write story revisits it.
   - B: yes. Prevent the first `before-quit`, await the drain (≤ 5 s), then quit again. This also makes `shutdownServices` reliably awaited, but it changes every quit and interacts with `quitAndInstall` and Squirrel relaunch.
   - Recommendation: **A**.
2. **Keep-alive mechanism.** How does the app stay alive when the window closes?
   - A: hide the window (renderer kept; more memory while in the tray).
   - B: destroy the window and recreate it on Open. Lighter, but about a dozen modules (handlers, the OAuth callback server, the update and Gmail bridges) capture the window passed at registration (`registerHandlersWithFactory(services, window)`). Their events would go silently to a destroyed window, so they would all need re-pointing.
   - Recommendation: **A**.
3. **Windows.** The ledger does not listen on Windows yet (70.1 Windows half deferred).
   - A: follow the AC literally. With access on, Windows also stays alive in the tray, though no agent can connect there yet.
   - B: stay alive only where the ledger can serve. This relaxes the AC's "on any platform" until the Windows half lands.
   - Recommendation: **A**.
4. **Amend 70.5 D2's sticky proxy flag.** Today a proxy that received `notify disabled` answers `MCP_DISABLED` until a reconnect succeeds, even after the app quits (70.5 review row 9, rejected then because D2 was frozen).
   - A: the marker becomes the single source. The ledger writes it before notifying, and the proxy clears the flag on `notify shutdown` and whenever an open attempt finds neither descriptor nor marker. Quit while access is off then reads `LEDGER_NOT_RUNNING`. If the marker cannot be written, `LEDGER_NOT_RUNNING` is returned, which D2 already accepts.
   - B: keep D2 as is.
   - Recommendation: **A**.
5. **Second launch by the user.** Should a second launch (double-click while PersonalFLOW runs) behave differently from today?
   - A: the second instance quits silently and the running app shows and focuses its window. Today it shows the error box "PersonalFLOW Failed to Start" and exits 1.
   - B: change only the agent path (`--background`) and keep today's error for user launches.
   - Recommendation: **A**.
6. **Size.** This spec is about 3,000 tokens, above the 1,600 target.
   - A: keep one spec and one PR. Every piece is the same lifecycle, and the quitting flag couples close-to-tray, quit and update.
   - B: split into (i) tray, background start and single-instance handover, and (ii) the disable drain, the quit shutdown and the proxy retire.
   - Recommendation: **A**.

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

- [ ] `agentCallQueue.ts`, `agentSessionRegistry.ts`, `ledgerConnection.ts`, `agentLedgerServer.ts`, `agentLedgerLifecycle.ts` (+ unit tests). Implement the disable drain, the sync quit shutdown, the access-state getter and the marker-first order. Matrix rows Off, Off mid-call, Quit, Killed app.
- [ ] `agentCallAuditor.ts`, `ledgerCallHandler.ts`. `flush` returns its writes, and `stop` awaits them. Closes the 71.2 DW (quit does not await the summary).
- [ ] `ledgerClient.ts`, `startPersonalflow.ts` (+ tests). Retire on notify, decide the sticky flag (Q4), pass `--background`. Rows Back after quit, Background start.
- [ ] `appLifecycle/*.ts` (+ unit tests with a fake `app` / `BrowserWindow` / `Tray`). Rows Close, Update install, Second launch, Background start. Tests cover ordering: quitting flag before close, ledger sync step before every other quit step, ledger stop before `shutdownServices`.
- [ ] `src/main/index.ts`, `windowManager.ts`, `updateHandlers.ts`. Wiring only.
- [ ] `ipcChannelAllowlist.ts`, the preload event module, the renderer listener, settings router state, `en.json` / `fr.json` (renderer side) and the `tests/setup/vitest.setup.ts` i18n mock. Agent Activity.
- [ ] Real-UDS test: a child process binds a socket and writes a descriptor, then is SIGKILLed. The proxy client returns `LEDGER_NOT_RUNNING`. A new `AgentLedgerServer` recovers, and the client's next call succeeds with the new key.
- [ ] `tests/e2e/smoke/agent-background.spec.ts` (Linux CI) on the dev build. With access on, closing the window leaves the process alive with the window hidden. `app.quit()` then removes the descriptor. Closes the 70.1 "index.ts wiring untested" DW.
- [ ] `deferred-work.md`: close DW-315 and the 71.2 summary-flush entry. Add new DW ids (re-checked against `origin/dev` and open PRs before the push) for the Q1 residual, the Linux tray that has no StatusNotifier host (relaunch shows the window), and the non-template macOS tray icon.

**Acceptance Criteria:**

- Given access on and the window hidden to the tray, when an assistant calls, then the call is served; Quit from the tray stops serving with the quit sequence.
- Given `npm run test:mcp` and `tests/integration/mcp`, then existing proxy and ledger behaviour is unchanged apart from the rows above.

## Design Notes

Decisions not dictated by the epic:

- **D1** Close-to-tray hides rather than destroys (pending Q2). The tray exists only while the window is hidden.
- **D2** The access state is read synchronously from the last reconcile, because `close` needs a synchronous answer. Fail closed means today's close behaviour.
- **D3** Disable drains: queued calls are answered `MCP_DISABLED` instead of being silently dropped, and executing replies are delivered. The cap is 30 s, the same as the proxy's call timeout.
- **D4** Quit answers queued calls `LEDGER_NOT_RUNNING` and does not await the executing call (pending Q1).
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

**Environment:** `node_modules` is a symlinked overlay shared with other sessions. Never run `npm install`, `npm ci` or `npm rebuild`, or the native-ABI-switching wrappers. Test against the dev build only, and stop every instance you start.

## Implementation Notes

## Spec Change Log

## Review Triage Log
