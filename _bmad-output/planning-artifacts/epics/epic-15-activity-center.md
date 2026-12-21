---
epicNumber: 15
title: 'Activity Center — Unified Workflow Visibility'
status: 'validated'
dependencies: []
sourceFile: 'archive/epics-monolith-backup-2026-04-26.md (deduplicated with archive/epics-workflow-orchestration.md)'
---

## Epic 15: Activity Center — Unified Workflow Visibility

Users can see all active and recent background operations in one place, with real-time progress, stage indicators, error details, and the ability to cancel or retry — eliminating the "what is running right now?" blindness.

**FRs covered:** FR-WO1, FR-WO2, FR-WO3, FR-WO4, FR-WO5, FR-WO6 (extends FR72, FR38)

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

---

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

---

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

---
