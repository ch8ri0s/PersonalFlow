---
title: 'Story 70.1 — PersonalFLOW listens for agents on a private local connection (macOS/Linux)'
type: 'feature'
created: '2026-10-28'
status: 'in-progress'
baseline_commit: 'dcc9e38fc936f58ae2d910f9032114b40af0d8b4'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-70-context.md'
  - '{project-root}/src/electron/CLAUDE.md'
  - '{project-root}/docs/05-implementation/2026-05-19-mcp-exposed-kg-security-spec.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Agents will reach the live app through a stdio proxy (70.5). Today the app accepts no agent connection, so nothing authenticates a caller or proves the endpoint is private (AD-21).

**Approach:** When services are ready and `mcp_enabled` is on, Electron main binds a private Unix domain socket. It first writes a `0600` descriptor file holding the endpoint and a per-launch key. Each connection runs a mutual HMAC `hello` before anything else. A successful `hello` gets a ledger-minted session, and the listener keeps a per-session `notify` channel plus a revoke hook. Calls go to a pluggable handler that 70.2 will fill in.

**Decisions (Olivier, 2026-10-28):** this story covers macOS and Linux. On Windows the ledger refuses to listen and shows the fail-closed notice: no named pipe, and never Node's default DACL. The Windows pipe and its DACL are a separate story (deferred-work, 70.1 Windows half). Per-host revoke is exposed as a hook here; Epic 71's grants will call it. Work lands on branch `claude/70-1-agent-listener`, stacked on PR #1012.

## Boundaries & Constraints

**Always:**
- **Bind only after:**
  - `app.requestSingleInstanceLock()` succeeds;
  - services are ready (the `notifyRendererServicesReady` hook in `src/main/index.ts`);
  - `mcp_enabled` reads true (`readMcpEnabled`, which fails closed).
- **Endpoint:** a socket inside a `0700` directory under userData. When that path would exceed `sun_path` (104 bytes on macOS, 108 on Linux), use a short `0700` directory under `os.tmpdir()` named by a hash of userData. Make the directory `0700` before `listen` (umask or mkdir mode), never by chmod after bind. Check the owner and mode of an existing directory every time. If either is wrong, refuse.
- **Stale socket:** unlink an existing socket only when `connect()` to it fails with `ECONNREFUSED`.
- **Descriptor file:** written with mode `0600` before `listen`, holding `{ version, endpoint, key }`, where `key` is 32 CSPRNG bytes. The proxy gets its path as the launch argument `--descriptor <path>`, added in `resolveMcpLaunchConfig`, never through env. Remove both the descriptor and the socket on quit and on unbind.
- **Wire format:** newline-delimited JSON, capped at 1 MiB per frame, versioned, internal. It is neither MCP nor `kg:*`. The first frame must be `hello`. Any other frame before a successful `hello` closes the connection.
- **`hello` (mutual proof, single-use nonces):**
  1. The proxy sends `{protocol, host, profile, client_nonce}`.
  2. The ledger replies with a fresh `server_nonce` and `ledger_proof = HMAC(key, "ledger"|client_nonce|server_nonce)`.
  3. The proxy answers with `proxy_proof = HMAC(key, "proxy"|server_nonce|client_nonce)`.
  4. The ledger compares the proof with `timingSafeEqual` and replies `{session_id}`.

  Nonces are 32 bytes from a CSPRNG. A consumed `server_nonce` is refused as replayed. A `session_id` sent on the wire is ignored.
- **`hello` validation:** `protocol` other than N or N−1 returns `PROTOCOL_MISMATCH`. `host` must be a valid `AssistantHostId` and `profile` a valid `AgentProfile` (reuse 69.3's `src/shared/agentSurface` and `src/mcp/catalog`). A failure closes the connection before any call is read.
- **Audit:** a failed or replayed `hello` writes `data_access` with metadata `{ action: 'agent_hello_refused', host_id, host_authenticated: false, reason, at }` and no `session_id`. Coalesce it per `(host, reason)` within 10 seconds. A successful `hello` is audited with `host_id`, `session_id`, `profile` and `at`.
- **Sessions and revoke:** each connection holds its own session (FR-3).
  - `revokeHost(host_id)` sends `notify {type: 'revoked'}` to that host's sessions. Their next call returns `CONSENT_REVOKED`.
  - Turning `mcp_enabled` off notifies every session, closes them and unbinds. Turning it on binds. Both hook into the existing `mcp_*` path in `settingsHandlers.ts`.
- **Calls before 70.2:** `call` and `catalog` go to an injected handler. The default answers typed `TOOL_OFF` with "not served yet". `status` answers the ledger state.
- **Fail closed:** no TCP listener anywhere, Windows refuses, and any endpoint check that fails refuses to serve. The app shows a non-blocking Electron `Notification`. Main-process strings are English, as in the existing `dialog` calls.

**Never:**
- Change the macOS extension wire format or its App Group path. Share only the mechanics.
- Add a renderer IPC channel, a migration, a new `AuditEventType` member, a dispatcher, consent grants, or proxy code.
- Add a TCP or loopback fallback.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Happy hello | valid proofs, protocol N | `{session_id}`; success audited | N/A |
| Old protocol | protocol N−1 | accepted | N/A |
| Bad protocol | N−2 or N+1 | `PROTOCOL_MISMATCH`, connection closed | audited refused |
| Wrong key | `proxy_proof` mismatch | connection closed before any call | audited `host_authenticated: false` |
| Replay | reused `server_nonce` | refused as replayed, closed | audited, coalesced |
| Call before hello | first frame `call` | connection closed | audited refused |
| Revoke | `revokeHost('cursor')` with 2 sessions | both get `notify`; next call `CONSENT_REVOKED`; other hosts unaffected | N/A |
| Long userData | path over `sun_path` | tmpdir fallback `0700`, keyed by hash | wrong owner or mode → refuse + notice |
| Live socket exists | `connect()` succeeds | do not unlink; refuse to bind | notice |
| Windows | `process.platform === 'win32'` | no listener, no descriptor | notice |

</frozen-after-approval>

## Code Map

- `src/electron/main/ExtensionIntentSocketServer.ts`:
  - `prepareSocketPath` L194-207 unlinks unconditionally; replace with probe-then-unlink.
  - `chmodSync` after listen at L148 is the race to avoid.
  - The frame reader L209-232 and `MAX_FRAME_BYTES` L51 are the mechanics to share.

  Extract into `src/electron/main/ipcSocket/` and keep this server's JSON-RPC dispatch and App Group path unchanged. Tests: `tests/unit/electron/main/extensionIntentSocketServer.test.ts` (real UDS in mkdtemp, `vi.unmock('fs')`).
- `src/main/index.ts`:
  - the services-ready hook at L362, where the extension bridge starts L369-390; start the ledger the same way;
  - `before-quit` L649: stop the ledger beside `stopMacosExtensionBridge`.
- `src/main/initialization/InitializationManager.ts:392-411`: `checkSingleInstanceLock`. The ledger must not start before it succeeds.
- `src/mcp/consent.ts:105`: `readMcpEnabled` (fails closed).
- `src/electron/handlers/migrated/settingsHandlers.ts`: `MCP_CONSENT_KEYS` L43, the `mcp_*` write path ~L187. Hook bind and unbind for `mcp_enabled` here.
- `src/services/kg/privacy/AuditLogService.ts:88`: `logEvent`. Main uses `services.auditLogService` (nullable).
- `src/config/applicationPaths.ts`: add the ledger directory and descriptor paths.
- `src/electron/mcp/mcpLaunchConfig.ts:77`: `resolveMcpLaunchConfig` appends `--descriptor`. Tests: `tests/unit/electron/mcpPackaging.test.ts`.
- `src/plugins/linkedin/server/linkedinApiServer.ts:221-229`: `timingSafeEqual` with a length check (the pattern to follow).
- `src/shared/agentSurface/agentSurfaceTypes.ts`, `src/mcp/catalog/types.ts`: reuse `AssistantHostId`, the error codes and `AgentProfile`.

## Tasks & Acceptance

**Execution:**
- [ ] `src/electron/main/ipcSocket/{socketEndpoint,frameReader,socketServerBase}.ts` -- extracted mechanics: `0700` directory preparation with owner and mode checks, probe-then-unlink, listen as a promise, connection tracking, the newline frame reader with its cap, stop and unlink. Refactor `ExtensionIntentSocketServer` onto them with no behaviour change except probe-then-unlink.
- [ ] `src/electron/main/agentLedger/{endpointPath,descriptorFile,helloHandshake,agentSessionRegistry,agentLedgerServer,refusalCoalescer,index}.ts` -- the ledger listener as specified. `index.ts` exports `startAgentLedger` / `stopAgentLedger` / `revokeHost` and the injectable call handler.
- [ ] `src/main/index.ts`, `settingsHandlers.ts`, `applicationPaths.ts`, `mcpLaunchConfig.ts` -- wiring: start, stop, the toggle, paths, `--descriptor`.
- [ ] `tests/unit/electron/main/agentLedger/*.test.ts` -- every I/O matrix row over a real UDS in mkdtemp. Also: the descriptor mode is `0600` and is written before listen; files are removed on stop; the endpoint is a path (`server.address()` is a string) and the module source contains no `listen(` with a port; nonces are 32 bytes and unique; two hosts hold independent sessions.

**Acceptance Criteria:**
- Given `mcp_enabled` is off at boot, when services are ready, then no socket and no descriptor exist. Given it is then turned on in Settings, the ledger binds without a restart.
- Given the extension socket server tests, when the mechanics are extracted, then they still pass unchanged.

## Verification

**Commands:**
- `SKIP_REBUILD=true npx vitest run tests/unit/electron` -- expected: all green
- `npm run typecheck && npm run lint && npm run check:circular` -- expected: clean
