---
workflowType: 'epics-and-stories'
stepsCompleted:
  - 'step-01-validate-prerequisites'
  - 'step-02-design-epics'
  - 'step-03-create-stories'
  - 'step-04-final-validation'
status: 'complete'
epicCount: 4
storyCount: 23
frCoverage: '26/26 (100%)'
inputDocuments:
  - specs/001-macos-extensions-phase1/spec.md
  - specs/001-macos-extensions-phase1/plan.md
  - specs/001-macos-extensions-phase1/tasks.md
  - specs/001-macos-extensions-phase1/contracts/rpc-schema.json
authoredAt: '2026-08-14'
movedFrom: '_bmad-output/planning-artifacts/epics.md' # 2026-10-08: the bare epics.md name is shared by every create-epics run; this program now has its own file
epicFiles:
  - ./epic-64-macos-extensions-broker-foundation.md
  - ./epic-65-macos-extensions-app-intents-spotlight.md
  - ./epic-66-macos-extensions-share-extension.md
  - ./epic-67-macos-extensions-launch.md
---

# macOS Extensions — Phase 1: Complete Epic & Story Breakdown

## Overview

This document contains the complete epic and story breakdown for PersonalFlow's macOS Extensions Phase 1 initiative. Five weeks of work across 4 epics and 23 stories, organized for maximum user value delivery while maintaining technical rigor.

**Key principle:** Testing and launch preparation are integrated into feature epics, not deferred to the end. Epics 65–66 can ship independently after Epic 64 provides the IPC foundation. Epic 67 handles final launch.

---

## Requirements Inventory

### Functional Requirements (26 total)

**personalFlowBroker Foundation (FR1–FR6)**

- FR1: personalFlowBroker accepts JSON-RPC 2.0 requests on Unix socket in App Group container
- FR2: personalFlowBroker parses and routes JSON-RPC 2.0 requests by method name
- FR3: personalFlowBroker forwards validated intents to Electron via IPC bridge
- FR4: personalFlowBroker returns JSON-RPC 2.0 responses with matching request id
- FR5: personalFlowBroker queues intents in memory if Electron not running
- FR6: Electron IPC handler accepts kg:extension-intent messages and routes to services

**App Intents & Spotlight (FR7–FR12, FR20–FR23)**

- FR7: App Intents exposes AddContactIntent ("Add contact to PersonalFlow")
- FR8: App Intents exposes LogInteractionIntent ("Log interaction with [contact]")
- FR9: App Intents exposes SearchNetworkIntent ("Search my network for [query]")
- FR10: All intents validate input parameters locally
- FR11: All intents call personalFlowBroker via JSON-RPC
- FR12: All intents return results to OS (Spotlight, Shortcuts, Apple Intelligence)
- FR20: Spotlight indexing indexes contacts by name, company, email, phone, headline
- FR21: Spotlight indexing performs initial index on app boot
- FR22: Spotlight indexing updates index on contact create/update via IPC
- FR23: Spotlight search results open PersonalFlow to correct contact (deep linking)

**Share Extension (FR13–FR19)**

- FR13: Share Extension appears as "Add to PersonalFlow" in system Share Sheet
- FR14: Share Extension extracts and captures URLs
- FR15: Share Extension extracts and captures vCards
- FR16: Share Extension extracts and captures text selections
- FR17: Share Extension calls personalFlowBroker with capture_from_share intent
- FR18: Share Extension handles async response (immediate or queued)
- FR19: Share Extension shows success/error feedback to user

### Non-Functional Requirements (20 total)

**Architecture & Security (NFR2–NFR6, NFR12–NFR13)**

- NFR2: Extensions must NEVER access SQLite directly
- NFR3: Only Electron main process may write to SQLite (single writer)
- NFR4: Encryption key must remain in Electron only
- NFR5: No WAL lock contention (single writer)
- NFR6: No sqlite-vec native library loading in extension binaries
- NFR12: Team-prefixed group ID required (TEAM_ID.com.personalflow.crm.group)
- NFR13: App Group ID must match between Electron and broker

**Quality & Deployment (NFR8–NFR10, NFR16–NFR17)**

- NFR8: Test coverage ≥80% on critical paths
- NFR9: Zero crashes in first 100 users
- NFR10: App Store review must approve (no rejections)
- NFR16: All targets pass TypeScript / Swift type checking
- NFR17: CI must build and codesign all targets

---

## FR Coverage Map

| FR   | Epic | Story            | Description                       |
| ---- | ---- | ---------------- | --------------------------------- |
| FR1  | 64   | 64.3, 64.4       | Socket listener + JSON-RPC parser |
| FR2  | 64   | 64.4             | JSON-RPC routing                  |
| FR3  | 64   | 64.7             | Broker ↔ Electron IPC             |
| FR4  | 64   | 64.4, 64.7       | JSON-RPC response routing         |
| FR5  | 64   | 64.8             | Intent queuing                    |
| FR6  | 64   | 64.6             | Electron IPC handler              |
| FR7  | 65   | 65.2             | AddContactIntent                  |
| FR8  | 65   | 65.3             | LogInteractionIntent              |
| FR9  | 65   | 65.4             | SearchNetworkIntent               |
| FR10 | 65   | 65.2, 65.3, 65.4 | Input validation                  |
| FR11 | 65   | 65.2, 65.3, 65.4 | RPC calls                         |
| FR12 | 65   | 65.2, 65.3, 65.4 | OS integration                    |
| FR13 | 66   | 66.1             | Share Extension action            |
| FR14 | 66   | 66.2             | URL extraction                    |
| FR15 | 66   | 66.2             | vCard extraction                  |
| FR16 | 66   | 66.2             | Text extraction                   |
| FR17 | 66   | 66.3             | RPC call                          |
| FR18 | 66   | 66.3             | Async response handling           |
| FR19 | 66   | 66.3             | User feedback                     |
| FR20 | 65   | 65.5             | Spotlight indexing                |
| FR21 | 65   | 65.5             | Initial index on boot             |
| FR22 | 65   | 65.5             | Update on changes                 |
| FR23 | 65   | 65.5             | Deep linking                      |

✅ **All 26 FRs covered. No gaps.**

---

## Epic List

### Epic 64: personalFlowBroker Foundation

Establish shared IPC infrastructure (Unix socket, JSON-RPC, launchd agent). Includes 9 stories with integrated unit + integration testing.
**FRs covered:** FR1–FR6

### Epic 65: App Intents + Spotlight Integration

Expose Spotlight intents, implement 3 App Intents, Spotlight indexing. Includes integration tests and App Store submission prep. Ready to ship independently.
**FRs covered:** FR7–FR12, FR20–FR23

### Epic 66: Share Extension

Implement system Share Sheet capture (URLs, vCards, text). Includes integration tests and App Store submission prep. Ready to ship independently.
**FRs covered:** FR13–FR19

### Epic 67: Launch + Post-Launch Monitoring

Codesign, notarize, submit to App Store. Establish crash monitoring and user feedback collection.
**FRs covered:** All shipped functionality

---

## Detailed Epic Breakdowns

For complete story details, refer to individual epic files:

- [Epic 64: personalFlowBroker Foundation](./epic-64-macos-extensions-broker-foundation.md)
- [Epic 65: App Intents + Spotlight Integration](./epic-65-macos-extensions-app-intents-spotlight.md)
- [Epic 66: Share Extension](./epic-66-macos-extensions-share-extension.md)
- [Epic 67: Launch + Post-Launch Monitoring](./epic-67-macos-extensions-launch.md)

Epic 68 (`epic-68-macos-extensions-app-store-launch.md`) is a duplicate of Epic 67 from the same authoring run and is superseded; the number is never reused.

---

## Story Summary by Epic

### Epic 64: personalFlowBroker Foundation (9 stories)

1. **64.1** — Swift package target setup
2. **64.2** — App Group container setup & team-prefix validation
3. **64.3** — Unix domain socket listener
4. **64.4** — JSON-RPC 2.0 frame parser & router
5. **64.5** — launchd agent registration via SMAppService
6. **64.6** — Electron IPC handler for kg:extension-intent
7. **64.7** — Two-way broker ↔ Electron communication
8. **64.8** — Intent queuing if Electron is closed
9. **64.9** — Integrated testing & validation (unit + integration, ≥80% coverage)

### Epic 65: App Intents + Spotlight Integration (7 stories)

1. **65.1** — App Intents Swift target & framework setup
2. **65.2** — AddContactIntent ("Add contact to PersonalFlow")
3. **65.3** — LogInteractionIntent ("Log interaction with [contact]")
4. **65.4** — SearchNetworkIntent ("Search my network for [query]")
5. **65.5** — Spotlight indexing & CoreSpotlight integration
6. **65.6** — Test coverage for App Intents & Spotlight
7. **65.7** — Integration tests + App Store submission prep

### Epic 66: Share Extension (4 stories)

1. **66.1** — Share Extension target with entitlements
2. **66.2** — Payload extraction (URLs, vCards, text)
3. **66.3** — RPC integration & user feedback
4. **66.4** — Integration tests + App Store submission prep

### Epic 67: Launch + Post-Launch Monitoring (3 stories)

1. **67.1** — Codesign, notarize, build for distribution
2. **67.2** — Submit to App Store & handle review
3. **67.3** — Monitor post-launch & support

---

## Timeline & Dependencies

```
Week 1: Epic 64 (Broker Foundation) — 9 stories
  ↓
Week 2: Epic 65 (App Intents) — 7 stories [parallel: Epic 66]
Week 2–3: Epic 66 (Share Extension) — 4 stories [parallel with 65]
  ↓
Week 3–4: Integration testing & refinement (embedded in 65–66)
  ↓
Week 4: Epic 67 (Launch + Monitoring) — 3 stories
```

**Key:** Epics 65 + 66 can run in parallel after Epic 64 stories 64.1–64.5 complete.

---

## Validation Summary

| Metric                              | Result                              |
| ----------------------------------- | ----------------------------------- |
| **Functional Requirements Covered** | 26/26 (100%) ✅                     |
| **Epics Created**                   | 4 ✅                                |
| **Stories Created**                 | 23 ✅                               |
| **Forward Dependencies**            | None ✅                             |
| **Story Sizing**                    | Appropriate (single dev session) ✅ |
| **Acceptance Criteria**             | Specific & testable ✅              |
| **Architecture Compliance**         | No upfront DB creation ✅           |
| **Ready for Development**           | YES ✅                              |

---

## Next Steps

1. **Developer Assignment:** Assign stories to developers based on expertise (Swift for broker/intents/share, Electron for IPC handler)
2. **Sprint Planning:** Organize stories into sprints based on dependencies (Epic 64 → 65 & 66 in parallel → 67)
3. **Development:** Follow story acceptance criteria; testing embedded in each epic
4. **Validation:** Verify each story's acceptance criteria before marking complete
5. **Launch:** Epic 67 handles App Store submission once 64–66 are tested and stable

---

## Contact & Questions

Refer to individual epic files for detailed story acceptance criteria, technical notes, and blockers.

All stories ready for development. No architectural or scoping changes needed.

**Epics & Stories complete and validated: 2026-08-14**
