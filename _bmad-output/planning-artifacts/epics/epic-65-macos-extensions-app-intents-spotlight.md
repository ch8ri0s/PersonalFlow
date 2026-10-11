---
epicNumber: 65
title: 'macOS Extensions — App Intents + Spotlight Integration'
status: 'in-progress'
statusVerifiedAt: '2026-09-02'
statusEvidence: 'Stories 65.1-65.7 all have implementation commits (65.1 e86fc0c53, 65.2 b566a10d2, 65.3 ec734da93, 65.4 d8d3ee4ad, 65.5 cf01db3e8 + a4c9c4333, 65.6/65.7 a95990466 + 849bc1065 + 367d0c630). Only Phase 1 is merged to dev (bd7e479fc, PR #825); Phase 2 (test coverage, App Store prep) and Phase 3 (socket bridge, privacy manifest, team-ID app-group resolution) remain on branch feature/epic-65-app-intents. Open blocker recorded in 34d8f4b59: Spotlight discovery.'
stepsCompleted:
  - 'step-01-validate-prerequisites'
  - 'step-02-design-epics (in progress)'
dependencies:
  - 64
relatedEpics: []
sourceFile: 'specs/001-macos-extensions-phase1/spec.md'
authoredAt: '2026-08-14'
inputDocuments:
  - specs/001-macos-extensions-phase1/spec.md
  - specs/001-macos-extensions-phase1/plan.md
  - specs/001-macos-extensions-phase1/contracts/rpc-schema.json
---

## Epic 65: macOS Extensions — App Intents + Spotlight Integration

Expose native Spotlight/Shortcuts intents and index contacts for system search. Create three App Intents (AddContact, LogInteraction, SearchNetwork) that surface in Spotlight, Shortcuts app, and Apple Intelligence. Implement CoreSpotlight indexing so contacts appear in system search with deep linking back to PersonalFlow.

**FRs covered:** FR7–FR12, FR20–FR23 (3 intents, input validation, RPC calls, Spotlight indexing, deep linking)
**NFRs covered:** NFR8–NFR10, NFR14–NFR15 (test coverage ≥80%, zero crashes, batch Spotlight updates, eventual consistency)
**Hard dependencies:** Epic 64 (broker must be ready to receive calls)
**Standalone check:** ✅ All 3 intents callable; contacts searchable in Spotlight; tap result opens app to correct contact.

### Functional Requirements (this epic)

**App Intents**

- FR7: App Intents target exposes AddContactIntent ("Add contact to PersonalFlow") accepting URL or vCard input.
- FR8: App Intents target exposes LogInteractionIntent ("Log interaction with [contact]") with contact picker, date, notes.
- FR9: App Intents target exposes SearchNetworkIntent ("Search my network for [query]") returning contact list.
- FR10: All intents validate input parameters locally before sending to broker.
- FR11: All intents call personalFlowBroker via JSON-RPC (add_contact, log_interaction, search_network methods).
- FR12: All intents return results to OS (surface in Spotlight search, Shortcuts app, Apple Intelligence).

**Spotlight Indexing**

- FR20: Spotlight indexing indexes all contacts by name, company, email, phone, headline.
- FR21: Spotlight indexing performs initial index on app boot via CoreSpotlight.
- FR22: Spotlight indexing updates index on contact create/update via IPC listener in broker.
- FR23: Spotlight search results open PersonalFlow to correct contact when user taps result (deep linking).

### Non-Functional Requirements (this epic)

- NFR8: Test coverage ≥80% on critical paths (intent validation, RPC generation, indexing logic).
- NFR9: Zero crashes in first 100 users.
- NFR10: App Store review must approve (no privacy/security rejections).
- NFR14: CoreSpotlight indexing must use batch updates, not real-time per-contact sync.
- NFR15: Spotlight index must achieve eventual consistency (handle concurrent contact updates safely).

### Additional Requirements

- All 3 intents surface automatically in Spotlight + Shortcuts + Apple Intelligence (no separate work).
- CoreSpotlight API for indexing.
- Batch coalescer for Spotlight updates (debounce within 1 second).
- Deep linking from Spotlight results to PersonalFlow main app.

## Stories

Sequencing: 65.1 creates target; 65.2–65.4 implement 3 intents; 65.5 adds Spotlight indexing; 65.6–65.7 add integration tests + App Store prep (no separate testing epic; testing is embedded here).

### Story 65.1: Set Up App Intents Swift Target & Framework

As a Swift engineer,
I want to create a new App Intents target,
So that I can define intents that surface in Spotlight and Shortcuts.

**Acceptance Criteria:**

**Given** a new Swift target under `src/macos/app-intents/`
**When** I build the target
**Then** it compiles with AppKit + AppIntents frameworks

**And** Info.plist includes App Intent shortcut permissions
**And** minimum deployment target is macOS 14.0
**And** there are no unused imports or compiler warnings

---

### Story 65.2: Implement AddContactIntent

As a user,
I want to say "Add contact to PersonalFlow" in Spotlight,
So that I can quickly add a contact from a URL or vCard without opening the app.

**Acceptance Criteria:**

**Given** I use Spotlight or Shortcuts
**When** I invoke "Add contact to PersonalFlow"
**Then** I can provide URL (required) or name (optional)

**And** the intent validates the URL locally (basic URI check)
**And** the intent calls broker's add_contact RPC method
**And** it returns: "Contact added: [Name]" on success, "[reason]" on error
**And** the intent works whether Electron is running or closed
**And** unit tests cover URL validation, RPC payload generation, response parsing

---

### Story 65.3: Implement LogInteractionIntent

As a user,
I want to log an interaction with a contact from Spotlight,
So that I don't have to open the app to record that I met someone.

**Acceptance Criteria:**

**Given** I invoke "Log interaction with [contact]" in Spotlight
**When** I interact with the intent
**Then** I can select a contact (picker fetches list from broker), date (defaults to now), notes (optional)

**And** the intent calls broker's log_interaction RPC method
**And** it returns: "Logged interaction with [Contact Name]" on success
**And** unit tests cover contact list fetching, date handling, RPC payload generation, response parsing

---

### Story 65.4: Implement SearchNetworkIntent

As a user,
I want to search my network from Spotlight,
So that I can find contacts without opening the app.

**Acceptance Criteria:**

**Given** I invoke "Search my network for [query]" in Spotlight
**When** I provide a search query
**Then** the intent calls broker's search_network RPC method

**And** it displays matching contacts (name, company, headline)
**And** tapping a contact opens PersonalFlow to that contact (deep link)
**And** empty results are handled gracefully
**And** unit tests cover query validation, RPC payload generation, result parsing

---

### Story 65.5: Implement Spotlight Indexing & CoreSpotlight Integration

As a developer,
I want to index all PersonalFlow contacts into CoreSpotlight,
So that users can search contacts directly in system Spotlight.

**Acceptance Criteria:**

**Given** PersonalFlow Electron app launches
**When** app initialization completes
**Then** the broker's SpotlightIndexer class fetches contacts and creates CSSearchableItem for each

**And** each item has title (contact name), description (company + headline), keywords (email, phone)
**And** all items are indexed via CoreSpotlight.default.index(items)

**And** when a contact is created/updated:

- Broker receives IPC event from Electron
- SpotlightIndexer calls indexContacts([updated_contact])
- Updates are batched/coalesced (1-second debounce window)

**And** when a contact is deleted:

- Broker receives kg:contact-deleted event
- SpotlightIndexer removes contact from index

**And** when user taps a Spotlight result:

- macOS opens PersonalFlow with deep link to that contact

**And** tests cover index builder, batch coalescer, deletion, deep linking

---

### Story 65.6: Test Coverage for App Intents & Spotlight

As a QA engineer,
I want comprehensive test coverage for all 3 intents and Spotlight indexing,
So that we can confidently launch.

**Acceptance Criteria:**

**Given** all App Intent code is implemented
**When** I run unit tests
**Then** coverage is ≥80% on AddContactIntent, LogInteractionIntent, SearchNetworkIntent, SpotlightIndexer

**And** I run integration tests:

- Mock broker, verify intents send correct RPC methods
- Mock Electron, verify intents receive correct responses

**And** I run manual tests:

- Spotlight search shows all 3 intents
- Intents are draggable in Shortcuts app
- Spotlight index shows contacts after creation
- Tapping Spotlight result opens PersonalFlow to correct contact

---

### Story 65.7: Integration Tests + App Store Submission Prep

As a QA engineer + Electron engineer,
I want comprehensive integration testing and App Store readiness verified,
So that this epic can ship independently and be ready for launch.

**Acceptance Criteria:**

**Given** all App Intents and Spotlight code is implemented
**When** I run integration tests
**Then** tests cover:

- Broker → Electron communication (AddContact, LogInteraction, SearchNetwork intents)
- Spotlight indexing sync with contact creation/update/deletion
- Deep linking from Spotlight result to PersonalFlow
- Contact list fetching for intent pickers
- All error scenarios (broker unreachable, malformed response, network errors)

**And** App Store submission prep includes:

- Entitlements verified (app groups, frameworks)
- Privacy manifest review
- Code signing checklist
- Localization strings in place (i18n network namespace)

**And** manual testing checklist:

- All 3 intents appear in Spotlight
- Intents callable from Shortcuts app
- Spotlight indexing updates contacts on creation/update
- Tapping Spotlight result opens PersonalFlow to correct contact
- No crashes under stress (100 rapid intents)

---

**Milestone (End of Epic 65):**

- [ ] 3 intents defined and callable
- [ ] Intents appear in Spotlight, Shortcuts, Apple Intelligence
- [ ] Spotlight indexing working (contacts synced, search results accurate)
- [ ] Test coverage ≥80% on all intents and indexing
- [ ] Integration tests pass (broker ↔ Electron, Spotlight sync)
- [ ] App Store submission prep complete
