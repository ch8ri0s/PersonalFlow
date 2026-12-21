---
epicNumber: 68
title: 'macOS Extensions — App Store Launch'
status: 'superseded'
supersededBy: 67
supersededAt: '2026-09-02'
supersededReason: 'Duplicate of Epic 67. Both were emitted by the same authoring run (51b5b81d1, 2026-08-14) with near-identical story sets (Codesign/Notarize/Build, Submit to App Store, Monitor Post-Launch). The authored program is 4 epics — epics.md frontmatter says epicCount: 4 and its manifest lists only 64-67 — so 68 is a spurious fifth. Epic 67 is canonical: it depends on 64/65/66 and documents that integration testing is embedded in those epics, whereas 68 depended on 67. Epic 68 has zero implementation commits and was referenced nowhere. Number retained, never reuse it.'
stepsCompleted:
  - 'step-01-validate-prerequisites'
  - 'step-02-design-epics (in progress)'
dependencies:
  - 67
relatedEpics: []
sourceFile: 'specs/001-macos-extensions-phase1/spec.md'
authoredAt: '2026-08-14'
inputDocuments:
  - specs/001-macos-extensions-phase1/spec.md
  - specs/001-macos-extensions-phase1/plan.md
---

## Epic 68: macOS Extensions — App Store Launch

Codesign, notarize, submit extensions and main app update to App Store, and monitor post-launch. Handle App Store review, gather user feedback, and ensure zero critical crashes in first 100 users.

**FRs covered:** (support for all previous FRs in production environment)
**NFRs covered:** NFR9–NFR10 (zero crashes in first 100 users, App Store approval)
**Hard dependencies:** Epic 67 (all tests pass, quality gates pass)
**Standalone check:** ✅ App live on App Store; all extensions available to users; crash monitoring in place.

### Functional Requirements (this epic)

- All functionality from Epics 64–67 must work in production.

### Non-Functional Requirements (this epic)

- NFR9: Zero crashes in first 100 users (monitored via Sentry or equivalent).
- NFR10: App Store review must approve (no rejections on privacy/security grounds).

### Additional Requirements

- Codesigning and notarization of all targets.
- Provisioning profiles for broker, App Intents, Share Extension.
- App Store submission and review handling.
- Post-launch crash monitoring and user feedback collection.

## Stories

Sequencing: 68.1 prepares binaries; 68.2 submits to App Store; 68.3 monitors post-launch.

### Story 68.1: Codesign, Notarize, Build for Distribution

As an Electron engineer,
I want to build, codesign, and notarize all targets for App Store submission,
So that binaries meet macOS security requirements.

**Acceptance Criteria:**

**Given** all code is ready
**When** I run build for distribution
**Then** I generate:

- Codesigned binaries (development + distribution certs)
- Provisioning profiles for all targets (broker, App Intents, Share Extension)
- Notarized app bundle (sent to Apple, stapled with ticket)

**And** verification passes:

- `codesign -v -v` all binaries show valid signatures
- `stapler validate` confirms notarization ticket attached
- All entitlements are correct (no sandbox violations, app group matches)

---

### Story 68.2: Submit to App Store & Handle Review

As a product manager + engineer,
I want to submit PersonalFlow update to App Store,
So that extensions reach users.

**Acceptance Criteria:**

**Given** app is built and notarized
**When** I submit to App Store Connect
**Then** I:

- Increment app version (e.g., 1.1.0)
- Write release notes: "New: native Spotlight search, Shortcuts support, one-click Share Sheet capture"
- Upload binaries
- Mark build for review

**And** during review (expected 1–3 days):

- Respond promptly to any privacy/security questions
- Clarify entitlements (app groups, extensions, launchd agent)
- Provide legal review if needed

**And** once approved:

- App is live on App Store
- Users can update to see new extensions

---

### Story 68.3: Monitor Post-Launch & Support

As a developer,
I want to monitor crashes and user feedback,
So that I can fix issues quickly.

**Acceptance Criteria:**

**Given** app is live
**When** I monitor post-launch
**Then** I:

- Monitor Sentry (or equivalent) for crashes:
  - Watch for "socket not found" (indicates App Group mismatch in wild)
  - Watch for RPC timeouts, broker crashes, Spotlight indexing errors
- Respond to App Store reviews (positive feedback, bug reports)
- Prepare post-launch support doc (known issues, workarounds)

**And** success metrics:

- Zero critical crashes in first 100 users
- ≥3 users comment "feels native"
- Average rating ≥4.5 stars

---

**Milestone (End of Epic 68 / Phase 1 Complete):**

- [ ] App Store build live
- [ ] All extensions available to macOS users
- [ ] Crash monitoring in place
- [ ] User feedback collected
- [ ] Phase 1 complete
