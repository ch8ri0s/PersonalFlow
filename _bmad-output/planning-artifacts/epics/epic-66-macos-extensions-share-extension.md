---
epicNumber: 66
title: 'macOS Extensions — Share Extension'
status: 'draft'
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
---

## Epic 66: macOS Extensions — Share Extension

Implement one-click capture from system Share Sheet. Create a Share Extension that appears as "Add to PersonalFlow" action in Safari, Mail, Notes, and other macOS apps. Support capturing URLs, vCards, and text selections. Handle async responses (immediate if Electron is running, queued if closed) with clear user feedback.

**FRs covered:** FR13–FR19 (Share action, payload extraction, RPC call, async handling, user feedback)
**NFRs covered:** NFR8–NFR10 (test coverage, zero crashes, App Store approval)
**Hard dependencies:** Epic 64 (broker must be ready)
**Standalone check:** ✅ Share action available in all apps; capture works whether app is running or closed.

### Functional Requirements (this epic)

**Share Extension**

- FR13: Share Extension appears as "Add to PersonalFlow" action in system Share Sheet.
- FR14: Share Extension extracts and captures URLs (webpages, LinkedIn profiles).
- FR15: Share Extension extracts and captures vCards (contact cards).
- FR16: Share Extension extracts and captures text selections from source app context.
- FR17: Share Extension calls personalFlowBroker with capture_from_share intent.
- FR18: Share Extension handles async response (immediate if Electron running, queued if closed).
- FR19: Share Extension shows success/error feedback to user (toast or modal).

### Non-Functional Requirements (this epic)

- NFR8: Test coverage ≥80% on payload extraction and RPC call generation.
- NFR9: Zero crashes in first 100 users.
- NFR10: App Store review must approve (no privacy/security rejections).

### Additional Requirements

- Share Extension is a new Swift target with `com.apple.security.application-groups` entitlement.
- Reuses App Group container and IPC infrastructure from Epic 64.
- Lightweight UI (activity indicator while processing, no custom capture UI).
- Timeout handling (5s max wait for broker response).

## Stories

Sequencing: 66.1 creates target; 66.2 implements payload extraction; 66.3 completes RPC integration; 66.4 adds integration tests + App Store prep (no separate testing epic; testing embedded here).

### Story 66.1: Set Up Share Extension Target with Entitlements

As a Swift engineer,
I want to create a new Share Extension target,
So that "Add to PersonalFlow" action appears in system Share Sheet.

**Acceptance Criteria:**

**Given** a new Share Extension target under `src/macos/share-extension/`
**When** I build and sign it
**Then** the extension compiles without errors

**And** it has correct bundle identifier and Info.plist with Share action metadata
**And** it includes `com.apple.security.application-groups` entitlement (team-prefixed group ID)
**And** the extension is bundled into main PersonalFlow app

---

### Story 66.2: Implement Payload Extraction for URLs, vCards, and Text

As a Swift engineer,
I want to extract URLs, vCards, and text selections from Share Sheet payloads,
So that I can capture diverse content types.

**Acceptance Criteria:**

**Given** user taps Share in Safari and selects "Add to PersonalFlow"
**When** extension receives NSExtensionItem with content
**Then** it detects payload type and generates structured data:

- URL: { "source": "url", "url": "...", "metadata": {...} }
- vCard: { "source": "vcard", "vcard": "BEGIN:VCARD..." }
- Text: { "source": "text", "text": "...", "source_app": "Safari" }

**And** for URLs, it fetches metadata (title, description, image)
**And** for vCards, it parses name, emails, phone
**And** error handling covers missing payload, invalid vCard, network errors

**And** unit tests cover URL extraction, vCard parsing, text extraction, error cases

---

### Story 66.3: Implement Share Extension ↔ Broker RPC & User Feedback

As a Swift engineer,
I want to call broker's capture_from_share intent and show result to user,
So that user knows whether capture succeeded.

**Acceptance Criteria:**

**Given** extension extracts URL/vCard/text payload
**When** it calls broker's capture_from_share RPC method
**Then** it handles the async response:

- Success (Electron running): returns immediately with "Added to PersonalFlow"
- Success (Electron closed): returns "PersonalFlow is starting..." (queued)
- Error: shows "Failed to capture: [reason]"

**And** user sees feedback as toast (1–3 second fade)
**And** extension UI is lightweight (activity indicator, no custom capture UI)
**And** timeout handling (5s max wait, then return "queued" status)

**And** tests cover RPC call generation, response parsing, timeout handling, user feedback display

---

### Story 66.4: Integration Tests + App Store Submission Prep

As a QA engineer + Electron engineer,
I want comprehensive integration testing and App Store readiness verified,
So that this epic can ship independently and be ready for launch.

**Acceptance Criteria:**

**Given** all Share Extension code is implemented
**When** I run integration tests
**Then** tests cover:

- Share Extension → Broker RPC for all payload types (URL, vCard, text)
- Electron processing of capture_from_share intent
- Async response handling (immediate if Electron running, queued if closed)
- Payload extraction from Safari, Mail, Notes (real app sharing)
- Error scenarios (missing payload, network error, broker unreachable)
- Timeout handling (5s max wait)

**And** App Store submission prep includes:

- Entitlements verified (app groups, Share action metadata)
- Privacy manifest review
- Code signing checklist
- UI localization (no hardcoded strings)

**And** manual testing checklist:

- "Add to PersonalFlow" appears in Safari, Mail, Notes Share Sheet
- URL capture works (metadata extracted)
- vCard capture works (fields parsed)
- Text capture works (selection + context)
- Success/error feedback clear and visible
- Works when Electron is running and when closed
- No crashes under stress (rapid captures)

---

**Milestone (End of Epic 66):**

- [ ] Share Extension action available in Safari, Mail, Notes, etc.
- [ ] Payload extraction working (URL, vCard, text)
- [ ] Capture works when Electron is running and when closed
- [ ] User feedback clear and consistent
- [ ] Integration tests pass (Share → Broker → Electron → KG)
- [ ] App Store submission prep complete
