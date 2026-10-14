---
stepsCompleted:
  - step-01-validate-prerequisites
  - step-02-design-epics
  - step-03-create-stories
  - step-04-final-validation
inputDocuments:
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md
  - _bmad-output/planning-artifacts/architecture.md
  - _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md
  - implementation-plan-workflow-orchestration-activity-center.md
workflowType: 'epics'
---

# PersonalFlow - Activity Center — Epic Breakdown

## Overview

This document provides the epic and story breakdown for the **Activity Center — Unified Workflow Visibility** feature, decomposing requirements from the PRD (FR72, FR38), Architecture (existing service patterns), UX Design (Cowork-inspired sidebar integration), and the implementation plan into implementable stories.

## Requirements Inventory

### Functional Requirements

**New Feature-Specific FRs:**

FR-WO1: Users can view all active background workflows (Gmail scan, bulk import, dedup, embedding, suggestion pipeline) in a unified Activity section with real-time progress, stage indicators, and item counts
FR-WO2: Users can view recently completed and failed workflow activities with timestamps, results summary, and error details
FR-WO3: Users can cancel an active background workflow from the Activity section
FR-WO4: Users can retry a failed workflow from the Activity section
FR-WO5: Users can navigate to workflow results (e.g., "Created 47 suggestions → View suggestions") via artifact links in the Activity section
FR-WO6: The system persists workflow activity history to SQLite for crash recovery and historical review

**Extends existing PRD FRs:**

- FR72: Users can monitor the progress of data import operations including entity count and completion status → extended to all workflow types
- FR38: Users can view an audit log showing all data flow events → Activity Center provides transparent background operation visibility

### Non-Functional Requirements

NFR-WO1: Activity progress updates must not degrade UI performance — only state transitions persisted to SQLite, progress ticks kept in-memory only
NFR-WO2: The Activity Center must be accessible (WCAG 2.1 AA) — aria-live="polite" for progress announcements, keyboard navigable, stage indicators use both color AND icon
NFR-WO3: ActivityRegistryService must be an optional dependency — null-safe injection, zero breakage risk if not initialized
NFR-WO4: Sidebar activity section must be responsive — hidden when empty, max 3 items visible, collapsed sidebar shows badge count only

### Additional Requirements

**Architecture Requirements:**

- AR1: No new external dependencies — leverages existing SQLite, IPC handler factory pattern, EventEmitter listeners
- AR2: Follows existing naming conventions — snake_case in backend (workflow_activities table, ActivityRegistryService), camelCase in frontend (useActivityCenter hook, ActivityCard component)
- AR3: IPC channels follow {domain}:{action} pattern: activity:list, activity:get, activity:cancel, activity:progress (push event)
- AR4: Cowork-inspired design: stage indicators (filled/empty/spinning circles) rather than percentage bars, expandable detail sections, sidebar-integrated
- AR5: Notification escalation tiers: silent (embedding queue → badge only), toast (user-initiated completions), persistent (errors → red indicator until dismissed)
- AR6: In-memory Map<string, WorkflowActivity> for active activities, SQLite persistence only on state transitions
- AR7: Listener pattern for IPC bridge (matching existing EmbeddingQueue.addProgressListener())
- AR8: Each existing workflow integration requires only ~8-15 lines of changes (optional dependency, null-safe)

**UX Requirements (Cowork-Inspired):**

- UX1: Sidebar-integrated design — bottom section of left sidebar, above user dropdown
- UX2: Stage indicators per workflow: ● Scanning → ○ Extract → ○ Suggest (filled/empty/spinning circles)
- UX3: Collapsed sidebar: activity icon with badge dot when active workflows exist
- UX4: Activity card shows: status icon, title, stage indicators, item counter, time estimate, cancel/retry actions, artifact links
- UX5: Empty state: section hidden entirely (no "No activity" cluttering sidebar)
- UX6: "View all activity" link when more than 3 activities exist

### FR Coverage Map

| Requirement       | Story | Description                                                                               |
| ----------------- | ----- | ----------------------------------------------------------------------------------------- |
| FR-WO1 (partial)  | 15.1  | Gmail scan registered and visible via IPC                                                 |
| FR-WO1 (full UI)  | 15.2  | Active workflows visible in sidebar                                                       |
| FR-WO1 (complete) | 15.3  | All workflows registered                                                                  |
| FR-WO2            | 15.2  | Recent/failed activities with timestamps                                                  |
| FR-WO3            | 15.1  | Cancel active workflow (backend + IPC)                                                    |
| FR-WO4            | 15.3  | Retry failed workflows                                                                    |
| FR-WO5            | 15.2  | Artifact links to workflow results                                                        |
| FR-WO6            | 15.1  | SQLite persistence for crash recovery                                                     |
| NFR-WO1           | 15.1  | In-memory map + SQLite on state transitions only; IPC throttled to max 1/sec per activity |
| NFR-WO2           | 15.2  | WCAG 2.1 AA accessibility (aria-live, keyboard nav, color + icon)                         |
| NFR-WO3           | 15.1  | Optional dependency, null-safe; all existing tests pass without modification              |
| NFR-WO4           | 15.2  | Responsive sidebar; visible without scrolling in standard layout                          |
| AR1-AR3, AR6-AR7  | 15.1  | Backend patterns, listener pattern, IPC channels                                          |
| AR4               | 15.2  | Stage indicators, expandable sections                                                     |
| AR5               | 15.3  | Notification escalation tiers (defined per workflow)                                      |
| AR8               | 15.3  | ~8-15 lines per workflow integration                                                      |
| UX1-UX6           | 15.2  | Cowork-inspired sidebar design                                                            |

## Epic List

### Epic 15: Activity Center — Unified Workflow Visibility

**User Outcome:** Users can see all active and recent background operations in one place, with real-time progress, stage indicators, error details, and the ability to cancel or retry — eliminating the "what is running right now?" blindness.

- Story 15.1: Activity Registry & First Integration (vertical slice)
- Story 15.2: Activity Center UI
- Story 15.3: Complete Workflow Coverage & Notification Tiers
- Story 15.4: Expandable Activity Cards with Step Details

## Epic 15: Activity Center — Unified Workflow Visibility

Users can see all active and recent background operations in one place, with real-time progress, stage indicators, error details, and the ability to cancel or retry — eliminating the "what is running right now?" blindness.

### Story 15.1: Activity Registry & First Integration

As a PersonalFlow user,
I want background workflow progress tracked in a central registry with IPC access,
So that the system can report what is running, what completed, and what failed — starting with Gmail scan as proof of the pipeline.

**Acceptance Criteria:**

**Given** the application starts fresh
**When** the database migrations run
**Then** a `workflow_activities` table is created with columns: id, workflow_type, status, title, current_stage, total_stages, completed_stages, progress_percent, items_total, items_processed, started_at, completed_at, estimated_remaining_seconds, error_message, retry_count, context (JSON), created_at, updated_at
**And** indexes exist on (status, started_at DESC) and (workflow_type, status)

**Given** the ActivityRegistryService is initialized
**When** a workflow calls `registerActivity()` with workflow_type, title, and status
**Then** an activity record is created in the in-memory Map AND persisted to SQLite
**And** all registered listeners are notified with an `ActivityProgressEvent`

**Given** an active activity exists
**When** the workflow calls `updateActivity()` with progress data
**Then** the in-memory Map is updated immediately
**And** SQLite is updated ONLY on state transitions (status change, stage change) — NOT on every progress tick
**And** IPC progress events are throttled to max 1 per second per activity

**Given** an active activity exists
**When** the workflow calls `completeActivity()` or `failActivity()` or `cancelActivity()`
**Then** the activity status is updated in both in-memory Map and SQLite
**And** `completed_at` timestamp is set
**And** all listeners are notified

**Given** the application restarts after a crash
**When** ActivityRegistryService initializes
**Then** any activities with `status = 'running'` and `started_at` older than 5 minutes are automatically transitioned to `status = 'failed'` with `error_message = 'Interrupted by application restart'`

**Given** a renderer process calls `activity:list` via IPC
**When** the handler processes the request
**Then** it returns `{ active: WorkflowActivity[], recent: WorkflowActivity[] }` where active = running/pending activities and recent = last 10 completed/failed/cancelled activities

**Given** a renderer process calls `activity:cancel` with an activity ID
**When** the handler processes the request
**Then** the activity is marked as cancelled in the registry

**Given** `activityRegistryService` is added to the `Services` interface
**When** existing service code or tests reference the Services interface
**Then** the field is typed as `ActivityRegistryService | null` and all existing tests pass without modification

**Given** GmailScanService starts a scan
**When** `startScan()` is called
**Then** it registers an activity via `this.activityRegistryService?.registerActivity()` (optional chaining)
**And** progress updates are forwarded to the registry via optional chaining
**And** scan completion, cancellation, and errors are reported to the registry
**And** all existing GmailScanService tests pass without the registry injected (null-safe)

**Given** the migration file
**When** it is executed
**Then** it uses `import type Database from 'better-sqlite3-multiple-ciphers'` and synchronous `db.exec()` pattern
**And** a migration test verifies table creation and rollback

### Story 15.2: Activity Center UI

As a PersonalFlow user,
I want to see active and recent background workflows in the sidebar with real-time progress and stage indicators,
So that I always know what PersonalFlow is doing without navigating away from my current page.

**Acceptance Criteria:**

**Given** the user has the sidebar expanded
**When** one or more background workflows are active
**Then** an "Activity" section appears at the bottom of the sidebar, above the user dropdown
**And** it is visible without scrolling when the sidebar has standard navigation items
**And** it shows up to 3 activity cards (active first, then most recent)

**Given** the user has the sidebar expanded
**When** no workflows are active and no recent activities exist
**Then** the Activity section is hidden entirely (no empty state message)

**Given** an active workflow (e.g., Gmail scan)
**When** it is displayed as an ActivityCard
**Then** it shows: a spinning status icon, the workflow title, stage indicators as filled/empty/spinning circles (e.g., `● Scanning → ○ Extract → ○ Suggest`), items counter (e.g., "342/1,500"), estimated time remaining (e.g., "~2 min left"), and a Cancel button

**Given** a completed workflow
**When** it is displayed as an ActivityCard
**Then** it shows: a checkmark status icon, the workflow title, completion timestamp (e.g., "10:23 AM"), and a results summary (e.g., "47 contacts created")

**Given** a failed workflow
**When** it is displayed as an ActivityCard
**Then** it shows: an error status icon (red), the workflow title, the error message, and a Retry button

**Given** a workflow that produced navigable results (e.g., suggestions created)
**When** the user views the completed ActivityCard
**Then** an artifact link is displayed (e.g., "Created 47 suggestions → View") that navigates to the relevant page (e.g., `/suggestions`)

**Given** more than 3 activities exist (active + recent)
**When** the Activity section renders
**Then** a "View all activity" link appears at the bottom of the section

**Given** the user has the sidebar collapsed
**When** one or more background workflows are active
**Then** an Activity icon (from lucide-react) appears in the collapsed sidebar with a badge dot indicating active workflows

**Given** the `useActivityCenter` hook is mounted
**When** `activity:progress` IPC events arrive rapidly
**Then** the hook debounces updates to prevent excessive re-renders
**And** the UI updates at most once per second per activity

**Given** the `useActivityCenter` hook mounts
**When** initial data is needed
**Then** it fetches via `activity:list` IPC on mount
**And** subscribes to `activity:progress` events for real-time updates
**And** transforms snake_case backend data to camelCase frontend format

**Given** the Activity section renders
**When** a screen reader user navigates to it
**Then** the section has `aria-label="Background activity"`
**And** progress updates are announced via `aria-live="polite"` region
**And** all interactive elements (Cancel, Retry, View links) are keyboard accessible with visible focus indicators
**And** stage indicators use both icon shape (filled/empty circle) AND color — not color alone

**Given** the application language is set to French
**When** the Activity section renders
**Then** all labels, status text, and time estimates use `activity.*` translation keys from `fr.json`

### Story 15.3: Complete Workflow Coverage & Notification Tiers

As a PersonalFlow user,
I want all background workflows visible in the Activity Center with appropriate notification behavior,
So that I have complete visibility into every background operation — not just Gmail scan — and I'm notified at the right level of urgency for each.

**Acceptance Criteria:**

**Given** the DataSourceScanOrchestrator starts a scan
**When** `executeScan()` is called
**Then** it registers an activity via `activityRegistryService?.registerActivity()` with `workflow_type: 'data_source_scan'`
**And** progress updates are forwarded to the registry on stage transitions
**And** scan completion and errors are reported to the registry
**And** notification tier is **toast** (user-initiated operation)

**Given** the BulkImportService starts an import
**When** `bulkImport()` is called
**Then** it registers an activity with `workflow_type: 'bulk_import'`
**And** progress updates per batch are forwarded to the registry
**And** completion and errors are reported
**And** notification tier is **toast** (user-initiated operation)

**Given** the DeduplicationOrchestrator starts a dedup scan
**When** the orchestrator emits stage events
**Then** stage transitions are forwarded to the ActivityRegistry
**And** the activity is registered with `workflow_type: 'deduplication'`
**And** notification tier is **toast** (user-initiated operation)

**Given** the EmbeddingQueue processes items
**When** the first item is enqueued in an idle queue
**Then** an activity is registered with `workflow_type: 'embedding_generation'`
**And** batch-complete events update the registry with items_processed / items_total
**And** when the queue drains, the activity is completed
**And** notification tier is **silent** (background operation — sidebar badge only, no toast)

**Given** the ContactSuggestionPipeline starts processing
**When** `processDiscoveredContacts()` is called
**Then** an activity is registered with `workflow_type: 'suggestion_pipeline'`
**And** progress per batch is forwarded to the registry
**And** completion reports the number of suggestions created
**And** notification tier is **silent** (background operation — sidebar badge only, no toast)

**Given** a workflow fails with an error
**When** the user views the failed ActivityCard
**Then** the notification tier is **persistent** (red indicator in sidebar, stays until dismissed or retried) regardless of the workflow's normal tier
**And** a Retry button is available that re-invokes the workflow's start method

**Given** each workflow integration
**When** `activityRegistryService` is null (not initialized)
**Then** all registry calls are skipped via optional chaining (`?.`)
**And** the workflow executes identically to its behavior before this epic
**And** all existing tests for each workflow service pass without modification

**Given** all workflow integrations are complete
**When** the user triggers multiple workflows simultaneously (e.g., Gmail scan + embedding generation)
**Then** the Activity Center displays all active workflows with independent progress tracking
**And** each workflow's notification tier is respected independently
