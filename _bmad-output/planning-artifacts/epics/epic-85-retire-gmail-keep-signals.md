---
epicNumber: 85
title: 'Retire Gmail Without Losing Its Signals'
status: 'draft'
program: 'assistant-front-end'
programFile: './program-assistant-front-end.md'
sourceFile: '_bmad-output/planning-artifacts/epics-assistant-front-end.md@f41f55a07'
shardedAt: '2026-10-08'
---

## Epic 85: Retire Gmail Without Losing Its Signals

_New 2026-10-05 (was draft Epic 77)._

Gmail goes behind a legacy flag with an export, then is removed. Google Calendar is re-homed, the blocklist survives, and the Agent Sensor becomes the only sensor. The deprecation ships only after the Cut 1 write tools (FR-36). Covers FR-23 to FR-27 and FR-36.

### Story 85.1: Gmail deprecation release

As an existing Gmail user,
I want a clear notice and an export before Gmail goes away,
So that I keep my scan history and know what replaces it.

**Acceptance Criteria:**

**Given** the "Gmail (legacy)" flag, off by default
**When** the app runs
**Then** no Gmail UI, IPC channel or OAuth prompt is reachable, and an in-app notice explains the change (FR-23)

**Given** the export
**When** the user runs it
**Then** it contains the scan history and the dismissed blocklist in a documented format

**Given** the release
**When** it is cut
**Then** it ships no earlier than the release containing Epics 77 and 78's propose and interaction tools, and its notes list them as already available (FR-36)

### Story 85.2: Calendar grant re-homing (blocked by PRD Q1)

As a Google Calendar user,
I want calendar sync to keep working after Gmail is removed,
So that a feature I never asked to lose isn't lost.

**Acceptance Criteria:**

**Given** PRD Q1 is decided in favour of re-homing
**When** the migration runs
**Then** the Google grant requests calendar-only scopes and holds no Gmail scope, with a one-time re-consent notice (FR-24)

**Given** the user declines re-consent
**When** sync next runs
**Then** it is shown as paused, not silently broken

### Story 85.3: Agent Sensor becomes the only sensor

As a user without Gmail,
I want tag and job-change suggestions to keep working,
So that retiring Gmail costs me no signals.

**Acceptance Criteria:**

**Given** the tag-link and job-change workflows
**When** Gmail no longer implements the sensor contracts
**Then** they run only on Agent Sensor envelopes, with their tests retargeted (FR-26)

**Given** the dismissed blocklist
**When** Gmail is disabled
**Then** it persists and keeps applying to agent proposals (FR-25)

**Given** the `DuplicateScanDeepGmail` prelude
**When** this story lands
**Then** it is removed or re-fed from the Agent Sensor

### Story 85.4: Remove the Gmail code

As the builder,
I want the Gmail integration removed one minor release after deprecation,
So that its verification cost and code are gone.

**Acceptance Criteria:**

**Given** the release after the deprecation release
**When** the removal lands
**Then** `src/plugins/gmail/**`, the renderer Gmail components and hooks, the Gmail tests, the 7 IPC channels (with all three mirrors) and the 57 i18n keys (en and fr) are removed (FR-23)
**And** typecheck, lint, IPC contract, circular-import and coverage gates stay green

### Story 85.5: Copy and vision cleanup

As a prospective user,
I want no screen or document to promise Gmail discovery,
So that the product describes what it actually does.

**Acceptance Criteria:**

**Given** the i18n catalogs and onboarding screens
**When** they are searched
**Then** no key or screen refers to connecting Gmail (FR-27)

**Given** the vision document, the personas document and the product PRD's Gmail section
**When** this story lands
**Then** they no longer present Gmail as the way in or the Networker persona as Gmail-dependent
