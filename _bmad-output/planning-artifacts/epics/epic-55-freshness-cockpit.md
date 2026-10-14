---
epicNumber: 55
title: 'Freshness Cockpit'
status: 'done'
program: 'architecture-remediation'
programFile: './program-architecture-remediation.md'
sourceFile: '_bmad-output/planning-artifacts/epics-50-59-architecture-remediation.md@f41f55a07'
shardedAt: '2026-10-08'
---

## Epic 55: Freshness Cockpit

Staleness visible (last_verified_at, sort, dashboard tile, re-check queue), interaction recency fed by Gmail/Calendar, job-change hints from domain mismatches — all as actionable events, never silent edits. Parallel-eligible after Epic 50. (Issues #567 + #568; FR-AR25–31; UX-DR4.)

### Story 55.1: last_verified_at — a Real Verification Timestamp

As a user maintaining contact freshness,
I want each contact to carry when its data was last verified against a source,
So that staleness reflects reality, not the last time I fixed a typo.

**Acceptance Criteria:**

**Given** a contact checked via the embedded LinkedIn tab (change applied or no-change), updated by an extension capture, or explicitly marked "verified" by the user
**When** the event completes
**Then** the contact's `last_verified_at` updates (FR-AR25)
**And** editing a note, tag, or unrelated field does NOT touch it — a regression test proves `updated_at` and `last_verified_at` move independently
**And** existing `linkedin_diff_checked_at` / `linkedin_diff_applied` observations backfill initial values in the story's migration
**And** the field flows snake_case→camelCase through the IPC transform (NFR-AR6)

### Story 55.2: Reconnect Suggestions — a Working Backend for the Dead UI

As a networker,
I want ranked suggestions of contacts going stale,
So that I reconnect before relationships go cold.

**Acceptance Criteria:**

**Given** `EngagementSuggestionsTab` currently calls `getEngagementSuggestions` with no backend
**When** this story ships
**Then** a real handler + service implement it end-to-end, ranking by the existing exponential recency decay (`SuggestionScoringService`, 90-day half-life) over verification + interaction recency (FR-AR26)
**And** the tab renders real data: `days_since_contact`, urgency tiers, reconnect actions
**And** ranking degrades gracefully when interaction data is absent (verification recency only); full verification+interaction ranking activates once 55.4 lands — no dependency on the later story
**And** the new IPC channel updates the contract-integrity snapshot AND the handler-count test in the same PR (MEMORY.md rule)

### Story 55.3: Staleness Everywhere It Matters

As a user,
I want stale contacts visible in the list, on the dashboard, and as a work queue,
So that keeping data fresh becomes a routine, not an archaeology project.

**Acceptance Criteria:**

**Given** `last_verified_at` (55.1)
**When** the contact list renders
**Then** sort/filter by verification staleness is available, rendering in < 200 ms at 5k contacts (FR-AR27, NFR-AR5)
**And** a dashboard tile shows "N contacts unverified for 6+ months" linking to the filtered list
**And** a re-check queue view lists the stalest contacts with one-click open-in-LinkedIn-tab (UX-DR4)
**And** the outdated-info insight (`InsightsService`) keys off `last_verified_at` instead of `updated_at` (FR-AR28)
**And** all surfaces meet i18n + a11y checklists; staleness is never conveyed by color alone (NFR-AR6)

### Story 55.4: Interaction Timestamps from Gmail and Calendar

As a user,
I want the system to know when I last emailed or met each contact,
So that "last interaction" is data, not memory.

**Acceptance Criteria:**

**Given** a Gmail scan seeing a message from/to a matched contact, or a calendar sync linking a meeting attendee
**When** the scan/sync completes
**Then** the contact's most-recent interaction timestamp + type is recorded incrementally — no full-cache invalidation per message (FR-AR29)
**And** interaction writes carry source provenance (gmail/calendar)
**And** scans are idempotent: re-scanning the same period does not regress timestamps

### Story 55.5: "Sort by Last Interaction" Becomes Real

As a user,
I want to sort contacts by when I last interacted with them,
So that the existing UI affordance stops lying.

**Acceptance Criteria:**

**Given** `contact_list_cache` currently hardcodes `NULL as last_interaction_date` (`ContactListService.ts:121-122`)
**When** the cache rebuilds
**Then** `last_interaction_date` / `last_interaction_type` populate from 55.4's data (FR-AR30)
**And** sort orders correctly with never-interacted contacts last, not first
**And** cache updates are incremental on new interactions

### Story 55.6: Job-Change Hints from Email Domains

As a user,
I want a nudge when someone emails me from a company that contradicts my records,
So that job changes surface from signals I already have.

**Acceptance Criteria:**

**Given** an email from `jane@newco.com` while the KG says Jane works at OldCo
**When** the Gmail scan processes it
**Then** a "possible job change — verify on LinkedIn" suggestion is emitted with the evidence (sender domain, current company) — never an automatic edit — into the unified Review Inbox (FR-AR31, UX-DR4/UX-DR7)
**And** free-mail domains (gmail, outlook, etc.) and known-alias domains never trigger it
**And** duplicate hints for the same contact+domain are coalesced; dismissing writes a suppression
**And** accepting routes into the LinkedIn re-check queue (55.3)
