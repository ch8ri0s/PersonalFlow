---
epicNumber: 83
title: 'Review Console Triage for an Agent-Fed Inbox'
status: 'draft'
program: 'assistant-front-end'
programFile: './program-assistant-front-end.md'
sourceFile: '_bmad-output/planning-artifacts/epics-assistant-front-end.md@f41f55a07'
shardedAt: '2026-10-08'
---

## Epic 83: Review Console Triage for an Agent-Fed Inbox

_New 2026-10-05 (was draft Epic 75)._

The user triages agent proposals in bulk, dismisses from chat, and keeps merge and delete in the console. Covers FR-28, FR-29, FR-30 and UX-DR5. **Gate:** run `bmad-ux` before development.

### Story 83.1: Batch triage

As Léa with 74 proposed contacts,
I want to accept or dismiss many proposals at once,
So that a large import takes one pass, not seventy clicks.

**Acceptance Criteria:**

**Given** a filtered set of proposals
**When** the user chooses "Accept all" or "Dismiss all"
**Then** the whole set is processed in one action (FR-28)
**And** "Dismiss all from this sender domain" also adds the domain to the blocklist

**Given** the Inbox
**When** it renders
**Then** the count and the age of the oldest item are always visible

**Given** 60 selected proposals
**When** the user accepts them
**Then** 60 entities are created with provenance in under 5 s (NFR-3)

**Given** agent proposals in a selection
**When** the user bulk-accepts
**Then** they are grouped per agent session, never approved inside a mixed select-all, and never auto-approved by confidence

### Story 83.2: Dismiss and count from chat; irreversible actions stay in the console

As Alex, who opens the app once a week,
I want my assistant to report and clear my Inbox,
So that it doesn't rot between visits.

**Acceptance Criteria:**

**Given** this story adds `dismiss-proposal` (class `dismiss-proposal`, AD-23), alongside the `inbox-status` tool (Story 81.2)
**When** a host calls them
**Then** proposals are dismissed by id and the count and age are returned, both audited (FR-30)

**Given** a chat request to accept a proposal
**When** the assistant handles it
**Then** no accept tool exists, and the Skill tells the user to approve in PersonalFLOW with a deep link

**Given** the weekly-review skill
**When** it finds merge candidates
**Then** it lists them with a console deep link (FR-29)

**Given** the tool catalog
**When** a catalog test runs
**Then** no tool executes a merge or a delete
