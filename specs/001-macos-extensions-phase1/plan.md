# Phase 1 Implementation Plan

**Goal:** Ship App Intents, Share Extension, Spotlight, and personalFlowBroker as the foundation for all future macOS extensions.

**Timeline:** 5 weeks  
**Start date:** [TBD]  
**Critical path:** personalFlowBroker socket setup → all extensions depend on it

---

## Week 1: Foundation & Broker

**Objective:** Establish personalFlowBroker, socket setup, and IPC bridge to Electron.

### Broker Target Setup
- [ ] Create new Swift package target: `personalflow-broker`
- [ ] Add SMAppService dependency for launchd registration
- [ ] Build basic socket listener (Unix domain socket in App Group container)
- [ ] JSON-RPC frame parser (parse requests, route by method name)
- [ ] Validate app group ID matches Electron (team-prefix check)

### IPC Bridge Extension (Electron side)
- [ ] Add handler: `ipcMain.on('kg:extension-intent', ...)`
- [ ] Route intent to appropriate service (contact creation, interaction logging, etc.)
- [ ] Return structured response (success/error + payload)

### Tests (Week 1)
- [ ] Unit: Socket creation, JSON-RPC parsing
- [ ] Unit: IPC handler routing
- [ ] Integration: Broker ↔ Electron via real socket + mock data

**Outcome:** Two-way RPC working. Can send test intent from terminal to Electron; app processes it.

---

## Week 2: App Intents

**Objective:** Define 3 core intents and surface them to OS.

### App Intents Definition
- [ ] Create new App Intents target
- [ ] Define `AddContactIntent` (URL input → RPC call → return contact ID)
- [ ] Define `LogInteractionIntent` (contact picker + date picker → RPC call)
- [ ] Define `SearchNetworkIntent` (text input → RPC call → return contact list)
- [ ] Each intent: input validation, error handling, RPC call to broker

### Spotlight Integration
- [ ] App Intents automatically surface to Spotlight (no separate work)
- [ ] Test intent appears in Spotlight search
- [ ] Test intent chaining in Shortcuts app

### CoreSpotlight Indexing (Week 2, end)
- [ ] Add to App Intents target (lightweight, reuses target)
- [ ] CoreSpotlight index builder (contact list → CSSearchableItem array)
- [ ] Listener on Electron IPC for contact create/update events
- [ ] Batch coalescer (debounce rapid updates)
- [ ] Delete index on contact removal

### Tests (Week 2)
- [ ] Unit: Intent parameter validation per intent
- [ ] Unit: RPC payload generation
- [ ] Unit: CoreSpotlight index builder
- [ ] Integration: Broker → Electron → CoreSpotlight update
- [ ] Manual: Spotlight search, Shortcuts app, contact tap opens PersonalFlow

**Outcome:** 3 intents callable from Spotlight + Shortcuts + Apple Intelligence. Contacts searchable in Spotlight.

---

## Week 3: Share Extension

**Objective:** Implement Share Sheet capture path.

### Share Extension Target
- [ ] Create new Share Extension target
- [ ] Request `com.apple.security.application-groups` entitlement (app group access)
- [ ] Implement `UIActivityItemProvider` (or equivalent for macOS)
- [ ] Payload extraction: URL, vCard, rich text
- [ ] Error handling: missing payload, broker unreachable

### RPC Integration
- [ ] Call broker: `capture_from_share` intent
- [ ] Pass URL + metadata + selection
- [ ] Handle async response (broker processes or queues)
- [ ] Show result to user (toast or brief modal)

### Tests (Week 3)
- [ ] Unit: Payload extraction (URL, vCard, text)
- [ ] Unit: RPC call generation
- [ ] Integration: Share Extension → Broker → Electron → KG
- [ ] Manual: Share from Safari/Mail/Notes, verify capture in PersonalFlow

**Outcome:** Share Sheet action available in all apps. One-click capture from any URL/email/text.

---

## Week 4: Polish & Testing

**Objective:** Cross-target testing, edge cases, App Store readiness.

### Integration Testing
- [ ] Broker + all extensions together (socket stress test, concurrent intents)
- [ ] App launch sequence: broker startup, extension registration
- [ ] SMAppService wakeup: launch Electron from extension when app is closed
- [ ] Graceful degradation: Electron crashes mid-intent, extension shows error

### Edge Cases & Error Handling
- [ ] Broker socket unreachable (extension shows user-friendly error)
- [ ] Malformed RPC response (extend timeout, retry)
- [ ] App Group permission denied (log and graceful degrade)
- [ ] Contact deletion while Spotlight is updating (no crash, eventual consistency)

### Code Quality
- [ ] All targets pass linting
- [ ] Type safety in Swift (no `Any` in interfaces)
- [ ] Test coverage ≥80% on critical paths (socket, RPC parsing, intent handling)

### Documentation
- [ ] IPC contract documented in `contracts/rpc-schema.json`
- [ ] Debugging guide: how to inspect socket, test intents locally
- [ ] Troubleshooting: common failure modes (App Group ID mismatch, socket not found)

**Outcome:** All systems stable, manual testing complete, ready for App Store submission.

---

## Week 5: App Store & Launch

**Objective:** Submit extensions and main app update to App Store.

### Codesigning & Notarization
- [ ] Provision all targets (broker, App Intents, Share Extension)
- [ ] Generate provisioning profiles (development + distribution)
- [ ] Build + notarize all binaries (macOS security requirement)

### App Store Submission
- [ ] Bundle extensions into main app binary
- [ ] Submit Electron app update (includes new extensions + broker)
- [ ] Handle App Store review questions (privacy, security, entitlements)
- [ ] Prepare release notes (highlight new Spotlight/Shortcuts integration)

### Launch & Monitoring
- [ ] Monitor crash reports (Sentry, or equivalent)
- [ ] Watch for "broker socket not found" errors (indicates App Group mismatch)
- [ ] Listen for user feedback: "Spotlight results are stale," "Share action is slow"

### Cleanup
- [ ] Remove legacy LinkedIn scraper (Puppeteer) if Safari Web Extension replaces it (Phase 2)
- [ ] Archive temporary workarounds

**Outcome:** App Store build live. All extensions available to macOS users.

---

## Critical Path & Milestones

```
Week 1: Broker socket (gates all others)
  ├─ Week 2: App Intents (gates Spotlight)
  │   └─ Spotlight indexing (done by end of Week 2)
  └─ Week 3: Share Extension (parallel to Week 2)
      └─ Integration testing (Week 4)
          └─ App Store submission (Week 5)
```

**Serialized dependency:** Broker must be solid before App Intents/Share Extension are testable.

---

## Resource Needs

- **1 iOS engineer** OR **1 Swift engineer** (familiar with native macOS APIs)
- **0.5 Electron engineer** (for IPC handler extension, can overlap with other work)
- **QA: ~3 days** (manual testing, edge cases, App Store checklist)

---

## Success Criteria

- [ ] All 3 intents appear in Spotlight search
- [ ] Intents callable from Shortcuts app
- [ ] Share Sheet "Add to PersonalFlow" action available in Safari, Mail, etc.
- [ ] Contacts indexed in Spotlight; tapping opens PersonalFlow to contact
- [ ] App Store review approved (no rejections on privacy/security grounds)
- [ ] Zero crashes in first 100 users
- [ ] User feedback: "feels native" (at least 3 independent comments)
