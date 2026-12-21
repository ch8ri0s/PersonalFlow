---
epicNumber: 70
title: 'Agents Keep Working While PersonalFLOW Is Open'
status: 'draft'
program: 'assistant-front-end'
programFile: './program-assistant-front-end.md'
sourceFile: '_bmad-output/planning-artifacts/epics-assistant-front-end.md@f41f55a07'
shardedAt: '2026-10-08'
---

## Epic 70: Agents Keep Working While PersonalFLOW Is Open

An assistant reads and writes the live graph while the app is open or in the tray, through the stdio proxy and one dispatcher in the Ledger Process (AD-21, AD-22). With the app down, data tools return `LEDGER_NOT_RUNNING`; no side process opens the database (AD-2).

**Story order:** 70.7 lands first — no transport code merges before the decision records are accepted. Then 70.1 → 70.2 (with 71.2, 71.3, 72.4, 72.5) → 70.5, the first served read → 70.4 and 70.6. 70.8 lands last, after Epic 77. 70.9 (Windows pipe, split from 70.1) needs only 70.1 and 70.5 and can land any time before Alpha Wave 1 on Windows.
**Retired (2026-10-05):** 70.3 (`pflow` over the socket — AD-21, D3).

### Story 70.1: PersonalFLOW listens for agents on a private local connection

_Split 2026-10-28 (Olivier): 70.1 shipped the macOS/Linux listener. Its Windows acceptance criteria (the named pipe and the ledger-side DACL) moved to Story 70.9; until 70.9 ships, the ledger refuses to listen on Windows and shows a notice._

_Amended 2026-10-05 (AD-21): descriptor file and HMAC `hello` replace the token file; ledger-minted sessions; current-user DACL on Windows._

_Amended 2026-10-27 (ADR-013 sign-off): 32-byte CSPRNG single-use nonces with mutual proof; endpoint hardening fails closed; a failed `hello` is audited as an unauthenticated record (security spec §0.11 items 7–9)._

As a user running PersonalFLOW with agent access enabled,
I want the app to accept assistant connections only from processes I configured, over a connection only my user account can open,
So that a stray local process can't read my graph and no network port is ever opened.

**Acceptance Criteria:**

**Given** the app is running with `mcp_enabled` on
**When** services are ready
**Then** the ledger binds late: on macOS and Linux a mode-`0600` Unix socket inside a `0700` directory under userData (or, when that path would exceed `sun_path`, a short `0700` directory under `os.tmpdir()` keyed by a hash of userData)
**And** on Windows a named pipe whose name includes the user SID plus a random part, created first-instance-only with a current-user-only DACL (AD-21)

**Given** the Windows DACL (AR-33, D5)
**When** the listener is built
**Then** the DACL is set from the ledger side — Electron main may load a native helper; the proxy may not — and a test from a second user account cannot open the pipe
**And** if no supported mechanism can set it, the story stops and AD-21 is amended before merge; the default DACL is never accepted silently

**Given** the existing `ExtensionIntentSocketServer.ts`
**When** the agent listener is built
**Then** the shared mechanics (stale-socket unlink only when `connect()` fails with `ECONNREFUSED`, framing, permissions) are extracted into one module both use
**And** the listener starts only after `app.requestSingleInstanceLock()` succeeds, so a losing second instance never unlinks the live socket

**Given** a launch
**When** the listener starts
**Then** a mode-`0600` descriptor file (endpoint plus per-launch key) is written before `listen`, its path reaches the proxy as a launch argument and never through env, and both are removed on quit

**Given** a proxy sends `hello`
**When** the HMAC challenge-response succeeds
**Then** the ledger mints a `session_id` and records the `host_id` (from `--host`) and the profile (from `--profile`); wire-supplied session ids are ignored
**And** a failed or replayed challenge closes the connection before any call is read and is audited

**Given** an internal protocol version other than N or N−1
**When** `hello` arrives
**Then** the ledger returns `PROTOCOL_MISMATCH`

**Given** two hosts connected at once
**When** both call
**Then** each holds its own session and its own grant (FR-3)

**Given** a host is revoked
**When** the revoke is written
**Then** the ledger sends `notify` to that host's sessions, and its next call fails with `CONSENT_REVOKED`

**Given** the running app
**When** a test enumerates its listeners
**Then** no TCP listener exists for agents (AD-21)

**Given** the HMAC challenge (amended 2026-10-27)
**When** `hello` runs
**Then** each challenge uses a fresh 32-byte nonce from a CSPRNG, and the ledger also proves possession of the key to the proxy (mutual proof)
**And** a response that reuses an already-consumed nonce is refused as replayed, closes the connection, and is audited

**Given** a failed `hello` (amended 2026-10-27)
**When** it is audited
**Then** the record carries `host_id` marked unauthenticated and no `session_id`, and repeated failures are coalesced like other refusals

**Given** endpoint hardening (amended 2026-10-27)
**When** the ledger cannot prove itself to the proxy, first-instance pipe creation fails, or the Linux `os.tmpdir()` fallback directory has the wrong owner or a mode other than `0700`
**Then** the proxy or ledger refuses to serve (fail closed) and the app shows a notice; it never falls back to a weaker endpoint

_Covers: FR-3, AR-2, AR-3, AR-33; AD-21._

### Story 70.2: Agent commands run on the app's own services

_Amended 2026-10-05 (AD-22, AD-7): one dispatcher and the `AgentSurfaceServices` pack, built in the composition root; no headless parity._

As an assistant user,
I want my assistant to query the live graph through the same services the app uses,
So that its answers follow the same rules as the app and I get them without closing PersonalFLOW.

**Acceptance Criteria:**

**Given** a `call` on an authenticated session
**When** the dispatcher handles it
**Then** it runs Zod validation, rate limit (71.8), consent gate (71.3), tool, response filter (72.4, 72.5) and audit (71.2), in that order
**And** the dispatcher does not broadcast; services emit through the `GraphChangePort` (AD-28)

**Given** the tools
**When** they run
**Then** they consume only `AgentSurfaceServices`, built by one builder from the `ElectronAdapter` registry, the approved construction site that replaces `McpAdapter.bootstrap()` (AD-7)
**And** the pack adds the suggestion workflow, `ContactSuggestionPipeline` (no longer constructed inside `propose-contact`), `JobChangeHintService`, contact interactions, the suggestion blocklist and the Agent Sensor service, and excludes `IntelligenceServices`, `IntegrationServices`, `CSVImportServices`, repositories and `IDatabaseAccess`

**Given** the codebase
**When** the architecture tests run
**Then** they forbid imports from `src/mcp/**` and the dispatcher into repositories or `src/database/**`, the composition-root gate admits the builder, the `as any` casts and the flat `ServiceContainer` are gone, and `crm-summary`'s raw SQL sits behind a service method

**Given** `tools/list`
**When** a host requests it
**Then** it returns the full catalog of the declared profile; until Story 77.6 lands, that catalog is the read tools plus `start-personalflow`, and write classes join as their stories land
**And** a call to an unknown name returns `NOT_AVAILABLE_TO_HOSTS` and is audited

**Given** the app window is open
**When** a read tool is called
**Then** it succeeds against live data (FR-1, read)

**Given** a seeded 10k-contact fixture added under `tests/performance/`
**When** the benchmark runs through the proxy on the CI macOS runner
**Then** a read completes within NFR-I6's 2 s, and dispatch adds ≤ 50 ms p95 over the in-process call

_Covers: FR-1 (read), AR-8, AR-9; AD-7, AD-22._

### Story 70.4: Agent bursts never freeze the app

_Amended 2026-10-05 (AD-2): heavy reads stay on the Ledger Process; no second connection in a `utilityProcess`._

As a user working in PersonalFLOW while an assistant runs a batch of calls,
I want the app to stay responsive,
So that an assistant reading 60 contacts in a row does not make the UI stutter.

**Acceptance Criteria:**

**Given** the dispatcher
**When** calls arrive on one session
**Then** they execute one at a time for that session, in order, yielding to the event loop between calls

**Given** the global queue bound (32 pending calls, one constant)
**When** it is reached
**Then** further calls return `RATE_LIMITED` with reason `queue_full` and a retry hint, and are not queued; refusals are audited at most once per host per 10-second window

**Given** heavy tools (`find-duplicates`, `crm-summary`, deep `find-path`)
**When** they run
**Then** they run in the Ledger Process on its single connection — no other process or connection opens the database (AD-2) — in chunks that yield to the event loop, bounded by the per-session ceilings (71.8) (amended by user decision 2026-11-24: 70.4 ships the chunked yields; binding these tools to the per-session ceilings is delivered by Story 71.8, DW-323)

**Given** the 10k fixture
**When** a scripted client sends 60 mixed reads, including heavy ones, as fast as possible
**Then** main-process event-loop lag (`perf_hooks.monitorEventLoopDelay`) stays ≤ 50 ms p95 and every call completes (CA-3)

**Given** a proxy disconnects mid-burst
**When** calls for its session are still queued
**Then** they are dropped without executing; a call already executing completes

_Covers: CA-3; AD-2, AD-22._

### Story 70.5: Claude Desktop, Cursor and other MCP agents use the running app too

_Amended 2026-10-05 (AD-21, AD-3): the stdio proxy replaces the headless server as the host-facing process._

As a Claude Code, Codex, Claude Desktop or Cursor user,
I want my assistant to reach the running app through the server entry it already uses,
So that PersonalFLOW works in chat without the app ever being opened by a second process.

**Acceptance Criteria:**

**Given** the proxy bundle
**When** it is built
**Then** it is a single pure-JS file with no native module, no import from `src/services/**` or `src/repositories/**`, and no SQLite, enforced by a bundle check
**And** it serves MCP `2025-11-25` and `2026-07-28`, with the chosen SDK line pinned in `package.json`

**Given** the proxy
**When** it runs
**Then** it logs to stderr only, with no PII; nothing but JSON-RPC reaches stdout (the stdio guard stays the first import); it never retries a write; and a call timeout returns `TIMEOUT`

**Given** the ledger is not running
**When** a data tool is called
**Then** it returns `LEDGER_NOT_RUNNING`, and `tools/list` is served from the build-time catalog snapshot for the declared profile (FR-2)
**And** `start-personalflow` launches the app only when called, with `ELECTRON_RUN_AS_NODE` stripped from the child environment; the proxy never launches the app at connect (amended by user decision 2026-11-23: 70.5 launches the app normally, window shown; the tray and a hidden start belong to Story 70.6, DW-315)

**Given** `mcp_enabled` is off
**When** any tool is called
**Then** it returns `MCP_DISABLED`

**Given** a `PROTOCOL_MISMATCH` from the ledger
**When** the proxy relays it
**Then** the message tells the user to restart the assistant so it picks up PersonalFLOW's updated connection

**Given** an existing config that points at `dist-mcp/mcp/server.js` with no `--host`
**When** the host starts it
**Then** that path is the proxy entry for at least one release, and the session runs as `legacy-unnamed`

**Given** the AI Agent Access panel
**When** the user opens it
**Then** it shows copyable Claude Code and Codex snippets generated from `mcpLaunchConfig.ts`, passing `--host`, `--profile` and the descriptor path as arguments (the full snippet set is 69.10)

**Given** a seeded database
**When** the end-to-end test runs proxy, ledger and a read tool
**Then** the answer matches the seeded data

_Covers: FR-2, AR-1, AR-4, AR-6; AD-3, AD-21._

### Story 70.6: Turning access off, quitting or updating is handled cleanly

_Amended 2026-10-05 (AD-21, AD-25): ledger `notify`, typed codes and the tray replace `APP_RESTARTING`, `shutdown.json` and headless polling._

As a user who closes the window, switches agent access off, or quits or updates PersonalFLOW mid-session,
I want my assistant to keep working, or to stop with a clear reason,
So that closing a window never cuts my assistant off and turning access off really cuts it.

**Acceptance Criteria:**

**Given** `mcp_enabled` is on
**When** the last window closes, on any platform
**Then** the process stays alive with a minimal tray offering Open PersonalFLOW, Agent Activity and Quit (FR-1)
**And** with `mcp_enabled` off, today's per-platform `window-all-closed` behaviour is unchanged

**Given** open sessions and the user turns agent access off
**When** the setting changes
**Then** the next call on every session returns `MCP_DISABLED`; a call already executing completes; no stdio pipe is closed

**Given** the user quits or an update installs
**When** `before-quit` fires
**Then** the ledger sends a `notify` shutdown to every session, removes the endpoint and the descriptor, and proxies return `LEDGER_NOT_RUNNING` from then on

**Given** the app is back after a quit or an update
**When** the assistant calls again
**Then** the proxy re-reads the descriptor and the call succeeds without restarting the host

**Given** `start-personalflow` while an instance is already running
**When** it launches the app
**Then** the single-instance lock hands over to the running instance and no second ledger starts

_Covers: FR-1 (lifecycle), AR-5, UX-DR3 (tray); AD-21._

### Story 70.7: Decision records accepted

_New 2026-10-05 (was draft 70.1). Lands first in Epic 70._

As Olivier, the product owner,
I want the ADR-013 amendment accepted and the security spec revised before transport code merges,
So that the threat model guides the build instead of auditing it afterwards.

**Acceptance Criteria:**

**Given** the ADR-013 Amendment 2026-10-03
**When** Olivier signs it off
**Then** ADR-013's status is Accepted, with the acceptance date (FR-34)

**Given** the security spec `docs/05-implementation/2026-05-19-mcp-exposed-kg-security-spec.md`
**When** it is revised
**Then** its revision date is later than the amendment's, and it covers the socket and pipe transport, the HMAC `hello`, rate limits, `AgentReadScope` and the audit schema (FR-35)
**And** it lists a top-five threat list — host impersonation, key replay, prompt injection (including stored injection across hosts), exfiltration through host conversation logs, Windows pipe squatting — each mapped to a mitigation or an accepted limit

**Given** the spec sections the architecture overrides (§2.3 / §7.4 per-call escalation, §6.3 blocking prompt, §6.4 B2 headless fallback)
**When** the revision lands
**Then** each is marked superseded with a pointer to the binding AD

**Given** Stories 70.1 and 70.5
**When** they are ready to merge
**Then** this story has merged first

_Covers: FR-34, FR-35, AR-30._

### Story 70.8: Retire the headless database path

_New 2026-10-05 (was draft 70.7, plus D3). Lands after Epic 77._

As a user,
I want only the running app ever to open my database,
So that agents and tools can never corrupt or race it.

**Acceptance Criteria:**

**Given** the codebase
**When** this story lands
**Then** the DB-opening MCP boot (`headlessInit`, the `McpAdapter` bootstrap) and the `mcp` holder branch of `dbWriterLock` are removed, with the headless Transformers clause
**And** the composition-root gate no longer lists `McpAdapter` (AD-7)

**Given** the `pflow` CLI (`src/cli/**`), which opens the database through `headlessInit` and is not packaged (`electron-builder.config.cjs` ships `dist-mcp` only)
**When** this story lands
**Then** its DB-opening standalone mode is removed (D3): no code path under `src/cli/**` reaches `MainDatabaseService` or `headlessInit`, and the CLI's tests and npm scripts are updated or removed with it

**Given** the proxy, `src/mcp/**` and `src/cli/**`
**When** a test scans their imports
**Then** none reaches `MainDatabaseService` or the SQLite loader (AD-2)

**Given** the interim read-only fallback (#901, #905)
**When** the headless path is removed
**Then** that fallback is removed with it, and ADR-013's Amendment 2026-10-04 is marked superseded by this story

**Given** the release plan
**When** this story merges
**Then** Epic 77 has merged before it, so no release loses the agent writes the interim headless server serves today

_Covers: AR-7; AD-2, AD-7._

### Story 70.9: Windows assistants connect over a pipe only my account can open

_New 2026-11-25 (sprint planning): the Windows half of Story 70.1, split off on 2026-10-28 because this needs a native helper and a second Windows account to test. Cut 1 releases as a whole, so 70.9 must ship before Alpha Wave 1 on Windows, or AD-21 is amended to scope Alpha Wave 1 to macOS and Linux._

As a user running PersonalFLOW on Windows with agent access enabled,
I want my assistant to reach the app over a connection only my user account can open,
So that agent access works on Windows with the same privacy as on macOS and Linux.

**Acceptance Criteria:**

**Given** the app is running on Windows with `mcp_enabled` on
**When** services are ready
**Then** the ledger listens on a named pipe whose name includes the user SID plus a random part, created first-instance-only with a current-user-only DACL (AD-21)
**And** the descriptor file names that pipe, so the proxy (70.5) connects to it unchanged, with the same mutual HMAC `hello` as on macOS and Linux

**Given** the Windows DACL (AR-33, D5)
**When** the listener is built
**Then** the DACL is set from the ledger side — Electron main may load a native helper; the proxy may not — and a test from a second user account cannot open the pipe
**And** if no supported mechanism can set it, the story stops and AD-21 is amended before merge; the default DACL is never accepted silently

**Given** first-instance pipe creation fails, or the ledger cannot prove itself to the proxy
**When** the ledger starts
**Then** it refuses to serve (fail closed) and shows the endpoint notice; it never falls back to a weaker endpoint (2026-10-27 sign-off)

**Given** the Windows refusal shipped with 70.1
**When** this story merges
**Then** the refusal and its notice are removed, and the 70.1 Windows deferred-work entry is closed with a pointer here

_Covers: FR-3, AR-33; AD-21. Depends on 70.1, 70.5._
