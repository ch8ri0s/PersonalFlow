# macOS Extensions — Phase 1 Spec

**Objective:** Ship native macOS integrations (App Intents, Share Extension, Spotlight indexing) as dumb RPC clients talking to a new `personalFlowBroker` launchd agent. Establish the shared IPC foundation for all future extensions.

**Scope:** App Intents + Share Extension + Spotlight indexing + personalFlowBroker + IPC bridge.  
**Timeline estimate:** 5 weeks.  
**Owner:** [TBD]

---

## Architecture: The One Design Rule

Every extension is a **short-lived, sandboxed process** that may run while PersonalFlow isn't running. SQLite is encrypted. Therefore:

**Extensions must never touch the database. Single writer only: Electron main process.**

```
┌─────────────────────────────────────────────────┐
│ Extensions (Swift, sandboxed, ephemeral)        │
│ • App Intents                                   │
│ • Share Extension                               │
│ • Spotlight indexing                            │
└────────────────┬────────────────────────────────┘
                 │
                 │ JSON-RPC over Unix socket
                 │ (App Group container)
                 ▼
        ┌────────────────────┐
        │ personalFlowBroker │  (launchd agent, Swift)
        │ (new target)       │  Registered via SMAppService
        └─────────┬──────────┘
                  │
                  │ Native IPC
                  │ (existing Electron bridge)
                  ▼
        ┌────────────────────┐
        │ Electron main      │  Single writer
        │ process            │  Holds encryption key
        ├────────────────────┤
        │ SQLite (encrypted) │
        └────────────────────┘
```

### Why This Matters

1. **No WAL lock contention** — only Electron writes SQLite
2. **No sqlite-vec in sandboxed process** — native library loading fails in sandbox
3. **Encryption key stays in Electron** — extensions never see it
4. **Extensions are stateless** — if app crashes, they queue intents and retry
5. **Testable independently** — extensions test via mocked broker, broker tests via Electron IPC

---

## The App Group Gotcha

**Critical before implementation:**

PersonalFlow Electron app is **almost certainly not Mac App Store sandboxed**. Non-sandboxed containing apps must use **team-prefixed group IDs** to access `~/Library/Group Containers/` the same way sandboxed extensions do.

**Example:**
```
Group ID: TEAM_ID.com.personalflow.crm.group
                  ↑
                  Team prefix is mandatory for non-sandboxed app
```

**Failure mode:** Mismatched prefixes fail *silently*. App and extension see different containers; IPC sockets don't exist from each other's perspective. Discover this late in testing, not in design.

**Validation checklist:**
- [ ] Confirm Electron app is **not** sandboxed (check Info.plist)
- [ ] Hardcode team-prefixed group ID in both Electron and broker
- [ ] Test socket creation/resolution before shipping
- [ ] Document group ID in implementation guide

---

## Scope & Deliverables

### 1. personalFlowBroker (new Swift target)

**What:** Launchd agent that acts as RPC server for sandboxed extensions.

**Responsibilities:**
- Listen on Unix socket in App Group container (e.g., `~/Library/Group Containers/TEAM_ID.group/personalflow.sock`)
- Accept JSON-RPC requests from extensions
- Queue intents if Electron isn't running (SMAppService wakes main app if needed)
- Forward validated intents to Electron via existing IPC bridge
- Return results or errors to caller

**NOT in scope:**
- Database access (zero)
- Encryption (zero)
- Persistent state (queue is ephemeral, held in memory until Electron processes it)

**Estimated effort:** 2 weeks
- Week 1: Socket setup, JSON-RPC frame, launchd registration via SMAppService
- Week 2: Intent queueing, Electron IPC coordination, error handling, tests

### 2. App Intents (Swift, new target)

**What:** Native Spotlight/Shortcuts intents exposed to OS.

**Intents (Phase 1):**
- `AddContactIntent` — "Add contact to PersonalFlow" (takes URL or vCard input)
- `LogInteractionIntent` — "Log interaction with [contact]" (takes contact + date + notes)
- `SearchNetworkIntent` — "Search my network for [query]" (returns contacts matching query)

**Each intent:**
- Validates input locally (e.g., is the URL valid?)
- Calls personalFlowBroker via JSON-RPC
- Returns result to OS (Spotlight displays it, Shortcuts chains it)

**Surfaces automatically in:**
- Spotlight search (user types "add contact")
- Shortcuts app (user drags intent into workflow)
- Apple Intelligence suggestions (OS decides when to propose)

**NOT in scope:**
- Custom UI (intents use system UI)
- Persistent intent storage (handled by OS)

**Estimated effort:** 2 weeks
- Week 1: Intents definition (App Intents framework), per-intent skeleton
- Week 2: Input validation, broker RPC calls, error handling, tests, App Store review prep

### 3. Share Extension (Swift, new target)

**What:** System Share Sheet action for one-click capture.

**Supported payloads:**
- URL (webpage, LinkedIn profile)
- vCard (contact card)
- Text selection (snippet to attach to contact)

**Flow:**
1. User taps Share in Safari / Mail / Notes / etc.
2. Selects "Add to PersonalFlow"
3. Extension extracts URL + metadata + selection
4. Calls personalFlowBroker: `"capture_from_share"` intent
5. If Electron is running: immediately processes capture
6. If not running: queues intent, SMAppService wakes app
7. User sees "Added to PersonalFlow" toast

**NOT in scope:**
- Custom capture UI (use system view controller for metadata editing)
- Linking to existing contacts (user does this in PersonalFlow after capture)

**Estimated effort:** 1 week
- Most boilerplate is Share Extension template
- Real work: payload extraction + broker call + error handling

### 4. Spotlight Indexing (Swift, within App Intents target)

**What:** Index contacts/companies into CoreSpotlight so they appear in system search.

**When indexed:**
- On app boot (initial index or re-index after permission changes)
- On contact create/update (via IPC listener in broker)

**What gets indexed:**
- Contact name (primary search term)
- Company name (secondary)
- Email addresses (searchable)
- Phone numbers (searchable)
- Headline (description for preview)

**Tapping a result:**
- Opens PersonalFlow to that contact (Electron handles deep link)

**NOT in scope:**
- Configurable index fields (use sensible defaults)
- Real-time sync (batch updates once per session)

**Estimated effort:** 1 week (bundled with App Intents)
- CoreSpotlight API is straightforward
- Real work: sync logic to catch contact updates

### 5. IPC Bridge: Electron ↔ personalFlowBroker

**What:** Extend existing Electron IPC to coordinate with broker.

**New handler in Electron main process:**
```
ipcMain.on('kg:extension-intent', (event, intent) => {
  // Validate, execute, return result
  // Can emit back to broker via socket
})
```

**Broker → Electron flow:**
```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "kg:extension-intent",
  "params": {
    "intent_type": "add_contact",
    "payload": { "url": "https://linkedin.com/in/..." }
  }
}
```

**Electron → Broker response:**
```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "result": {
    "success": true,
    "contact_id": "abc123",
    "message": "Contact added"
  }
}
```

**NOT in scope:**
- New Electron handlers for each intent (reuse existing contact/observation creation)
- Complex data transformation (keep IPC payloads flat, transform in Electron)

**Estimated effort:** 1 week (bundled into broker implementation)

---

## Key Design Decisions

### Decision 1: Single Socket vs. Per-Intent Sockets

**Chosen:** Single Unix socket, multiplexed JSON-RPC.

**Rationale:** Socket lifecycle is complex; one socket + JSON-RPC ID routing is simpler and matches Electron's existing IPC model.

### Decision 2: Queue in Broker or Electron?

**Chosen:** Broker queues in memory; Electron persists to database on success.

**Rationale:** Broker is ephemeral, only holds queue while OS wakes Electron. Once Electron processes intent, result is durable in KG.

### Decision 3: launchd Agent vs. XPC Service

**Chosen:** launchd agent (registered via SMAppService, no XPC needed).

**Rationale:** launchd is simpler for long-lived processes; XPC adds complexity for sandboxing we don't need (broker isn't sandboxed, extensions are).

### Decision 4: CoreSpotlight Sync Timing

**Chosen:** Batch on app boot + listen for KG changes.

**Rationale:** Real-time per-contact sync would hammer CoreSpotlight API; batch is sufficient for most use cases.

---

## Testing Strategy

### Unit Tests (per target)

- **personalFlowBroker:** Mock Electron IPC, test socket setup, JSON-RPC parsing, queue logic
- **App Intents:** Mock broker, test intent validation, parameter extraction, error cases
- **Share Extension:** Mock broker, test payload extraction (URL, vCard, text), error cases
- **Spotlight:** Mock CoreSpotlight, test indexing logic, dedup logic

### Integration Tests

- **Broker ↔ Electron:** Real socket, real IPC, mock SQLite (use test DB)
- **Extension ↔ Broker:** Real socket, real JSON-RPC, mock Electron (return canned responses)

### Manual Testing (before shipping to App Store)

- [ ] App and extensions see same App Group container (socket exists, is writable)
- [ ] Intents appear in Spotlight search
- [ ] Intents appear in Shortcuts app (draggable)
- [ ] Share Sheet shows "Add to PersonalFlow" action
- [ ] Capture works when Electron is running and when it's not
- [ ] SMAppService wakes app correctly
- [ ] Contacts indexed in Spotlight, tap opens PersonalFlow to correct contact
- [ ] Test on clean install (first grant of calendar access, if applicable)

---

## Dependencies & Constraints

- **Xcode 15+** (App Intents framework stability)
- **macOS 14.0+** target (Tahoe/macOS 26 for App Intents stability; older versions are untested)
- **Electron 42+** (native module ABI, existing IPC bridge)
- **SMAppService** (launchd agent registration, available since macOS 13)

---

## Risk Register

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|-----------|
| App Group ID mismatch causes silent socket failure | Medium | High | Validate socket early in broker startup; add debug logging |
| SQLite-vec loads in extension context, crashes | Low | High | Keep broker stateless; never link sqlite-vec in broker binary |
| App Store review rejects extensions (security/privacy) | Low | Medium | Test on App Store sandbox; get legal review of permission model |
| launchd agent doesn't wake on socket request | Low | High | Test SMAppService + socket interaction early; have fallback to manual wakeup |
| Concurrent contact updates flood Spotlight API | Low | Medium | Batch Spotlight updates, coalesce rapid changes |

---

## Handoff Criteria

- [ ] Spec reviewed and signed off
- [ ] Architecture diagram drawn (or use the one above)
- [ ] JSON-RPC interface defined (`contracts/rpc-schema.json`)
- [ ] Test plan written (unit + integration + manual)
- [ ] Xcode project structure created (targets for broker, App Intents, Share Extension)
- [ ] CI updated to build and codesign all targets
- [ ] Initial commit: broker skeleton + basic socket setup
