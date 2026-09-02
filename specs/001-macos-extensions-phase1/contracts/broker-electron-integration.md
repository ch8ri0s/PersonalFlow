# Broker ↔ Electron Integration Contract — Epic 64

**Status:** Active  
**Authority:** `src/macos/personalflow-broker/Sources/AppGroup.swift` (broker constants)  
**Last Updated:** 2026-08-23

## Socket Paths

Both broker and Electron **MUST** use identical socket names in the same App Group container. Any mismatch causes silent failures (broker cannot connect to Electron).

### Path Definitions

Defined in `AppGroupResolver` (source of truth):

```swift
public static let socketName = "personalflow.sock"
public static let electronSocketName = "personalflow-electron.sock"
```

**Extension-facing socket (broker listens):**

```
~/Library/Group Containers/{TEAM_ID}.com.personalflow.crm.group/personalflow.sock
```

**Broker-facing socket (Electron listens):**

```
~/Library/Group Containers/{TEAM_ID}.com.personalflow.crm.group/personalflow-electron.sock
```

### Validation

- **Broker startup:** Validates team-prefixed group ID early (line 136–146 in `main.swift`). Fails loudly if missing.
- **Electron startup:** `ExtensionIntentSocketServer` resolves the same container path. If paths diverge (e.g., team ID mismatch), sockets exist in different directories and broker cannot connect.
- **Runtime check (Gap closure):** Add socket reachability probe in Electron's `registerHandlers` to catch path mismatches at registration time, not at the first failed intent.

## JSON-RPC Framing

Both sides speak **newline-delimited JSON-RPC 2.0**:

```
<json-rpc-object>\n
<json-rpc-object>\n
```

**Frame size limit:** 1 MB (enforced by both sides)

- Broker: `FrameBuffer` init with `maxFrameBytes: 1 << 20`
- Electron: `ExtensionIntentSocketServer` with `MAX_FRAME_BYTES = 1024 * 1024`

## Intent Forwarding

### Request Envelope (broker → Electron)

```swift
ElectronEnvelope.wrap(request: JSONRPCRequest) → JSONRPCRequest {
    method: "kg:extension-intent",
    params: {
        intent_type: string,       // "add_contact", "log_interaction", etc.
        payload: object,           // Intent-specific params
        source_app?: string        // Optional: originating app bundle ID
    },
    id: JSONRPCID                  // Request ID for multiplexing
}
```

### Response Contract

Electron **MUST** return a `ServiceResult<Record<string, unknown>>`:

```typescript
{
  success: boolean,
  error?: string,
  code?: string,
  data?: Record<string, unknown>
}
```

Broker **relays verbatim**, with **ID normalization** (line 441 in `ElectronBridge.swift`): if Electron's response id differs from the request id, the broker forces the correct id to prevent cross-talk on the multiplexed socket.

## Timeout & Offline Policy

**Default timeout:** 5 seconds (configurable via `ElectronBridge.defaultTimeout`)

**Behavior on timeout/unreachable:**

1. Intent is queued in broker's in-memory buffer (ephemeral, max 100)
2. Extension receives `{"status": "queued", "reason": "...", "queue_depth": N}`
3. Broker calls `OpenApplicationWakeup.wake()` to launch Electron via `/usr/bin/open -g`
4. When Electron becomes reachable, broker drains queue in FIFO order

**Queue drain timer:** Every 15 seconds, broker attempts to drain queued intents (line 197–204 in `main.swift`). This ensures intents are retried even if no new intent arrives.

## Electron Socket Lifecycle

**Created:** After services are ready (line 17–18 in `ExtensionIntentSocketServer.ts`)  
**Deleted:** On shutdown or if services become unavailable  
**Permissions:** Owner-only (0o600) to match broker socket

**Why late creation matters:** If the socket exists before services are ready, the broker forwards intents into a process that cannot serve them. A "Electron is running" probe succeeds, but intents hit `SERVICE_UNAVAILABLE`.

## Rate Limiting

**IPC handler (Electron):** 120 requests / 60 seconds (line 154 in `kg-extension-intent.ts`)  
**Socket server (Electron):** 1-second read timeout per connection; 120-second idle timeout per connection  
**Broker queue:** Capped at 100 intents; excess are rejected with overflow error

## Error Codes

Shared JSON-RPC error codes:

| Code   | Meaning                                               | Source                  |
| ------ | ----------------------------------------------------- | ----------------------- |
| -32700 | Parse error (not JSON)                                | Both                    |
| -32600 | Invalid Request (JSON but malformed)                  | Both                    |
| -32601 | Method not found                                      | Broker                  |
| -32602 | Invalid params                                        | Broker (pre-validation) |
| -32603 | Internal error (Electron crashed mid-response)        | Broker                  |
| -32000 | Server error (Electron unavailable, queue full, etc.) | Broker                  |

## Guarantee: Single-Writer Principle

Only Electron writes to SQLite. Broker:

- Accepts requests from extensions
- Queues ephemeral intents (no persistence)
- Forwards to Electron
- Returns responses

Broker **never** accesses SQLite, encryption keys, or any persistent state. All durability is Electron's responsibility.

## Socket Cleanup & Abnormal Termination

**On normal shutdown:** Broker removes socket file (line 185 in `SocketServer.swift`)  
**On crash:** Socket file persists; removed on next broker startup (line 105 in `SocketServer.swift`)  
**Owner-only permissions (0o600):** Prevent unauthorized access via orphaned socket

**Important:** If broker crashes and socket file persists, the extension attempting to connect may see:

- Connection timeout (most likely) → intent is queued for retry
- Socket exists but broker process dead → connection refused → intent is queued

No active wait for broker restart; extensions rely on wakeup mechanism (launchd) to restart broker.

## Input Validation & Payload Limits

**Frame size limit:** 1 MB (enforced on both sides)

- Broker: `FrameBuffer` rejects frames > 1MB with `invalidRequest` error
- Electron: `ExtensionIntentSocketServer` rejects frames > 1MB
- Prevents DOS via unbounded frame streaming

**JSON-RPC validation** (broker enforces):

- `jsonrpc` must be exactly `"2.0"`
- `method` must be a known broker method (6 allowed)
- `id` must be present and a finite number or string (prevents NaN/Infinity)
- `params` must be an object (not null, not array)

**Per-intent payload validation** (Electron enforces):

- Zod schemas per intent type validate shape and field types
- Rate limiting: 120 requests / 60 seconds
- Prevents malformed payloads from reaching services

**What is NOT validated:**

- Payload field nesting depth (unbounded)
- String field lengths (unbounded)
- Array cardinality (unbounded)

These are acceptable because:

1. Broker payload size cap (1MB) provides hard limit
2. Services are private to Electron (no external attacker)
3. If Electron is compromised, attack surface is elsewhere

## Extension Retry Strategy

**Broker guarantees to extension:**

- If intent is accepted (delivered or queued), response is sent within 5 seconds
- If intent is rejected (queue full, malformed), error response is sent with reason code

**Extension responsibilities:**

- On `{"status": "queued"}` response: silently retry later (Electron will eventually process)
- On `{"error": ...}` response: handle error (contact not found, invalid params, etc.)
- No explicit retry on queue full: let broker handle via wakeup mechanism
- On connection timeout: treat as queue (assume broker will process when it wakes)

**Lost intents scenario (broker restart):**

- Broker queue is ephemeral; any queued intents are lost on restart
- Extensions that reconnect will time out (broker taking time to start)
- Wakeup mechanism (launchd) restarts broker
- Extension should retry via normal reconnect flow

## Gaps Closed by This Contract

1. **Socket path mismatch:** Explicitly defined constants; both sides derive paths from same `AppGroup`.
2. **Undefined "Electron running" detection:** File exists check + 1-second connect probe (line 92–97 in `UnixSocketElectronTransport.swift`).
3. **No response shape guarantee:** `ServiceResult` shape defined here; broker relays verbatim and normalizes ID.
4. **Queue semantics unclear:** Ephemeral, FIFO, max 100, dropped on broker restart; extensions retry.
5. **Socket cleanup on crash:** Stale file removed on next startup; crashed intents retry via wakeup.
6. **Payload validation:** Frame size limit 1MB; JSON-RPC schema validation; per-intent Zod schemas.
7. **Extension retry strategy:** Documented expectations for extensions on queued/error responses.
8. **No integration point documentation:** This contract pins the handshake.

## Implementation Checklist

- [x] Broker validates team-prefixed group ID at startup
- [x] Both sides derive socket paths from `AppGroupResolver` constants
- [x] Broker probes Electron reachability before forwarding
- [x] Broker normalizes response IDs to prevent cross-talk
- [x] Queue drain timer wakes every 15 seconds
- [ ] **Gap:** Electron socket server startup should validate socket path reachability (add in `registerHandlers`)
- [ ] **Gap:** Add test for malformed Electron responses (broker should not hang)
- [ ] **Gap:** Add test for socket path mismatch detection

---

**See also:** [`CLAUDE.md` in broker sources](/src/macos/personalflow-broker/Sources/README.md)
