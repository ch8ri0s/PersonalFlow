---
epicNumber: 64
title: 'macOS Extensions — personalFlowBroker Foundation'
status: 'in-progress'
statusVerifiedAt: '2026-09-02'
statusEvidence: 'Spec hardened after adversarial review (6a353fb88 edge cases/security, 6cb7f4f8b broker-Electron integration contract + socket path validation, dad81b721 remaining review gaps). Broker socket implementation (ExtensionIntentSocketServer) landed under the Epic 65 Phase 3 commits on feature/epic-65-app-intents. Nothing from this epic is merged to dev.'
stepsCompleted:
  - 'step-01-validate-prerequisites'
  - 'step-02-design-epics (in progress)'
dependencies: []
relatedEpics: []
sourceFile: 'specs/001-macos-extensions-phase1/spec.md'
authoredAt: '2026-08-14'
inputDocuments:
  - specs/001-macos-extensions-phase1/spec.md
  - specs/001-macos-extensions-phase1/plan.md
  - specs/001-macos-extensions-phase1/tasks.md
  - specs/001-macos-extensions-phase1/contracts/rpc-schema.json
---

## Epic 64: macOS Extensions — personalFlowBroker Foundation

Establish the shared IPC infrastructure that gates all extensions. Build personalFlowBroker as a launchd agent that accepts JSON-RPC 2.0 requests over Unix socket in an App Group container, routes intents to Electron via the existing IPC bridge, and queues intents if Electron is closed. This foundation is prerequisite to App Intents, Share Extension, and Spotlight indexing.

**FRs covered:** FR1–FR6 (broker socket, JSON-RPC, intent forwarding, Electron handler, queuing)
**NFRs covered:** NFR2–NFR6, NFR12–NFR13, NFR16–NFR17 (single writer, encryption, sandboxing, type safety, CI gates)
**Hard dependencies:** none
**Standalone check:** ✅ Complete value chain (extension sends JSON-RPC → broker parses → forwards to Electron → returns result).

### Functional Requirements (this epic)

**personalFlowBroker Socket & JSON-RPC**

- FR1: personalFlowBroker accepts JSON-RPC 2.0 requests on a Unix domain socket in the App Group container.
- FR2: personalFlowBroker parses and routes JSON-RPC 2.0 requests by method name to appropriate handlers.
- FR3: personalFlowBroker forwards validated intents to Electron via the existing IPC bridge.
- FR4: personalFlowBroker returns JSON-RPC 2.0 responses to extensions with matching request id.
- FR5: personalFlowBroker queues intents in memory if Electron is not running; SMAppService wakes Electron if needed.
- FR6: Electron main process adds kg:extension-intent IPC handler that routes intents to appropriate services and returns structured responses.

### Non-Functional Requirements (this epic)

- NFR2: Extensions must NEVER access SQLite directly (architecture constraint).
- NFR3: Only Electron main process may write to SQLite (single writer principle).
- NFR4: Encryption key must remain in Electron only (never exposed to extensions).
- NFR5: No WAL lock contention (single writer prevents concurrent write conflicts).
- NFR6: No sqlite-vec native library loading in extension binaries (sandboxing constraint).
- NFR12: Team-prefixed group ID required (TEAM_ID.com.personalflow.crm.group).
- NFR13: App Group ID must match between Electron and broker; silent failure if mismatched.
- NFR16: All targets must pass TypeScript / Swift type checking before commit.
- NFR17: CI must build and codesign all targets.

### Additional Requirements

- personalFlowBroker is a new Swift target (launchd agent, registered via SMAppService).
- JSON-RPC 2.0 protocol for all extension ↔ broker communication.
- Single Unix domain socket, multiplexed JSON-RPC (not per-intent sockets).
- Broker uses in-memory queue only (ephemeral, not persistent).
- IPC Bridge extends existing Electron IPC with kg:extension-intent handler.

### Conscious trades

- Single socket + JSON-RPC ID routing chosen for simplicity and alignment with Electron's IPC.
- Broker queues in memory; Electron persists to database (broker is ephemeral).
- launchd agent chosen over XPC service (simpler for long-lived processes).

## Stories

Sequencing: 64.1–64.5 establish socket + JSON-RPC + launchd + queuing (Week 1); 64.6–64.7 complete Electron integration; 64.8 adds integrated testing (unit + integration). Testing is built-in, not deferred to separate epic.

### Story 64.1: Set Up personalFlowBroker Swift Package Target

As a Swift engineer,
I want to create a new personalFlowBroker Swift package target,
So that I have an isolated, testable launchd agent codebase.

**Acceptance Criteria:**

**Given** a new Swift package target under `src/macos/personalflow-broker/`
**When** I build the package
**Then** it compiles without errors with Foundation + SMAppService dependencies

**And** the package structure includes `Sources/`, `Tests/`, and `Package.swift` with correct dependencies
**And** there are no unused imports or compiler warnings

---

### Story 64.2: Implement App Group Container Setup & Team-Prefix Validation

As a Swift engineer,
I want to configure App Group entitlements and validate team-prefixed group IDs,
So that both Electron and broker access the same container for IPC.

**Acceptance Criteria:**

**Given** personalFlowBroker with App Group entitlement configured
**When** the broker starts
**Then** it reads the team-prefixed group ID from Info.plist and resolves the container path

**And** it validates Electron can also access the same container
**And** it logs the container path for debugging
**And** it fails explicitly if group IDs are mismatched or container is inaccessible

---

### Story 64.3: Create Unix Domain Socket Listener

As a Swift engineer,
I want to create and listen on a Unix domain socket in the App Group container,
So that extensions can connect and send JSON-RPC requests.

**Acceptance Criteria:**

**Given** personalFlowBroker is running
**When** I check the App Group container
**Then** I see personalflow.sock available for connections

**And** another process can connect and send bytes
**And** the broker accepts one connection at a time
**And** the broker handles socket cleanup on shutdown

**And** error handling covers socket already exists, permission denied, disk full
**And** unit tests cover socket creation, cleanup, and connection acceptance

---

### Story 64.4: Implement JSON-RPC 2.0 Frame Parser & Router

As a Swift engineer,
I want to parse incoming JSON-RPC 2.0 requests and route them to method handlers,
So that the broker can multiplex intents over a single socket.

**Acceptance Criteria:**

**Given** a JSON-RPC 2.0 request on the socket
**When** the broker receives it
**Then** it parses: method (string), params (object), id (for correlation)

**And** it validates: "jsonrpc" equals "2.0", "method" is not empty, "id" exists
**And** it routes to a handler stub by method name
**And** it returns a JSON-RPC 2.0 response with matching id

**Or** if parsing fails, returns a JSON-RPC error (code: -32700)
**And** unit tests cover valid/invalid parsing, routing, error formatting

---

### Story 64.5: Register Broker as launchd Agent via SMAppService

As a Swift engineer,
I want to register personalFlowBroker as a launchd agent using SMAppService,
So that the broker automatically starts when needed and restarts if killed.

**Acceptance Criteria:**

**Given** PersonalFlow app starts for the first time
**When** the app runs broker registration code
**Then** it uses SMAppService to register a launchd agent with launch-on-demand enabled

**And** if the broker process is killed, launchd restarts it within 1 second
**And** if already registered, re-registering is idempotent
**And** the broker main function initializes socket listener and runs indefinitely
**And** error handling covers SMAppService registration failure and socket initialization failure

---

### Story 64.6: Implement Electron IPC Handler for kg:extension-intent

As an Electron engineer,
I want to add an IPC handler for kg:extension-intent messages from the broker,
So that the Electron app can process extension intents.

**Acceptance Criteria:**

**Given** PersonalFlow Electron app is running
**When** the broker sends a JSON-RPC request via IPC
**Then** Electron's main process receives it via ipcMain.on('kg:extension-intent', handler)

**And** the handler extracts intent_type and params
**And** it routes the intent to the appropriate service (add_contact, log_interaction, search_network, capture_from_share)
**And** the handler returns a JSON-RPC response (success with contact_id or error)
**And** unit tests cover IPC handler routing and service method calls

---

### Story 64.7: Establish Two-Way Broker ↔ Electron Communication

As a Swift engineer + Electron engineer,
I want to establish bidirectional JSON-RPC communication between broker and Electron,
So that broker can send intents and receive results.

**Acceptance Criteria:**

**Given** both broker and Electron are running
**When** the broker receives a JSON-RPC request from an extension
**Then** the broker forwards it to Electron via IPC

**And** the broker waits for Electron's response (with 5s timeout)
**And** the broker returns the response to the extension over the socket
**And** end-to-end flow works: extension → broker → Electron → broker → extension

**And** error handling covers Electron not running (queue intent) or timeout
**And** integration tests cover broker → Electron communication

---

### Story 64.8: Implement Intent Queuing if Electron is Closed

As a Swift engineer,
I want the broker to queue intents in memory if Electron isn't running,
So that extensions don't fail if the app is closed.

**Acceptance Criteria:**

**Given** an extension sends an intent while Electron is closed
**When** the broker receives the intent
**Then** it detects Electron is not running and stores the intent in an in-memory FIFO queue

**And** it returns a "queued" response to the extension
**And** it uses SMAppService to wake Electron
**And** when Electron launches, it processes all queued intents
**And** the queue has a maximum size (100 intents); excess are dropped with error response
**And** tests cover intent queuing, queue processing, queue overflow

---

### Story 64.9: Integrated Testing & Validation (Unit + Integration)

As a QA engineer,
I want to verify broker works reliably with comprehensive test coverage,
So that Epics 65–66 can confidently depend on it.

**Acceptance Criteria:**

**Given** all broker code is implemented
**When** I run unit tests
**Then** coverage is ≥80% on critical paths (socket creation, JSON-RPC parsing, intent queuing)

**And** I run integration tests:

- Broker ↔ Electron via real socket + real IPC
- Mock SQLite (use test DB)
- Verify error handling for all failure scenarios

**And** I run manual validation checklist:

- App and extensions see same App Group container
- Socket is writable and persistent across restarts
- launchd agent restarts broker if killed
- Intent queueing works when Electron is closed
- SMAppService wakes Electron correctly

---

**Milestone (End of Epic 64):**

- [ ] Broker socket working, accepts JSON-RPC, routes to handlers
- [ ] Electron IPC handler working, processes intents
- [ ] Socket lifecycle tested (startup, shutdown, crash recovery)
- [ ] Intent queuing works and tested end-to-end
- [ ] Two-way RPC communication verified
- [ ] Unit + integration test coverage ≥80%
- [ ] All manual validation checklist passed
