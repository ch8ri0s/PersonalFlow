---
title: 'Epic 64: personalFlowBroker Foundation Implementation'
type: 'feature'
created: '2026-08-14'
status: 'complete'
review_loop_iteration: 0
followup_review_recommended: false
baseline_revision: '51b5b81d1dcbe5bc0d4d17585535d7891656660b'
context: ['specs/001-macos-extensions-phase1/spec.md', 'specs/001-macos-extensions-phase1/contracts/rpc-schema.json']
warnings: []
---

<intent-contract>

## Intent

**Problem:** macOS extensions (App Intents, Share Extension, Spotlight indexing) cannot directly access PersonalFlow's encrypted SQLite database and must run whether Electron is active or not. Extensions need a secure, durable pathway to send intents to Electron for processing.

**Approach:** Build `personalFlowBroker` as a launchd agent that accepts JSON-RPC 2.0 requests over Unix sockets from sandboxed extensions, queues intents if Electron isn't running, and forwards validated requests to Electron's main process. This establishes the single-writer principle (Electron only writes to SQLite) and stateless extension architecture required by macOS sandboxing.

## Boundaries & Constraints

**Always:**
- Extensions must never access SQLite directly (enforced by sandbox + architecture)
- Only Electron main process may write to encrypted SQLite (single writer)
- Encryption key remains in Electron; never exposed to broker or extensions
- App Group ID must match between Electron and broker; mismatch causes silent socket failure (validate early)
- Broker queues in memory (ephemeral); Electron persists to database on success
- Single Unix socket, multiplexed JSON-RPC 2.0 (not per-intent sockets)
- Test coverage ≥80% on critical paths (socket setup, JSON-RPC parsing, queue logic)

**Block If:**
- App Group ID is not confirmed as team-prefixed (TEAM_ID.com.personalflow.crm.group) before implementation
- Electron IPC handler architecture changes and Handler factory pattern is not available
- launchd registration method (SMAppService vs. legacy) conflicts with Electron 42+ ABI

**Never:**
- No persistent queue in broker (ephemeral only; extensions retry)
- No broker database access (stateless)
- No custom socket management (use Foundation's FileHandle APIs)
- No C/C++ extensions to Electron IPC handler (keep payloads flat, transform in Electron)

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|---------------|---------------------------|----------------|
| Socket creation (first boot) | Broker start, no existing socket | `personalflow.sock` created in App Group container, readable/writable | Log error, exit with code 1 if container inaccessible |
| JSON-RPC valid request | Extension sends `{"jsonrpc":"2.0","method":"add_contact","params":{...},"id":1}` | Broker parses, routes to handler stub, returns JSON-RPC response with matching id | Parse error: return `{"jsonrpc":"2.0","id":null,"error":{"code":-32700,"message":"Parse error"}}` |
| JSON-RPC invalid method | Extension sends request with unknown method name | Broker returns error with code -32601 (Method not found) | No exception; clean JSON-RPC error response |
| Electron running | Broker forwards intent to Electron, Electron returns result within 5s | Broker relays result to extension, closes connection | Timeout after 5s: return queued status, queue intent for retry |
| Electron not running | Extension sends intent, Electron absent | Broker stores in memory queue, returns "queued" status, SMAppService attempts wakeup | Queue overflow (>100 pending): return error, reject new intent |
| Socket already exists | Broker restart, socket file persists | Broker removes stale socket, creates new listener | Socket removal fails: log warning, attempt bind to same path (will fail, exit) |
| Concurrent requests | Two extensions send intents simultaneously | Both handled on same socket, responses routed by JSON-RPC id | No cross-talk; each extension's response matched by id |
| Queue processing | Electron wakes, queue has 10 intents | Broker processes all 10 in FIFO order, returns results to queued callers if still listening | Electron crashes mid-processing: remaining intents stay queued for next wakeup |

</intent-contract>

## Code Map

- `src/macos/personalflow-broker/` -- New Swift package target for broker agent
- `src/macos/personalflow-broker/Sources/main.swift` -- Entry point, socket listener initialization
- `src/macos/personalflow-broker/Sources/SocketServer.swift` -- Unix socket lifecycle and JSON-RPC frame parsing
- `src/macos/personalflow-broker/Sources/IntentQueue.swift` -- In-memory queue for buffering intents
- `src/macos/personalflow-broker/Sources/ElectronBridge.swift` -- IPC communication with Electron main process
- `src/electron/handlers/migrated/kg-extension-intent.ts` -- New IPC handler for kg:extension-intent
- `src/electron/main/SMAppServiceRegistration.ts` -- launchd agent registration via SMAppService
- `specs/001-macos-extensions-phase1/contracts/rpc-schema.json` -- JSON-RPC 2.0 interface contract

## Tasks & Acceptance

**Execution:**

- [x] `src/macos/personalflow-broker/Package.swift` -- Create Swift package target with Foundation, SMAppService dependencies -- Establishes isolated, testable broker codebase
- [x] `src/macos/personalflow-broker/Sources/main.swift` -- Initialize app group container path, resolve team-prefixed group ID, log for debugging -- Validates team prefix early; catches silent socket failures
- [x] `src/macos/personalflow-broker/Sources/SocketServer.swift` -- Create Unix domain socket listener, accept connections, implement JSON-RPC 2.0 parsing and routing -- Core broker functionality; must handle concurrent requests
- [x] `src/macos/personalflow-broker/Sources/IntentQueue.swift` -- Implement FIFO in-memory queue with max size (100 intents), dequeue on Electron wakeup -- Handles offline scenarios; prevents unbounded memory growth
- [x] `src/macos/personalflow-broker/Sources/ElectronBridge.swift` -- Implement bidirectional IPC communication with Electron, 5s timeout, error propagation -- Enables Electron to process intents and return results
- [x] `src/electron/handlers/migrated/kg-extension-intent.ts` -- Add ipcMain handler for kg:extension-intent, route to appropriate services, return JSON-RPC response -- Integrates broker with existing Electron service layer
- [x] `src/electron/main/SMAppServiceRegistration.ts` -- Register broker as launchd agent on first app boot via SMAppService -- Enables automatic broker startup and restart
- [x] `src/macos/personalflow-broker/Tests/SocketServerTests.swift` -- Unit tests for socket creation, JSON-RPC parsing, error handling, concurrent requests -- Covers I/O Matrix scenarios
- [x] `src/macos/personalflow-broker/Tests/IntegrationTests.swift` -- End-to-end tests: broker ↔ Electron over real socket + real IPC, queue processing, offline scenarios -- Validates complete flow before integration with extensions

**Acceptance Criteria:**

- Given broker starts and App Group container is accessible, when socket listener is initialized, then `personalflow.sock` appears in container and is writable
- Given valid JSON-RPC request arrives on socket, when broker parses it, then handler is invoked with parsed method and params
- Given Electron is running and broker forwards intent, when Electron returns response within 5s, then broker relays response to extension with matching request id
- Given Electron is not running, when broker receives intent, then intent is queued in memory and extension receives "queued" status
- Given queue has pending intents, when Electron wakes and connects, then broker processes all queued intents in FIFO order
- Given concurrent extensions send requests, when broker routes responses, then each extension receives only its own response (matched by JSON-RPC id)
- Given unit + integration tests run, when coverage is calculated, then critical paths (socket, JSON-RPC, queue, IPC) are ≥80%

## Design Notes

**App Group Gotcha:** Non-sandboxed Electron apps must use team-prefixed group IDs to see the same `~/Library/Group Containers/` that sandboxed extensions do. Mismatched prefixes fail silently (broker and app see different containers). Validate this in broker startup and log the resolved container path for debugging.

**Queue Semantics:** Broker queues only when Electron is unreachable. Once Electron processes an intent, durability shifts to SQLite (Electron writes to Knowledge Graph). Broker restarts lose queued intents; extensions simply retry. This simplifies broker implementation and avoids persistent state management.

**JSON-RPC ID Routing:** Single socket + JSON-RPC 2.0 ID routing is simpler than per-intent sockets. Allows multiple intents in flight, matches Electron's existing IPC model.

## Verification

**Commands:**

- `npm run typecheck` -- expected: No errors in TypeScript handler code
- `npm run lint` -- expected: No ESLint violations in Electron handler
- `swift build -c debug` (from broker package) -- expected: Broker binary compiles without warnings
- `npm run test:unit -- --grep "kg-extension-intent"` -- expected: IPC handler tests pass
- `npm run test:integration -- --grep "broker"` -- expected: Broker ↔ Electron integration tests pass (real socket, real IPC, mock SQLite)

**Manual checks:**

- Launch broker in isolation, verify socket appears in App Group container at `~/Library/Group Containers/TEAM_ID.com.personalflow.crm.group/personalflow.sock`
- Send valid JSON-RPC request to socket via `nc`, verify response is proper JSON-RPC 2.0
- Verify launchd plist is registered correctly and broker restarts if killed (check `launchctl list | grep personalflow`)
- Send intents while Electron is not running, verify they queue and process when Electron launches
