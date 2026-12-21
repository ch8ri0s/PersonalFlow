---
title: 'Story 70.5 — Claude Desktop, Cursor and other MCP agents use the running app too'
final_revision: 16b07f2493c0496fe142b67412e1c1b21743f235
type: 'feature'
created: '2026-11-23'
status: 'done'
baseline_commit: '1f0d5b1917283d442266579717f6753e46d633c0'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-70-context.md'
  - '{project-root}/src/electron/CLAUDE.md'
  - '{project-root}/tests/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The ledger (70.1) authenticates sessions and its dispatcher (70.2, 71.3, 72.4, 72.5) serves the read tools, but no host-facing process talks to it. Every MCP host still spawns `dist-mcp/mcp/server.js`, the headless server that opens SQLite itself (a second opener, AD-2).

**Approach:** Build a stdio proxy: one pure-JS esbuild bundle written to `dist-mcp/mcp/server.js`. It terminates MCP (`2025-11-25` and `2026-07-28`) and serves `tools/list` from a build-time catalog snapshot plus a proxy-side `start-personalflow`. It reads the descriptor named by `--descriptor`, runs the mutual-HMAC `hello` as `--host` (default `legacy-unnamed`) and `--profile` (default `full`), and relays each `tools/call` as one ledger `call`. A missing ledger gives `LEDGER_NOT_RUNNING`. The headless server moves to its own entry and stays until 70.8. The AI Agent Access panel gains Claude Code and Codex snippets rendered by `mcpLaunchConfig.ts`.

**Decisions (user, 2026-11-23, "Recommandations": option A on each question; the listed design decisions stand):**

- **D1 Headless entry.** The headless server moves to `src/mcp/headlessServer.ts` → `dist-mcp/mcp/headlessServer.js`. Only `npm run start:mcp` and an explicit config reach it. **Consequence, stated plainly: on the default config (and every old config that points at `server.js`) agents are read-only until Epic 77, unless the explicit headless entry is configured.** With the app closed they get `LEDGER_NOT_RUNNING`. The program's readiness note is amended to say so ("amended by user decision 2026-11-23").
- **D2 Disabled marker.** While the app runs with `mcp_enabled` off (and holds the single-instance lock), it writes `{version: 1, pid}` (`0600`, no key, endpoint or other secret) as `agent-ledger-disabled.json` beside the descriptor. It removes the marker when it binds (access on), in `before-quit` (synchronously, with the descriptor) and when it unbinds for any reason other than `disabled`. At boot it rewrites or removes the marker, so a crash leftover is corrected on the next launch. The proxy returns `MCP_DISABLED` when no live ledger answers and a valid marker names a pid that `process.kill(pid, 0)` reports as alive. A dead pid (`ESRCH`), a pid owned by another user (`EPERM`) or an invalid marker resolves to `LEDGER_NOT_RUNNING`. A pid reused by an unrelated process of the same user resolves to `MCP_DISABLED`. Both outcomes are refusals: a stale marker can only change which refusal is returned, never grant access. A session that receives `notify disabled` also returns `MCP_DISABLED` until a later reconnect succeeds. This changes how the AC is met, not its wording.
- **D3 Launch, not tray.** `start-personalflow` launches the app normally (window shown). The tray and a hidden start belong to 70.6. The epic AC is amended in this PR with a pointer to 70.6 ("amended by user decision 2026-11-23"), and a DW entry hands the hidden start to 70.6.
- **D4 Snippets.** The Claude Code and Codex snippets pass `--host claude-code` / `--host codex-cli`. The panel notes that a named assistant works once it is enabled (71.4). The generic `mcp.json` snippet stays, proxy-shaped and without `--host` (`legacy-unnamed`).
- **D5 Wiring deferrals.** The e2e covers everything below the `src/main/index.ts` call sites. The two wiring DW entries are re-pointed to a Playwright launch smoke test.
- **D6 Windows.** The ledger never listens on Windows (70.1 Windows half deferred), so no descriptor or marker exists there. On `win32` the proxy reads neither file and returns `LEDGER_NOT_RUNNING` (fail closed); `start-personalflow` still launches the app. The owner and mode checks are POSIX-only, and the Windows-half story defines Windows checks with the pipe DACL.

## Boundaries & Constraints

**Always:**

- **Bundle:** a single CJS file for Node ≥22. No native module, no `.node` file, no SQLite package. No module under `src/services`, `src/repositories`, `src/database` or `src/main/db`, and no catalog handler. A bundle check fails the build on any of these.
- **SDK:** pin the SDK line that serves both revisions exactly in `package.json` (`@modelcontextprotocol/server` `2.4.0`: its schemas know `2026-07-28` and `server/discover`; the 1.x line stops at `2025-11-25`). `@modelcontextprotocol/sdk` 1.x stays for the headless server until 70.8.
- **stdio:** `stdioGuard.install` is the proxy's first import. Only JSON-RPC goes to stdout. Logs go to stderr as fixed English lines with the tool name and outcome. A log line never carries arguments, results, the key or the descriptor contents.
- **Untrusted input:** descriptor contents, ledger frames, and the host's `tools/call` name and arguments are untrusted.
  - The descriptor must parse to `{version: 1, endpoint, key: 64 hex chars}`, be a regular file (not a symlink) owned by the current user with mode `0600`, and be at most 4 KiB. Anything else counts as not running.
  - Ledger frames are capped at 1 MiB. A malformed or oversized frame closes the connection, and the call returns `LEDGER_NOT_RUNNING`.
  - The ledger's `ledger_proof` is checked with `timingSafeEqual` before `proxy_proof` is sent.
  - `--host` must be a valid `AssistantHostId` and `--profile` a valid `AgentProfile`. An invalid value exits non-zero with a stderr message; it is never mapped to `legacy-unnamed`.
- **Calls:** the ledger connection is opened on the first call and never at connect. A dropped connection is re-opened on the next call, re-reading the descriptor. Calls on one connection run in order. A call with no reply within 30 s returns `TIMEOUT`. Nothing is ever retried, so a write is never retried either.
- **Relay:** ledger results go back to the host unchanged, including `_meta: {via: "PersonalFLOW"}`. Every error the proxy creates itself is an `agentErrorResult` with a typed code and the same `_meta`.
- **`PROTOCOL_MISMATCH`:** a refused `hello` with that code returns `PROTOCOL_MISMATCH`, and its text tells the user to restart the assistant so it picks up PersonalFLOW's updated connection.
- **`start-personalflow`:**
  - It acts only when called.
  - If a ledger answers, it returns success with "already running" and spawns nothing.
  - Otherwise it spawns `process.execPath` detached, with `ELECTRON_RUN_AS_NODE` removed from the child environment, and returns without waiting.
  - Under plain Node (development, no `process.versions.electron`) it spawns nothing and returns `NOT_AVAILABLE_TO_HOSTS`.
- **Snapshot:** `tools/list` = the ledger `catalog` for the declared profile (`ledgerCatalog()`, the same JSON Schema) plus `start-personalflow`. It is generated by a script into a committed JSON file. A parity test fails when the snapshot drifts from `ledgerCatalog()`.
- **Never wider:** the proxy adds no rights. The ledger re-validates and gates every call (70.2, 71.3). An unknown tool name is forwarded, so the ledger refuses and audits it.
- **Tests first** for every row of the matrix. The hostile cases run against a fake ledger over a real UDS in `mkdtemp`: tampered proof, oversized frame, wrong descriptor mode, owner or symlink, garbage JSON, and a reply to an unknown id.

**Never:**

- Open, require or locate the database in the proxy. No env-based descriptor path, and no network listener.
- Launch the app at connect or on any call other than `start-personalflow`.
- Remove or change the headless server's behaviour (70.8), or change the ledger wire, `hello`, the dispatcher or its gates.
- Ship 70.4 (queue bound), 70.6 (the tray, `notify` handling beyond the `MCP_DISABLED` row, reconnect after an update) or the full 69.10 snippet set.

## I/O & Edge-Case Matrix

| Scenario           | Input / State                                         | Expected                                                          | Error handling                      |
| ------------------ | ----------------------------------------------------- | ----------------------------------------------------------------- | ----------------------------------- |
| Read, app up       | `tools/call find-contacts`, host enabled              | the ledger result, seeded data, `_meta.via`                       | N/A                                 |
| App down           | no descriptor, or `ECONNREFUSED`                      | `LEDGER_NOT_RUNNING`; `tools/list` still served from the snapshot | no spawn                            |
| Access off         | live marker (D2), or `notify disabled` on the session | `MCP_DISABLED`                                                    | no spawn                            |
| Stale marker       | marker pid dead (`ESRCH`/`EPERM`) or marker invalid   | `LEDGER_NOT_RUNNING`                                              | marker never trusted for access     |
| Windows            | `process.platform === 'win32'`                        | `LEDGER_NOT_RUNNING`; no descriptor or marker read                | N/A                                 |
| Old config         | `server.js`, no `--host`, old env vars                | runs as `legacy-unnamed`, profile `full`; env ignored             | N/A                                 |
| Bad `--host`       | `--host evil`                                         | exit 1, stderr message                                            | never `legacy-unnamed`              |
| Forged ledger      | `ledger_proof` mismatch                               | `LEDGER_NOT_RUNNING`; no `proxy_proof` sent                       | closed                              |
| Hostile descriptor | mode `0644`, symlink, other owner, bad JSON, >4 KiB   | `LEDGER_NOT_RUNNING`                                              | key never used                      |
| Slow ledger        | no reply within 30 s                                  | `TIMEOUT`; not retried                                            | later stray reply dropped           |
| Protocol           | ledger refuses `PROTOCOL_MISMATCH`                    | `PROTOCOL_MISMATCH`, "restart your assistant" text                | N/A                                 |
| Start, app down    | `start-personalflow`                                  | detached spawn, `ELECTRON_RUN_AS_NODE` stripped                   | spawn error → typed error, no stack |
| Start, app up      | `start-personalflow`                                  | "already running", no spawn                                       | N/A                                 |

</frozen-after-approval>

## Code Map

- `src/mcp/server.ts` -- headless entry. Rename it per D1 and keep `--install-skill` / `--print-skill`. The proxy also handles these two flags, through `src/mcp/skill/skillCli.ts`, which is pure.
- `src/mcp/stdioGuard.install.ts`, `stdioGuard.ts` -- pure, so the proxy reuses them. `tests/unit/mcp/stdioGuard.test.ts:88` names `src/mcp/server.ts`: add the proxy entry.
- `src/electron/main/agentLedger/helloHandshake.ts` -- `computeLedgerProof`, `computeProxyProof`, `proofsMatch`, `LEDGER_PROTOCOL_VERSION`, nonce format. `ledgerWire.ts` -- methods and `HELLO_REFUSED` `-32001` with `data.code`. `descriptorFile.ts` -- the on-disk shape. Move the pure proof and wire constants to `src/shared/agentLedger/` so the ledger and the proxy share one source. No behaviour change; ledger tests must stay green.
- `tests/unit/electron/main/agentLedger/ledgerTestClient.ts` -- client-side reference for the proxy's ledger client.
- `src/electron/main/agentDispatcher/ledgerCatalog.ts` -- `ledgerCatalog(profile)` is the snapshot source. It imports SDK 1.x `toJsonSchemaCompat`; that stays out of the bundle (the generator runs under tsx).
- `src/shared/agentSurface/agentSurfaceTypes.ts` -- `isAssistantHostId`, `AGENT_ERROR_CODES` (`LEDGER_NOT_RUNNING`, `TIMEOUT` already exist), `agentErrorResult`. `src/mcp/catalog/types.ts` -- `isAgentProfile`. Both are pure. `src/mcp/catalog/responseFilter/envelope.ts` -- the `_meta` marker to reuse.
- `src/electron/main/agentLedger/agentLedgerLifecycle.ts:171,256` -- the `disabled` unbind and the `before-quit` discard. The D2 marker goes here.
- `src/electron/mcp/mcpLaunchConfig.ts` -- `resolveMcpLaunchConfig` (args already carry `--descriptor`). Add `--host` / `--profile` builders, `buildClaudeCodeSnippet`, `buildCodexSnippet`. Drop the DB env (`PERSONALFLOW_MCP`, `PERSONALFLOW_DB_PATH`, `ELECTRON_USER_DATA`) from proxy snippets; keep `ELECTRON_RUN_AS_NODE` when packaged. Tests: `tests/unit/electron/mcpPackaging.test.ts`.
- `src/electron/handlers/migrated/settingsHandlers.ts:465-479` + `SettingsService.getDatabaseInfo` -- add the two snippet strings to the existing response. No new channel.
- `src/renderer/src/components/settings/panels/MCPSettingsSection.tsx` / `.parts.tsx` (`AgentAccessConfigSnippet`) -- render the copyable snippets through i18n (`en.json` + every locale). The file is 331 lines: stay under `check:components`.
- `package.json` `build:mcp` -- after `tsc`, run `scripts/build-mcp-proxy.cjs` (esbuild API, metafile) and then the bundle check. Exclude `src/mcp/proxy` from `tsconfig.mcp.json`. `electron-builder.config.cjs:66,140` already ships and unpacks `dist-mcp/**`.
- `scripts/start-mcp-server.cjs` -- point it at the headless entry (D1).
- `tests/integration/mcp/agentDispatcherLedger.integration.test.ts` + `legacyHostGrant.ts` -- harness to extend for the e2e (node-db project).
- `tests/performance/agentDispatch.perf.test.ts` (`PF_AGENT_DISPATCH_PERF`) -- add the 70.2-deferred proxy case: 10k contacts, read ≤ 2 s through the proxy.

## Tasks & Acceptance

**Execution:**

- [x] `src/shared/agentLedger/{proof,wire}.ts` -- extract the pure proof and wire constants; the ledger imports them.
- [x] `src/mcp/proxy/{descriptorReader,ledgerClient,toolRelay,startPersonalflow,proxyArgs,catalogSnapshot.json,main}.ts` -- the proxy as specified. `main.ts` imports the stdio guard first.
- [x] `scripts/{generate-mcp-proxy-snapshot.ts,build-mcp-proxy.cjs,check-mcp-proxy-bundle.cjs}`, `package.json` (pinned `@modelcontextprotocol/server@2.4.0`, `build:mcp`, `mcp:snapshot:gen`), `tsconfig.mcp.json` -- snapshot, bundle, bundle check.
- [x] `src/mcp/headlessServer.ts`, `scripts/start-mcp-server.cjs` -- headless move (D1).
- [x] `agentLedgerLifecycle.ts` + `applicationPaths.ts` -- disabled marker (D2).
- [x] `mcpLaunchConfig.ts`, `settingsHandlers.ts`, `SettingsService.ts`, `MCPSettingsSection*.tsx`, locales -- snippets.
- [x] `tests/unit/mcp/proxy/*.test.ts` -- every matrix row in-process (diff coverage counts in-process runs only), the hostile cases over a fake UDS ledger, and the stderr/stdout guard.
- [x] `tests/unit/mcp/proxy/catalogSnapshot.parity.test.ts`, `tests/unit/architecture/mcp-proxy-boundary.test.ts` -- snapshot parity; the proxy import graph reaches no forbidden layer.
- [x] `tests/integration/mcp/proxyLedger.e2e.integration.test.ts` -- builds the bundle and spawns it as a child. An MCP client over stdio negotiates `2025-11-25`, and a raw `2026-07-28` `server/discover` exchange runs. Then `tools/list` and a read against the real ledger server + dispatcher on a seeded DB: the answer matches the seed and carries `_meta.via` (closes 72.4 R4). App-down → `LEDGER_NOT_RUNNING`.
- [x] `tests/performance/agentDispatch.perf.test.ts` -- the proxy read case.
- [x] `deferred-work.md` -- close the 70.2 benchmark and `start-personalflow` entries; update the wiring entries (D5); add the 70.6 tray hand-off (D3).
- [x] `_bmad-output/planning-artifacts/epics/epic-70-agents-keep-working.md` (70.5 `start-personalflow` AC → "launches the app", with a pointer to 70.6 and "amended by user decision 2026-11-23") and `program-assistant-front-end.md` readiness note (default configs read-only until Epic 77 unless the explicit headless entry is configured, D1, same note).

**Acceptance Criteria:**

- Given `npm run build:mcp`, then `dist-mcp/mcp/server.js` is one file, and the bundle check fails if a forbidden module is injected (proved by a test).
- Given the AI Agent Access panel, then it shows copyable Claude Code and Codex snippets whose args carry `--host`, `--profile` and `--descriptor <path>`, all rendered by `mcpLaunchConfig.ts`.
- Given `npm run test:mcp` and `tests/integration/mcp`, then the headless server's behaviour is unchanged.

## Verification

**Commands:**

- `npm run build:mcp` -- expected: proxy bundle written, bundle check passes
- `SKIP_REBUILD=true npx vitest run tests/unit/mcp tests/unit/electron tests/unit/architecture` -- expected: green
- `npm run test:mcp && npx vitest run tests/integration/mcp` -- expected: green
- `npm run typecheck && npm run lint && npm run check:circular && npm run check:components && npm run check:repo-coverage && npm run check:sprint-status` -- expected: clean

**Environment:** the worktree's `node_modules` is a local overlay. It symlinks every top-level entry of the main checkout's `node_modules`, and only `@modelcontextprotocol/server` and `@modelcontextprotocol/core` 2.4.0 are real local copies. Never run `npm install`, `npm ci` or `npm rebuild` without `--package-lock-only`, because any of them would rewrite the shared tree. Record the dependency with `npm install --package-lock-only --save-exact @modelcontextprotocol/server@2.4.0`. Run tests with `npx vitest run …` (`SKIP_REBUILD=true`). Never use `native-cache-manager` or the wrappers that switch the native ABI. Do not commit, push, or edit `sprint-status.yaml`: the orchestrating session does that. Throwaway probes go in `.scratch/` (gitignored).

## Implementation Notes

- 2026-11-23, planning: SDK verified from the installed tarball. `@modelcontextprotocol/server` and `core` 2.4.0 are Apache-2.0; the MCP project is moving from MIT, and older contributions stay MIT. A live stdio probe (`serveStdio` + `McpServer`) answered `initialize` `2025-11-25`, plus `server/discover`, `tools/list` and `tools/call` with the `2026-07-28` per-request envelope (`supportedVersions: ["2026-07-28"]`). A tool result's `_meta.via` survived in both eras; under 2026 it is merged with `io.modelcontextprotocol/serverInfo`. The server's `dist` requires `@modelcontextprotocol/core/internal`, which the bundle must inline.
- 2026-11-23, build (implementation subagent `impl-70-5`):
  - **Proxy:** `src/mcp/proxy/` uses the 2.4.0 low-level `Server` behind `serveStdio`, with one `LedgerClient` per process.
  - **Bundle:** `dist-mcp/mcp/server.js` measures 898,223 bytes (one file, CJS, node22).
  - **Shared code:** proof and wire constants moved to `src/shared/agentLedger/`.
  - **D2 marker:** written in `agentLedger/disabledMarker.ts` and sequenced in `agentLedgerLifecycle.ts`.
  - **Snippets:** `getDatabaseInfo` takes an options object, because a fifth positional parameter would break `max-params`.
  - **Performance harness:** it had been broken since 71.3, 72.4 and 72.5 (the old `createAgentDispatcher` signature). It is rewired like the integration test and gains the proxy read case.
- 2026-11-23, orchestrator:
  - **Dependency type:** `@modelcontextprotocol/server` moved to `devDependencies`. esbuild inlines it, so electron-builder need not ship it; the packaging test pins it there.
  - **Lockfile:** it also gained the `hasInstallScript: true` field that npm writes for the root package's existing install script.
- 2026-11-23, review pass 1 patches (rows 1-8 of the triage log):
  - `start-personalflow` returns `MCP_DISABLED` and spawns nothing when access is off.
  - The descriptor and marker are opened with `O_NONBLOCK` (FIFO case).
  - The `--flag=value` form is parsed and validated.
  - A failing `--install-skill` exits 1 with a fixed line.
  - A timed-out call closes its connection.
  - Both proxy guards forbid `src/electron/**`, except `ipcSocket/frameReader.ts`.
  - New tests: the `start:mcp` target, and the marker round trip from writer to reader.
  - Bundle after the patches: 898,940 bytes.
- 2026-11-23, final verification:
  - **Green:** typecheck, lint, check:circular, check:components, check:repo-coverage and check:sprint-status. `build:mcp` passes its bundle check. `tests/unit/{mcp,electron,architecture}` pass (183 files, 2427 tests). `npm run test:integration` passes (155 files, 2261 passed, 18 skipped). The renderer settings tests pass (44), and `validate:i18n` passes. The proxy benchmark (`PF_AGENT_DISPATCH_PERF=1`) passes 5 of 5.
  - **Pre-existing, order-dependent failure:** `tests/unit/services/SettingsService.getDatabaseInfo.test.ts` fails when it runs in one vitest invocation with `tests/unit/handlers/settingsHandlers.database.test.ts`. The same pair fails the same way at the baseline `1f0d5b191`: 2 of its 3 then-existing cases, checked in a throwaway worktree. It passes alone (4 of 4). This change did not cause it.

## Spec Change Log

## Review Triage Log

Pass 1 (2026-11-23): Blind Hunter (BH), Edge Case Hunter (EC), Verification Gap (VG). Duplicate findings are merged by root cause.

| #   | Finding                                                                                                                | Verdict     | Evidence                                                                                                                                                                                            | Route          |
| --- | ---------------------------------------------------------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| 1   | `start-personalflow` spawns a second instance and says "starting" while the app runs with access off (EC, BH, VG)      | medium      | `startPersonalflow` decides only on `isRunning()`, which is false with no ledger bound. The frozen matrix row "Access off → `MCP_DISABLED`, no spawn" forbids it                                    | patch          |
| 2   | A timed-out call leaves the session open, so a stuck handler times out every later call with no reconnect (BH)         | medium      | `LedgerSession.request` drops only the pending id; the ledger serves one frame at a time (`ledgerConnection` queue)                                                                                 | patch          |
| 3   | `--host=cursor` (equals form) is ignored and runs as `legacy-unnamed` (EC)                                             | medium      | `flagValue` matches the bare flag only; this breaks "never mapped to `legacy-unnamed`" and could reach the enabled legacy grant                                                                     | patch          |
| 4   | A FIFO at the descriptor or marker path blocks the synchronous `open` and freezes the proxy (EC, BH)                   | low         | `openSync(O_RDONLY\|O_NOFOLLOW)` blocks on a FIFO before `isFile()`. The spec treats the descriptor as untrusted; adding `O_NONBLOCK` is a one-flag fix                                             | patch          |
| 5   | A failing `--install-skill` throws an uncaught exception with a stack trace (EC, BH)                                   | low         | `runProxy` calls `runSkillCommand` without a catch. The fix is a direct wrap                                                                                                                        | patch          |
| 6   | The proxy imports `src/electron/main/ipcSocket/frameReader`, and neither boundary guard forbids `src/electron/**` (BH) | low         | A future value import added to `frameReader` (logger, settings) would enter the bundle unflagged until the `electron` package itself appears                                                        | patch          |
| 7   | Nothing tests that `start:mcp` spawns the headless entry (VG)                                                          | medium      | `grep start-mcp-server tests` is empty. D1's explicit headless path could silently become the proxy                                                                                                 | patch          |
| 8   | Nothing ties the marker the app writes to the marker the proxy reads (VG, BH)                                          | medium      | Each side has its own tests, linked only by a constant and a hard-coded path. The e2e has no access-off case                                                                                        | patch          |
| 9   | `notify disabled` keeps `MCP_DISABLED` after the app quits (EC, BH)                                                    | low         | Real, but D2 (frozen) says the flag holds "until a later reconnect succeeds". The proxy still refuses either way; the fix edits the approved spec                                                   | reject         |
| 10  | `notify revoked` / `shutdown` are ignored by the proxy (EC)                                                            | false       | On revoke the ledger answers the next call `CONSENT_REVOKED` (`ledgerConnection`); on shutdown `closeAll` closes the socket and the session closes                                                  | reject         |
| 11  | A JSON-RPC error on `call` reads as `LEDGER_NOT_RUNNING` (EC, BH)                                                      | low         | The ledger sends `INTERNAL_ERROR` only as a last resort, because the dispatcher catches its own throws (70.2). No code in the closed typed set fits. Rare, and the fix needs a new mapping decision | reject         |
| 12  | A concurrent call shares the first caller's open deadline (EC)                                                         | low         | Concurrent calls start within milliseconds of each other; the difference is negligible                                                                                                              | reject         |
| 13  | `connected()` ignores a socket `error` with no `close` (EC)                                                            | false       | A Node `net.Socket` always emits `close` after `error`                                                                                                                                              | reject         |
| 14  | The marker is removed before the bind, so a failed bind reads as `LEDGER_NOT_RUNNING` (EC)                             | false       | With access on and no listener, "not running" is the true state; D2 never covers a failed bind                                                                                                      | reject         |
| 15  | On Windows the snippets cannot connect, and the shell quoting is POSIX (EC, BH)                                        | low         | The cause is the pre-existing 70.1 Windows half, so the fix belongs there                                                                                                                           | defer (DW-316) |
| 16  | The marker's temp file reuses the `.descriptor-` prefix (EC)                                                           | low         | Cosmetic; nothing cleans temp files by prefix                                                                                                                                                       | reject         |
| 17  | The D1 read-only regression has no in-app notice (BH)                                                                  | low         | It was a user decision, and the user was told. The PR body states it; Cut 1 releases as a whole, so no release ships between 70.5 and Epic 77                                                       | reject         |
| 18  | AppImage `process.execPath` is transient (BH)                                                                          | maybe-false | Pre-existing since #737; settled by packaging an AppImage                                                                                                                                           | defer (DW-317) |
| 19  | The `TIMEOUT` message hardcodes "30 seconds" (BH)                                                                      | low         | It matches the production constant; only tests shorten the timeout                                                                                                                                  | reject         |
| 20  | The panel still shows "Database location", and the renderer fallback builds its own command (BH)                       | low         | Both pre-existing; this diff only updates the fallback's arguments                                                                                                                                  | reject         |
