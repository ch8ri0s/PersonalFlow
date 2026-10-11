# personalFlow Broker — macOS Extension IPC Gateway

The broker is a **launchd agent** that bridges sandboxed macOS extensions and the Electron main process over Unix sockets in the shared App Group container. It routes JSON-RPC 2.0 requests from extensions, queues intents when Electron is unavailable, and forwards them when Electron comes back online.

**Constraints:**

- Single writer: only Electron writes to encrypted SQLite (broker is stateless)
- Ephemeral queue: broker restarts drop pending intents; extensions retry via normal flow
- App Group container: must be team-prefixed on non-sandboxed Electron apps
- JSON-RPC 2.0: single multiplexed socket, one method (`kg:extension-intent`), ID-based response routing
- No backpressure on extensions: queue full returns explicit error; extensions must handle retry

## Critical: Team Prefix Validation Must Stay in Sync

The broker validates App Group IDs in `AppGroup.swift` — they must match the format `TEAMID.com.personalflow.crm.group` (10-character Apple Team ID prefix).

**Electron side** validates the same format in `src/electron/main/SMAppServiceRegistration.ts` using an identical regex.

If these two regexes **diverge** (e.g., one is updated to accept lowercase, the other is not), the broker and Electron resolve **different containers** and the socket silently never appears. This failure is only discoverable in manual testing because both sides appear to succeed at initialization.

**Action:** Before changing team ID validation logic in either file, update both in the same commit. Add a test that verifies the regex patterns match:

```swift
// In broker tests
XCTAssertEqual(
  AppGroupResolver.isPlausibleTeamIdentifier("AB12CD34EF"),
  /* matches Electron's regex */
)
```

## Building

```bash
swift build -c debug
swift build -c release
```

Binary output: `.build/debug/personalflowbroker` or `.build/release/personalflowbroker`.

## Running

**Required configuration:**

- Team-prefixed App Group ID (for socket path)

**Optional configuration:**

- Electron bundle ID (for app wakeup; defaults to `com.personalflow.crm`)

### Provide App Group ID via:

- `--group-id TEAMID.com.personalflow.crm.group` flag, or
- `PERSONALFLOW_APP_GROUP_ID` environment variable, or
- `PERSONALFLOW_TEAM_ID` environment variable (auto-suffixed with the base group ID)

### Provide Electron bundle ID via:

- `--electron-bundle-id com.example.myapp` flag, or
- `PERSONALFLOW_ELECTRON_BUNDLE_ID` environment variable

### Examples:

```bash
# Production: launched by launchd with configuration in the plist
personalflowbroker --group-id AB12CD34EF.com.personalflow.crm.group

# Development: set team ID, use default Electron bundle ID
PERSONALFLOW_TEAM_ID=AB12CD34EF ./personalflowbroker

# App with custom bundle ID (renamed version, reskin, etc.)
PERSONALFLOW_TEAM_ID=AB12CD34EF PERSONALFLOW_ELECTRON_BUNDLE_ID=com.example.myapp ./personalflowbroker

# Or via flags
personalflowbroker \
  --group-id AB12CD34EF.com.personalflow.crm.group \
  --electron-bundle-id com.example.myapp

# Register/unregister with launchd (SMAppService)
./personalflowbroker --register --group-id AB12CD34EF.com.personalflow.crm.group
./personalflowbroker --unregister
```

## Architecture

### Sockets (both in App Group container)

- **`personalflow.sock`** — broker listens; extensions connect and send intents
- **`.sock`** — Electron listens; broker connects and forwards intents (name kept minimal to fit the 104-byte `sun_path` limit)

### Request Flow

```
Extension
  → connect to personalflow.sock
  → send JSON-RPC 2.0 {"jsonrpc":"2.0","method":"add_contact","params":{...},"id":N}
  → broker receives on personalflow.sock
  → broker wraps as {"method":"kg:extension-intent","params":{"intent_type":"add_contact",...},"id":N}
  → broker connects to .sock
  → broker sends wrapped request
  → Electron handler executes the intent
  → Electron returns JSON-RPC response with same ID
  → broker relays response back to extension via original connection
  → extension receives response with matching ID N
```

If Electron is unreachable:

```
  → broker stores intent in memory queue (max 100 items)
  → broker returns {"jsonrpc":"2.0","id":N,"result":{"status":"queued",...}}
  → extension receives acknowledgement
  → broker attempts to wake Electron (via `open -b com.personalflow.crm`)
  → when Electron comes back, broker processes queued intents in FIFO order
  → queued responses are returned to extensions if they reconnect
```

### Key Files

- `main.swift` — Entry point; argument parsing; App Group resolution; wiring
- `SocketServer.swift` — Unix socket lifecycle; connection acceptance; frame buffering
- `JSONRPC.swift` — JSON-RPC 2.0 codec; frame parsing; error classification
- `IntentQueue.swift` — In-memory FIFO queue; overflow protection
- `ElectronBridge.swift` — IPC to Electron; timeout handling; queue drain
- `BrokerRouter.swift` — Method routing; param validation; `ping` response
- `AppGroup.swift` — App Group container resolution; team prefix validation
- `LaunchAgentRegistration.swift` — SMAppService registration (called from Electron)

## Tests

```bash
cd src/macos/personalflow-broker
swift test
```

Test suites:

- `SocketServerTests` — socket creation, JSON-RPC parsing, concurrent requests, EOF handling
- `IntegrationTests` — end-to-end broker ↔ Electron over real sockets
- `IntentQueueTests` — queue overflow, FIFO ordering, concurrent access
- `BrokerRouterTests` — method routing, parameter validation
- `AppGroupTests` — team prefix validation, container resolution
- `ElectronBridgeTests` — timeout handling, queue draining, response routing

Target: ≥80% coverage on critical paths (socket, JSON-RPC, queue, IPC).

## Security Notes

- Socket file mode `0o600` (owner-only); ensures non-owner processes cannot send intents
- App Group container is per-user; multiple users have separate containers
- Broker performs no database access; all semantics are in Electron
- Broker validates JSON-RPC frames but does not validate intent semantics (Electron does)
- No authentication/signing of responses: Electron socket must be in a trusted directory
- No rate limiting on socket connections; DoS possible if backlog (32) is exhausted

## Diagnostics & Observability

### Plist Validation

The broker validates the launchd plist structure before attempting registration:

- Checks file exists and is readable
- Validates required keys: `Label`, `ProgramArguments`, `RunAtLoad`
- Confirms `Label` matches `com.personalflow.broker`
- Ensures `RunAtLoad` is `true`

Failed validation produces clear error messages instead of cryptic `SMAppService` failures.

### Queue Metrics

Monitor queue health via the `ping` response:

```bash
# Send ping request
echo '{"jsonrpc":"2.0","method":"ping","id":1}' | nc -U /path/to/personalflow.sock

# Response includes queue metrics
{
  "jsonrpc": "2.0",
  "id": 1,
  "result": {
    "status": "pong",
    "broker_version": "1.0.0",
    "queue_depth": 12,
    "queue_metrics": {
      "total_enqueued": 42,        // Total intents queued since startup
      "total_overflows": 2,        // Times queue rejected intent (full)
      "peak_depth": 87,            // Highest queue depth observed
      "total_drains": 5            // Times queue was fully processed
    }
  }
}
```

**Interpretation:**

- High `total_overflows` → extensions overload broker; Electron too slow
- Rising `queue_depth` → Electron unavailable or unresponsive
- `total_drains < total_enqueued` → queue accumulates over time (Electron not keeping up)

---

## Known Limitations

- **Team prefix validation is not enforced at runtime** — mismatch between Electron and broker causes silent socket setup failures
- **Clock skew in timeouts** — if system clock goes backward during an exchange, timeout deadline could be in the past
- **Queue overflow silently drops tail** — if the queue is full and an in-flight intent is requeued, the newest item is dropped without notification
- **No cryptographic verification of Electron responses** — any process with access to the socket can spoof responses

## Lost Intents & Edge Cases

### Broker Crash / Restart

**What happens:** In-memory queue is lost; queued intents are discarded.

**Why it's acceptable:**

- Broker is ephemeral by design (launchd restarts it quickly)
- Extensions reconnect and retry via normal flow
- Electron persists confirmed intents to SQLite (durability is Electron's job)

**Extension responsibility:** If an extension receives `{"status": "queued"}` and later the broker crashes, the extension should retry the intent when reconnecting. Extensions should not assume "queued" means durability.

### Queue Overflow

**What happens:** When queue reaches 100 pending intents, new intents are rejected with:

```json
{
  "error": {
    "code": -32000,
    "message": "Intent queue is full; retry later",
    "data": { "reason": "queue_overflow", "capacity": 100 }
  }
}
```

**Why it happens:** Extensions are sending intents faster than Electron can process them.

**Extension responsibility:** Back off and retry. Don't hammer the broker; let Electron catch up.

### Electron Unresponsive / Hung

**What happens:** Broker timeout (5 seconds) → intent is queued.

**How to detect:** Monitor broker queue depth via ping response metrics. High `queue_depth` suggests Electron is hung or very slow.

**What's guaranteed:** Broker will drain queue every 15 seconds, so intents won't wait indefinitely (at worst, 15 + 5 = 20 seconds).

### Socket Path Mismatch (Diverged Team ID)

**What happens:** Broker and Electron resolve different App Group containers. Both succeed at startup; socket silently never appears.

**How to detect:** Broker logs the resolved container path at startup. If it differs from Electron's path, mismatch is the problem.

**Prevention:** Both sides validate team-prefixed App Group ID using identical logic. Keep `AppGroup.swift` (broker) and `SMAppServiceRegistration.ts` (Electron) in sync.

## Known Limitations

These limitations are acceptable for Phase 1 (foundation). Phase 2 should add:

- Automated sync test for team prefix regex
- Monotonic clock for timeouts (clock skew can cause unexpected queueing)
- Audit logging for queue operations
- Response signing/HMAC verification
