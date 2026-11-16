# Epic 70 Context: Agents Keep Working While PersonalFLOW Is Open

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Let an assistant (Claude Code, Codex, Claude Desktop, Cursor and other MCP hosts) read and write the live knowledge graph while the app is open or sitting in the tray. A host starts a thin stdio proxy. The proxy reaches Electron main (the Ledger Process) over a private local socket or pipe, and one dispatcher there runs every call. When the app is down, data tools return `LEDGER_NOT_RUNNING`, and no side process ever opens the database. This replaces the headless DB-opening MCP server, which was a second writer, with a single-writer design. It also gives each connection an authenticated host identity and a session minted by the ledger.

## Stories

- Story 70.7: Decision records accepted (done)
- Story 70.1: PersonalFLOW listens for agents on a private local connection
- Story 70.2: Agent commands run on the app's own services
- Story 70.5: Claude Desktop, Cursor and other MCP agents use the running app too
- Story 70.4: Agent bursts never freeze the app
- Story 70.6: Turning access off, quitting or updating is handled cleanly
- Story 70.8: Retire the headless database path
- (70.3 retired: the `pflow` CLI leaves the program)

## Requirements & Constraints

- **Live serving:** hosts read and write while the Ledger Process runs, with the window open or closed. Writes join the catalog as Epic 77 lands. Until then the proxy serves the read tools plus `start-personalflow`.
- **Never silent:** if no ledger is running, every data tool returns a typed error and never an empty success. `tools/list` is still served from the build-time catalog snapshot for the declared profile.
- **Session identity:** every connection names its host and holds a session issued by the app. Several hosts can be connected at once, each with its own session and grant.
- **Typed error codes only:** `LEDGER_NOT_RUNNING`, `MCP_DISABLED`, `HOST_NOT_ENABLED`, `CONSENT_REVOKED`, `TOOL_OFF`, `NOT_AVAILABLE_TO_HOSTS`, `RATE_LIMITED`, `PROTOCOL_MISMATCH`, `TIMEOUT`. Every response carries the "via PersonalFLOW" marker.
- **Performance:**
  - A read on a 10k-contact fixture finishes in ≤ 2 s through the proxy.
  - Dispatch adds ≤ 50 ms p95 over the in-process call.
  - During a 60-call mixed burst, main-process event-loop lag stays ≤ 50 ms p95 (`monitorEventLoopDelay`).
- **Queueing:** calls on one session run one at a time, in order, and yield between calls. A global bound of 32 pending calls returns `RATE_LIMITED` / `queue_full` with a retry hint, and those refusals are audited at most once per host per 10 s. Queued calls of a disconnected proxy are dropped; a call already executing completes.
- **No network listener:** no HTTP, loopback TCP or tunnel. A test enumerates listeners. Sandboxed hosts (VM bridges) are unsupported in Cut 1.
- **Privacy in logs:** the proxy logs to stderr only, with no PII. Only JSON-RPC reaches stdout, and the stdio guard stays the first import. Audit never stores raw params.
- **CI gates:** ≥ 80% diff coverage, composition-root gate, architecture import tests, bundle check for the proxy, related integration tests.

## Technical Decisions

- **Single writer:** only Electron main opens SQLite. The proxy, `src/mcp/**` and `src/cli/**` never reach `MainDatabaseService` or the SQLite loader. Heavy tools (`find-duplicates`, `crm-summary`, deep `find-path`) run on the ledger's single connection, in chunks that yield; there is no `utilityProcess` DB connection.
- **Proxy:**
  - One pure-JS bundle with no native modules, no imports from `src/services/**` or `src/repositories/**`, and no SQLite.
  - Serves MCP `2025-11-25` (`initialize`) and `2026-07-28` (per-request `_meta`, `server/discover`). Pin one SDK line in `package.json` that serves both.
  - Never retries a write. Runs on the app binary with `ELECTRON_RUN_AS_NODE=1`. The `RunAsNode` fuse stays on as an accepted risk until a signed proxy exists.
  - `dist-mcp/mcp/server.js` stays the proxy entry for at least one release. A config with no `--host` maps to `legacy-unnamed`.
- **Wire:** newline-delimited, versioned internal JSON-RPC with `hello`, `catalog`, `call` and `status`, plus a ledger-to-proxy `notify` for revoke and shutdown. It is neither MCP nor `kg:*` IPC. The ledger accepts protocol versions N and N−1; anything else gets `PROTOCOL_MISMATCH`.
- **Endpoint:**
  - macOS and Linux: a `0600` socket in a `0700` directory under userData. If the path is too long for `sun_path`, a short `0700` directory under `os.tmpdir()` keyed by a hash of userData. On that fallback the ledger checks the directory's owner and mode.
  - Windows: a named pipe named with the user SID plus a random part, created first-instance-only, with a current-user-only DACL set from the ledger side. Main may load a native helper; the proxy may not. The default DACL is never accepted silently: if no mechanism works, AD-21 is amended first.
  - The listener binds late, only after `requestSingleInstanceLock()` succeeds. A stale socket is unlinked only when `connect()` fails with `ECONNREFUSED`.
  - Socket mechanics (unlink, framing, permissions) are shared with `ExtensionIntentSocketServer.ts` in one extracted module.
- **Auth:**
  - Before `listen`, the ledger writes a `0600` descriptor holding the endpoint and a per-launch key. Its path reaches the proxy only as a launch argument, never through env. The endpoint and the descriptor are removed on quit.
  - `hello` is an HMAC challenge-response using fresh 32-byte CSPRNG nonces, each used once. Proof is mutual: the ledger proves it holds the key too. Story 70.1 fixes the freshness window.
  - A failed or replayed challenge closes the connection before any call is read. It is audited with `host_id` marked unauthenticated and no `session_id`, and repeated failures are coalesced.
  - The ledger mints `session_id`; one session is one connection, and wire-supplied ids are ignored. `host_id` (`--host`, a closed `AssistantHostId` union) and the profile (`--profile`, full or slim) are self-asserted. That is an accepted limit.
- **Fail closed:** the app shows a notice and never falls back to a weaker endpoint when the ledger can't prove itself, when pipe creation fails, or when the tmpdir directory has the wrong owner or mode.
- **Dispatcher:** one pipeline in main: Zod validation → rate limit → consent gate → tool → response filter → audit. The ledger re-validates everything, because the proxy is not a trust boundary.
  - **Rate limit:** one per-minute budget per host (60 read / 20 write), shared by all of that host's sessions. Ceilings on entities, bytes and traversals are also carried per host, so a reconnect neither resets nor multiplies them.
  - **Gate order:** `mcp_enabled` → host grant → tool mode → declared profile.
  - **Unknown tool name:** returns `NOT_AVAILABLE_TO_HOSTS` and is audited.
  - **No broadcast:** the dispatcher never broadcasts. Services emit through the injected `GraphChangePort`.
- **Service pack:**
  - Tools consume only `AgentSurfaceServices`, built by one builder from the `ElectronAdapter` registry. That builder is the approved composition site and replaces `McpAdapter.bootstrap()`.
  - The pack adds the suggestion workflow, `ContactSuggestionPipeline`, `JobChangeHintService`, contact interactions, the suggestion blocklist and the Agent Sensor service.
  - It excludes Intelligence, Integration and CSV-import services, repositories and `IDatabaseAccess`.
  - The `as any` casts and the flat `ServiceContainer` go. `crm-summary`'s raw SQL moves behind a service method.
- **Audit record:** one record per call: `{ at, host_id, session_id, profile, tool, outcome, reason, entity_ids_returned, params_hash }`. Only the ledger writes audit; the proxy writes none.
- **Response filter (shared contract with Epic 72):** free text from agents or external content comes back as `{ text, origin, authored_by }`. Another host's text carries a generic `authored_by` ("another assistant"). Out-of-scope entity ids behave as not-found.
- **Install artefacts:** snippets are rendered from `mcpLaunchConfig.ts` and pass `--host`, `--profile` and the descriptor path as arguments. No artefact asks for a URL.
- **Already on the branch (Story 69.3):** `AssistantHostId`, `AGENT_ERROR_CODES` and `agentErrorResult` in `src/shared/agentSurface/agentSurfaceTypes.ts`, and the tool catalog in `src/mcp/catalog/`. Reuse them; don't redefine them.

## UX & Interaction Patterns

- **Tray:** while `mcp_enabled` is on, closing the last window keeps the app alive on every platform with a minimal tray: Open PersonalFLOW, Agent Activity, Quit. With it off, today's `window-all-closed` behaviour is unchanged.
- **AI Agent Access panel:** shows copyable Claude Code and Codex snippets. The full snippet set belongs to Story 69.10.
- **Error wording:**
  - The `PROTOCOL_MISMATCH` message tells the user to restart the assistant.
  - `TOOL_OFF` says "enable in PersonalFLOW".
- **`start-personalflow`:** launches the app to the tray only when called, never at connect, with `ELECTRON_RUN_AS_NODE` stripped. If an instance is already running, the single-instance lock hands over to it.
- **Lifecycle:**
  - Turning access off makes the next call on every session return `MCP_DISABLED`. A call already running completes, and no stdio pipe is closed.
  - On quit or update, `notify` shutdown goes to every session.
  - Once the app is back, the proxy re-reads the descriptor and continues without a host restart.
- **Strings:** all new user-facing strings use `useTranslation()`. The product name is PersonalFLOW.

## Cross-Story Dependencies

- **Order:**
  - 70.7 (done) → 70.1 → 70.2.
  - 70.2 ships together with 71.2 (audit), 71.3 (consent gate), 72.4 (response filter) and 72.5 (`AgentReadScope`), and needs 72.1 (Sensitive flag) first.
  - Then 70.5, the first served read. Then 70.4 and 70.6.
- **Stories owned elsewhere:**
  - 71.8 owns rate limits and ceilings.
  - 71.9 owns the first-call notice.
  - 77.6 brings write classes into the catalog.
  - Epic 80 provides `GraphChangePort` (AD-28).
- **70.8 lands last, after all of Epic 77.** It removes `headlessInit`, `McpAdapter`, the `mcp` branch of `dbWriterLock`, the headless Transformers clause, the `pflow` CLI's DB mode and the interim read-only fallback (#901, #905). It also marks ADR-013 Amendment 2026-10-04 superseded. Releasing it any earlier would cost agent writes the interim headless server still serves.
- **Revoke:** writes from 71.x reach the ledger as `notify` plus `CONSENT_REVOKED` on the next call. Both are implemented in 70.1.
