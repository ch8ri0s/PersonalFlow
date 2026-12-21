# Phase 1 Task Breakdown

**Epic:** macOS Extensions — Phase 1  
**Total estimate:** 5 weeks (1 Swift engineer + 0.5 Electron engineer)  
**Difficulty:** Medium (new native code, sandboxing concepts, IPC coordination)

---

## Week 1: Broker Foundation

### T1.1: personalFlowBroker Package Setup
- Create new Swift package target under `src/macos/personalflow-broker/`
- Add Package.swift with dependencies: Foundation, SMAppService
- Create directory structure: Sources/, Tests/, Package.swift
- Set up scheme for debugging (attach to main process)
- **Owner:** Swift engineer | **Effort:** 0.5 days

### T1.2: App Group Container Setup
- Define team-prefixed group ID (e.g., `com.personalflow.crm.group`)
- Add App Group entitlements to broker Info.plist
- Create test: verify Electron app can also access same container
- Log group container path on broker startup (debug aid)
- **Owner:** Swift engineer | **Effort:** 0.5 days
- **Blocker:** Confirm Electron app is not sandboxed; validate group ID format

### T1.3: Unix Socket Listener
- Implement socket creation in App Group container (~`personalflow.sock`)
- Bind listener; implement accept loop (one connection at a time is fine for Phase 1)
- Handle socket cleanup on broker shutdown
- Add test: can create socket, connect from another process, send bytes
- **Owner:** Swift engineer | **Effort:** 1 day

### T1.4: JSON-RPC Frame Parser
- Parse incoming JSON-RPC 2.0 requests: method, params, id
- Validate request structure (reject malformed)
- Route to method handlers (stub for now; real handlers come Week 1–3)
- Return JSON-RPC response with id
- Add test: parse valid/invalid requests, verify routing
- **Owner:** Swift engineer | **Effort:** 1 day

### T1.5: Broker Startup & launchd Registration
- Implement broker main: parse arguments, start socket listener
- Register broker as launchd agent via SMAppService
- Ensure broker restarts if killed (launchd auto-restart)
- Add logging to track startup/shutdown
- Test: kill broker, verify launchd restarts it
- **Owner:** Swift engineer | **Effort:** 1 day
- **Blocker:** T1.3 (socket must be ready)

### T1.6: Electron IPC Handler Extension
- Add `ipcMain.on('kg:extension-intent', handler)` in Electron main process
- Handler: accept intent type + params, route to appropriate service
- Return structured response (success/contact_id or error/message)
- Add logging to track intent processing
- Add test (unit): mock broker call, verify handler routing
- **Owner:** Electron engineer (0.5 days, can start in parallel with T1.3)
- **Effort:** 1 day total

### T1.7: Broker ↔ Electron Communication
- Broker: implement `call_electron` helper (send RPC to Electron via IPC bridge)
- Electron: add reverse IPC channel for broker to call main process
- Test (integration): broker sends intent to Electron, gets response
- **Owner:** Shared (Swift + Electron) | **Effort:** 1 day
- **Blocker:** T1.4, T1.6

**Milestone:** End of Week 1
- [ ] Broker socket working, accepts JSON-RPC, routes to handlers
- [ ] Electron IPC handler working, processes intents
- [ ] Socket lifecycle tested (startup, shutdown, crash recovery)

---

## Week 2: App Intents & Spotlight

### T2.1: App Intents Target & Framework Setup
- Create new App Intents target under `src/macos/app-intents/`
- Import AppKit, AppIntents frameworks
- Create base intent class (inherits from AppIntent)
- Set up Info.plist with App Intent shortcut permissions
- **Owner:** Swift engineer | **Effort:** 0.5 days
- **Blocker:** T1.3 (broker must be ready to receive calls)

### T2.2: AddContactIntent
- Define intent: "Add contact to PersonalFlow"
- Input parameters: URL (required), name (optional)
- Validation: is URL valid? can we extract metadata?
- RPC call: `add_contact` intent to broker with URL + metadata
- Handle response: return contact_id to user
- Add test (unit): mock broker, test parameter validation
- **Owner:** Swift engineer | **Effort:** 1 day
- **Blocker:** T1.4 (broker RPC parsing)

### T2.3: LogInteractionIntent
- Define intent: "Log interaction with contact"
- Input parameters: contact (picker), date, notes (text)
- Contact picker: fetches PersonalFlow contact list from broker (first call)
- RPC call: `log_interaction` to broker with contact_id + date + notes
- Handle response: return confirmation to user
- Add test (unit): mock broker, test contact picker flow
- **Owner:** Swift engineer | **Effort:** 1.5 days

### T2.4: SearchNetworkIntent
- Define intent: "Search my network for [query]"
- Input parameters: query text (required)
- RPC call: `search_network` to broker with query
- Response parsing: return array of contacts to user
- Handle empty results gracefully
- Add test (unit): mock broker, test query parsing
- **Owner:** Swift engineer | **Effort:** 1 day

### T2.5: Spotlight Integration & Indexing
- Add CoreSpotlight framework to App Intents target
- Implement `SpotlightIndexer` class:
  - `indexContacts(contacts: [Contact])` → CoreSpotlight index
  - `deleteContactIndex(contactId: String)` → remove from index
- Add listener in broker: on Electron IPC "contact-created", call `indexContacts`
- Batch coalescer: debounce rapid updates (coalesce within 1 second)
- Add test (unit): indexer generates valid CSSearchableItem array
- Add test (manual): search Spotlight for contact, verify result
- **Owner:** Swift engineer | **Effort:** 1.5 days
- **Blocker:** T2.2, T2.3, T2.4 (need to test intents in Spotlight)

### T2.6: Test Coverage for Week 2
- Unit tests for each intent (parameter validation, RPC generation)
- Integration tests: broker → Electron → KG (mock KG, real broker/Electron)
- Manual tests: Spotlight search, Shortcuts app drags intent into workflow
- Add test checklist to ensure all 3 intents show in Spotlight
- **Owner:** QA / Swift engineer | **Effort:** 1 day

**Milestone:** End of Week 2
- [ ] 3 intents defined and callable
- [ ] Intents appear in Spotlight, Shortcuts apps
- [ ] Spotlight indexing working (contact list syncs, search results accurate)

---

## Week 3: Share Extension

### T3.1: Share Extension Target Setup
- Create new Share Extension target under `src/macos/share-extension/`
- Add UIActivityItemProvider (or equivalent)
- Request `com.apple.security.application-groups` entitlement
- Create Info.plist with Share action metadata
- **Owner:** Swift engineer | **Effort:** 0.5 days
- **Blocker:** T1.2 (app group must be defined)

### T3.2: Payload Extraction
- Implement extractors for 3 payload types:
  - URL: extract, validate, get metadata (title, description from webpage)
  - vCard: parse contact name, emails, phone
  - Text: capture selection + source app context
- Add test (unit): extract payload from mock share items
- **Owner:** Swift engineer | **Effort:** 1 day

### T3.3: Share Extension UI & User Feedback
- Simple UI: show activity indicator while processing
- On success: toast "Added to PersonalFlow" + contact name (if new)
- On error: show error message "Failed to capture: [reason]"
- No heavy UI; keep it lightweight (users expect Share to be fast)
- **Owner:** Swift engineer | **Effort:** 0.5 days

### T3.4: RPC Integration
- Share Extension calls broker: `capture_from_share` intent
- Pass: payload type (url/vcard/text), content, metadata
- Handle async response (Electron processes capture, returns contact_id)
- Timeout: if Electron doesn't respond in 5s, queue intent locally
- **Owner:** Swift engineer | **Effort:** 1 day
- **Blocker:** T1.4 (broker RPC)

### T3.5: Test Coverage for Week 3
- Unit: payload extraction, RPC generation
- Integration: Share Extension → Broker → Electron → KG (mock KG)
- Manual: Share URL/vCard/text from Safari/Mail/Notes, verify capture
- Test both: Electron running (immediate) and Electron closed (queue + SMAppService wakeup)
- **Owner:** QA / Swift engineer | **Effort:** 1 day

**Milestone:** End of Week 3
- [ ] Share Extension action available in all macOS apps
- [ ] Payload extraction working for URL, vCard, text
- [ ] Capture works when Electron is running and when queued

---

## Week 4: Integration & Hardening

### T4.1: Cross-Target Integration Testing
- All targets together: broker + App Intents + Share Extension
- Test socket stress: rapid intents from multiple sources (concurrent calls)
- Test app lifecycle: launch Electron, extensions call broker, close app, open again
- **Owner:** QA / Swift engineer | **Effort:** 1 day

### T4.2: SMAppService Wakeup Testing
- Scenario: Electron closed, user shares URL from Safari
- Share Extension calls broker, broker detects Electron not running
- SMAppService wakes Electron, broker queues intent
- Verify: Electron processes intent, adds contact
- **Owner:** Swift engineer | **Effort:** 1 day
- **Blocker:** T1.5 (launchd registration)

### T4.3: Graceful Degradation & Error Handling
- Socket unreachable: Share Extension shows error, doesn't crash
- Broker crashes: next intent call waits for restart (launchd), retries
- Electron crash mid-intent: broker returns error, Share Extension shows "retry"
- App Group permission denied: log warning, degrade to noop (no capture)
- **Owner:** Swift engineer | **Effort:** 1 day

### T4.4: Code Quality & Cleanup
- Lint: Swift, JSON-RPC payloads
- Type safety: no `Any`, no forced unwraps without comments
- Remove debug logging; finalize production logging levels
- Test coverage ≥80% on critical paths (socket, RPC, payload extraction)
- **Owner:** Swift engineer | **Effort:** 1 day

### T4.5: Documentation
- **IPC Contract:** Write `contracts/rpc-schema.json` (all intent types, params, responses)
- **Debugging Guide:** how to inspect socket, test intents from terminal, view logs
- **Troubleshooting:** App Group ID mismatch, socket not found, permission denied
- Add comments to critical code paths (broker socket, RPC routing)
- **Owner:** Swift engineer + Electron engineer | **Effort:** 1 day

### T4.6: App Store Checklist
- [ ] All binaries codesigned (dev + distribution certs)
- [ ] Provisioning profiles valid for all targets
- [ ] Entitlements reviewed: app groups, sandbox exceptions
- [ ] Privacy manifest created (app group access, reason)
- [ ] Crash reporter configured (Sentry or equivalent)
- **Owner:** Electron engineer (infra) | **Effort:** 1 day

**Milestone:** End of Week 4
- [ ] All systems stable, integration tested
- [ ] Manual testing checklist complete
- [ ] Code quality gates pass
- [ ] Ready for App Store submission

---

## Week 5: App Store Launch

### T5.1: Build & Notarization
- Build all targets with distribution certs
- Notarize Electron app bundle (macOS security requirement)
- Verify staple: `codesign -v -v` all binaries
- Test build locally: verify extensions still work after signing
- **Owner:** Electron engineer | **Effort:** 1 day

### T5.2: App Store Submission
- Increment app version (e.g., 1.1.0)
- Write release notes: "New: Spotlight integration, Shortcuts support, system Share Sheet"
- Upload to App Store Connect
- Monitor for review; respond to any security/privacy questions
- Expected review time: 1–3 days
- **Owner:** Electron engineer | **Effort:** 0.5 days

### T5.3: Monitoring & Launch
- Monitor Sentry for crashes (broker socket, RPC failures)
- Watch for patterns: "socket not found" (indicates deployment issue)
- Respond to user feedback: slow Spotlight indexing, stale results, etc.
- Prepare post-launch support doc (known issues, workarounds)
- **Owner:** Electron engineer | **Effort:** 0.5 days (ongoing Week 5+)

### T5.4: Cleanup & Documentation Update
- Remove TODO comments related to Phase 1
- Update CLAUDE.md with new targets + architecture diagram
- Archive temporary workarounds (if any)
- Close spec: mark as complete, link to launch announcement
- **Owner:** Swift engineer | **Effort:** 0.5 days

**Milestone:** End of Week 5
- [ ] App Store build live
- [ ] All extensions available to macOS users
- [ ] Zero critical crashes in first week

---

## Dependency Graph

```
T1.2 (App Group)
  ├─ T1.3 (Socket) ✓
  │   └─ T1.4 (JSON-RPC)
  │       ├─ T1.5 (launchd)
  │       └─ T1.6 (IPC Handler)
  │           └─ T1.7 (Broker ↔ Electron)
  │               ├─ T2.2 (AddContact)
  │               ├─ T2.3 (LogInteraction)
  │               ├─ T2.4 (SearchNetwork)
  │               ├─ T2.5 (Spotlight)
  │               └─ T3.4 (Share Extension RPC)
  │
  └─ T3.1 (Share Extension entitlements)

T2.1–T2.5 can run in parallel after T1.7 is done.
T3.1–T3.5 can run in parallel after T1.7 is done.
T4.1–T4.6 wait for T2, T3 (serial end of Week 3).
T5.1–T5.4 wait for T4 (serial end of Week 4).
```

---

## Owner & Effort Summary

| Task | Owner | Effort | Week |
|------|-------|--------|------|
| T1.1–T1.7 | Swift (primary) + Electron (0.5d) | 4 days | 1 |
| T2.1–T2.6 | Swift (primary) | 4 days | 2 |
| T3.1–T3.5 | Swift (primary) | 3.5 days | 3 |
| T4.1–T4.6 | Swift (primary) + Electron (1d) | 5 days | 4 |
| T5.1–T5.4 | Electron (primary) + Swift (0.5d) | 2 days | 5 |
| **Total** | 1 Swift + 0.5 Electron | **~20 days** | **5 weeks** |

(Assumes 1 person per primary owner; parallel work where noted.)
