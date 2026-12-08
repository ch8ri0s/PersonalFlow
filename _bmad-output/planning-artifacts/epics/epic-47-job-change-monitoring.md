---
epicNumber: 47
title: 'VIP Job-Change Monitoring (Parallel)'
status: 'deferred'
deferredAt: '2026-12-08'
dependencies:
  - 60 # Parallel Connector Plugin — foundation stories only (60.1 connection, 60.2 ledger); NOT the research UI
relatedEpics:
  - 9 # Mac Contacts Sync — FR48 change-detection concept precedent
  - 11 # Relationship Intelligence — consumer of job-change signals
  - 15 # Activity Center — monitor check visibility
  - 44 # LinkedIn Profile Tab — adjacent opt-in job-title diff concept
sourceFile: 'archive/epics-parallel-enrichment.md (authored 2026-06-10 from Parallel.ai cost/benefit review + three-round elicitation: Shark Tank, Critical Perspective, Red Team)'
authoredAt: '2026-06-10'
---

## Epic 47: VIP Job-Change Monitoring (Parallel)

Users can place selected VIP contacts under standing job-change watch: the system tracks exactly those contacts (primary mechanism: Parallel Monitor watches, validated by spike), checks for detection events on a battery-friendly schedule, and surfaces detected job changes as cited, confidence-scored suggestions — accepting one updates the contact's career history through the existing works_at/formerly_at timeline patterns. Monitoring is pausable per contact and globally, hard-bounded by the spend cap, and consent never outlives its subject.

**FRs covered:** FR-PE12 through FR-PE16 (defined inline below), FR-PE17 (monitoring costs), FR-PE18 (watch auto-pause at spend cap)
**NFRs covered:** NFR-PE1 through NFR-PE11 — defined in `epic-60-parallel-contact-research.md`; they apply to this epic in full
**Hard dependencies:** Epic 60 **foundation stories only** (connector plugin, key + consent, audit, cost ledger + spend cap, suggestion landing zone) — NOT the research preview/flow UI; Epic 47 work can start in parallel once Epic 60's foundation lands
**Deferred 2026-12-08:** deferred with Epic 60 (`sprint-change-proposal-2026-12-08.md`). Do not start before Epic 60's re-plan is approved. The Epic 60 go/no-go acceptance-rate gate is unchanged.
**Mechanism note:** First story is a validation spike — the Parallel Monitor API (GA'd recently) is the primary mechanism; scheduled Task-API batch re-research over the watchlist is the sanctioned fallback. Both implementations live behind the plugin-internal detection interface (see Epic 60 vendor isolation note), so the mechanism choice never leaks outside the plugin.
**Go/no-go gate:** Rollout is informed by Epic 60's local acceptance-rate metric on research suggestions (see Epic 60 design principles).
**Standalone check:** ✅ Builds only on shipped Epic 60 foundation; requires nothing from future epics.

### Functional Requirements (this epic)

FR-PE12: Users can add and remove contacts on a VIP watchlist that authorizes job-change monitoring for those contacts only
FR-PE13: The system maintains job-change detection for exactly the watchlisted contacts (primary mechanism: one Parallel Monitor watch per contact) and reconciles remote watch state whenever the watchlist changes; soft-deleting or merging a watchlisted contact auto-removes its watch with an audit entry — standing consent never outlives its subject
FR-PE14: The system periodically checks for detection events on a background schedule and ingests detected job changes
FR-PE15: Detected job changes surface as AI suggestions with confidence indicators and citations; accepting a job change updates employment relations using existing career-history patterns (works_at → formerly_at transition, new position record)
FR-PE16: Users can pause and resume monitoring globally or per contact without losing the watchlist
FR-PE17 (scoped): Monitoring costs appear in the shared cost ledger, displayed separately from research costs
FR-PE18 (scoped): Reaching the monthly spend cap auto-pauses watches with a user notification; cap mechanics are defined in Epic 60

---

### Story 47.1: Detection Mechanism Validation Spike

As a developer de-risking standing web monitoring,
I want a validated job-change detection mechanism behind a plugin-internal interface,
So that the remaining Epic 47 stories build on a proven mechanism that can be swapped without any change leaking outside the plugin.

**FRs covered:** FR-PE13 (detection interface + mechanism decision)
**Depends on:** Epic 60 foundation stories (60.1 connection, 60.2 ledger) — not the research UI

**Acceptance Criteria:**

**Given** the Parallel plugin codebase
**When** the spike completes
**Then** a plugin-internal detection interface exists (create/remove per-contact detection, check for events) that both candidate mechanisms implement
**And** no code outside the plugin references mechanism specifics (NFR-PE6, vendor isolation note)

**Given** the Parallel Monitor API (primary candidate)
**When** it is evaluated
**Then** the evaluation documents: per-watch cost model, event latency, payload conformance to the NFR-PE1 chokepoint, and verification that deleting a watch actually removes the remote state (FR-PE4 prerequisite)

**Given** the fallback candidate (scheduled Task-API batch re-research diffing current employer against the KG)
**When** it is prototyped
**Then** it implements the same detection interface and its cost model is documented at 10 / 50 / 200-contact watchlist sizes

**Given** both evaluations
**When** the mechanism decision is made
**Then** it is recorded as an ADR in `docs/architecture-decisions/` with the cost comparison
**And** the ADR records the designated vendor swap candidates from the Epic 60 vendor-isolation note: primary **Exa** (deep-reasoning search with `output_schema` + citations; Monitors at $15/1k requests, webhook-first so polling adaptation required; note their /research/v1 → /search migration as API-churn risk), secondary the no-new-vendor Epic 29 piggyback (Claude/OpenAI web-search tools + Task-batch re-research); B2B data-broker APIs remain explicitly rejected
**And** the chosen implementation passes a live test detecting at least one known job change
**And** no UI changes ship in this story

---

### Story 47.2: Curate the VIP Watchlist

As a user with key relationships,
I want to mark specific contacts for job-change watching,
So that standing monitoring applies to exactly the people I chose and no one else.

**FRs covered:** FR-PE12, FR-PE5 (consent entries for watch toggles)
**Depends on:** Epic 60 foundation stories (60.1 connection); independent of Story 47.1

**Acceptance Criteria:**

**Given** a connected Parallel integration
**When** the user views a contact's detail view
**Then** a "Watch for job changes" toggle is available with clear messaging about what standing data sharing it implies (FR-PE12, UX-PE5)
**And** when the integration is disconnected the toggle is disabled with a stated reason (UX-PE7)

**Given** the user toggles watching on or off
**When** the change persists
**Then** the watchlist is stored locally and a consent audit entry is recorded (FR-PE5 pattern)
**And** adding shows the expected monthly cost delta based on the mechanism's documented cost model (FR-PE17 tie-in)

**Given** the Integrations settings panel
**When** the user opens the Parallel section
**Then** a watchlist view lists all watched contacts with count and per-contact remove (UX-PE4)
**And** all strings are i18n and the view meets the accessibility checklist (NFR-PE7)

---

### Story 47.3: Watch Lifecycle, Scheduled Checks & Lifecycle Safety

As a user who curated a watchlist,
I want the system to maintain detection for exactly those contacts on a battery-friendly schedule,
So that monitoring runs unattended, costs flow to the ledger, and standing consent never outlives its subject.

**FRs covered:** FR-PE13, FR-PE14, FR-PE4 (completion: disconnect deletes remote watches), FR-PE17 (monitoring cost entries), FR-PE18 (auto-pause at cap)
**Depends on:** Story 47.1 (detection interface + chosen mechanism), Story 47.2 (watchlist)

**Acceptance Criteria:**

**Given** the watchlist changes (add/remove)
**When** reconciliation runs
**Then** remote detection state matches the watchlist exactly — one detection per watched contact, none for unwatched (FR-PE13)
**And** each create/remove is audited with write-ahead semantics (FR-PE5)

**Given** a watched contact is soft-deleted or merged away
**When** the entity lifecycle event fires
**Then** its detection is auto-removed with an audit entry — standing consent never outlives its subject (FR-PE13)

**Given** the integration is connected and unpaused
**When** the schedule fires
**Then** detection events are checked via JobSchedulerService with bounded frequency (FR-PE14, NFR-PE9)
**And** each check writes a ledger cost entry (FR-PE17)
**And** checks are suspended while paused, offline, or at the spend cap — cap suspension auto-pauses watches and notifies the user (FR-PE18, NFR-PE4)

**Given** the user disconnects the integration
**When** disconnect runs
**Then** ALL remote detections are deleted BEFORE the API key is removed, with audit entries (completes FR-PE4)
**And** a deletion failure is surfaced to the user with retry guidance rather than silently dropped (NFR-PE5)

---

### Story 47.4: Job-Change Suggestions Update Career History

As a user notified of a VIP's job change,
I want the detected change delivered as a cited suggestion that, on acceptance, updates the contact's career history correctly,
So that my graph reflects reality without manual data entry or unreviewed writes.

**FRs covered:** FR-PE15
**Depends on:** Story 47.3 (detection events arrive)

**Acceptance Criteria:**

**Given** a detection event for a watched contact
**When** it is ingested
**Then** a suggestion of the new `job_change` type lands in the Suggestions Inbox with confidence indicator and citations (FR-PE15, UX-PE2, UX-PE3)
**And** the event payload is Zod-validated, length-capped, and rendered plain-text only (NFR-PE10)
**And** ambiguous subject identity triggers the "is this the right person?" treatment before acceptance is possible (UX-PE3)

**Given** the user accepts a job-change suggestion
**When** the KG updates
**Then** the existing career-history patterns apply: the current works_at relation is closed per soft-delete conventions (formerly_at semantics) and a new position is recorded, with no new relation types introduced (FR-PE15, closed RelationType enum)
**And** the contact's career timeline (FR15/FR16) renders the transition
**And** provenance observations record the source, citation URLs, and detection timestamp

**Given** the user dismisses the suggestion
**When** the inbox updates
**Then** the KG is untouched and the suggestion is retained for later review

**Given** the same job transition is detected again (duplicate event)
**When** ingestion runs
**Then** no duplicate suggestion is created (idempotent ingest)

---

### Story 47.5: Monitoring Controls, Costs & Visibility

As a user running standing monitoring,
I want pause/resume controls, monitoring cost visibility, and Activity Center presence,
So that I stay in control of an autonomous background feature at all times.

**FRs covered:** FR-PE16, FR-PE17 (monitoring cost display)
**Depends on:** Story 47.3 (monitoring runs)

**Acceptance Criteria:**

**Given** active monitoring
**When** the user pauses globally or per contact
**Then** zero outbound calls occur for the paused scope while the watchlist is preserved, and resume restores monitoring without re-curation (FR-PE16)

**Given** the Parallel settings section
**When** the user views costs
**Then** monitoring costs are displayed separately from research costs within the cumulative ledger summary (FR-PE17, UX-PE4)

**Given** monitor checks run in the background
**When** the user opens the Activity Center
**Then** monitor check activity is visible with status (UX-PE6)
**And** a cap-triggered auto-pause produces a notification that links to the Parallel settings section (FR-PE18 tie-in)

**Given** the device goes offline
**When** a scheduled check would fire
**Then** it is skipped silently and the integration's status visibly reflects the offline state (NFR-PE4, UX-PE7)
**And** all strings are i18n and controls meet the accessibility checklist (NFR-PE7)
