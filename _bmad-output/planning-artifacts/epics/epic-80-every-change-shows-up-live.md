---
epicNumber: 80
title: 'Every Change Shows Up Live'
status: 'in-progress'
program: 'assistant-front-end'
programFile: './program-assistant-front-end.md'
sourceFile: '_bmad-output/planning-artifacts/epics-assistant-front-end.md@f41f55a07'
shardedAt: '2026-10-08'
---

## Epic 80: Every Change Shows Up Live

_New 2026-10-05 (was draft Epic 69)._

Every write to the graph, whether from handlers, sync engines, the broker, plugins or agents, updates the open app without polling. Services emit through an injected `GraphChangePort` after commit, and the Suggestions Inbox subscribes instead of polling every 30 s. Governed by AD-28 and AD-16 (AR-24). Enabler for FR-1.

**Story order:** 80.1 first; 80.2–80.4 finish before Story 77.6.

Measured 2026-10-05: 32 direct `broadcastKgChange(` calls in 17 non-test files under `src/`, plus plugin `sendToRenderer('kg:change')` calls. The ratchet baseline is measured, not taken from this note.

### Story 80.1: Graph-change port with after-commit delivery

As a PersonalFLOW user,
I want any committed change to reach my open views exactly once, and only if it really happened,
So that what I see always matches the graph.

**Acceptance Criteria:**

**Given** a service with the `GraphChangePort` injected by the composition root
**When** it emits `{ entity_type, operation, entity_ids }`
**Then** the Electron adapter calls `broadcastKgChange` with a lowercase `entityType`
**And** no file under `src/services/**` imports `electron`, enforced by a lint rule

**Given** emissions made inside a `TransactionManager.withTransaction` scope that spans `await`s
**When** the outermost transaction commits
**Then** the buffered changes are delivered
**And** when it rolls back nothing is delivered, with tests for commit, rollback and a nested scope

**Given** an emission outside any transaction scope
**When** it is made
**Then** it is delivered on the same tick

**Given** 500 emissions of the same `(entity_type, operation)` in one tick
**When** the tick ends
**Then** the renderer receives one broadcast carrying the merged ids

**Given** a unit test that injects the recording port
**When** the code under test emits
**Then** the test can assert exactly what was emitted
**And** compositions other than Electron receive a no-op port

**Given** a baseline file holding the measured count of direct `broadcastKgChange` calls and `kg:change` `sendToRenderer` calls outside the Electron adapter
**When** a PR adds a direct call
**Then** CI fails
**And** a PR that removes calls must lower the baseline in the same PR, and an empty or missing baseline fails closed

### Story 80.2: Entity and relationship writes announce themselves

As a PersonalFLOW user,
I want contact, company, tag and relationship edits to update every open view, whoever made them,
So that I never see stale data after an import, a sync or an agent write.

**Acceptance Criteria:**

**Given** the create, update, soft-delete and restore methods of the entity and relationship facades, the bulk contact operations, tagging, and bulk import execution
**When** each commits
**Then** its service emits through the port
**And** the handler-level calls in `entityHandlers`, `contactCRUDHandlers`, `contactBulkOperationsHandlers`, `contactTagHandlers`, `companyTaggingHandlers` and `bulkImport/executionHandlers` are removed, and the ratchet baseline drops by that count

**Given** each migrated write method
**When** its unit test runs with the recording port
**Then** it asserts the emitted `entity_type`, `operation` and ids
**And** a rollback test asserts that nothing was emitted

**Given** a write made in main without going through IPC, such as a test harness calling a facade
**When** it commits
**Then** the renderer receives `kg:change` with no handler involved

**Given** the existing renderer `kg:change` listeners (`AppLayout`, the contact detail tabs)
**When** the migrated paths write
**Then** those listeners refresh as before
**And** the related integration and e2e tests pass

### Story 80.3: Workflow and integration writes announce themselves

As a PersonalFLOW user,
I want merges, suggestion approvals, chat and AI actions, LinkedIn saves, email-tag runs and calendar sync to update my views live,
So that background work shows up without a reload.

**Acceptance Criteria:**

**Given** the merge and undo-merge workflows, suggestion approval and dismissal, chat and intelligence writes, the email-tag workflow, LinkedIn tab saves, integration-services sync and calendar sync
**When** each commits
**Then** it emits through the port
**And** the direct calls in `mergeHandlers`, `suggestionHandlers`, `chatHandlers`, `chatHandlerHelpers`, `intelligenceHandlers`, `emailTagWorkflowHandlers`, `linkedinTabHandlers`, `integration-services` and the calendar plugin handler are removed

**Given** a plugin that writes through host services
**When** it writes
**Then** emission comes from those services and the plugin never constructs a port (AD-8)
**And** plugin `sendToRenderer('kg:change')` calls move to the port

**Given** a suggestion is created, approved or dismissed
**When** the change commits
**Then** an emission with `entity_type: 'suggestion'` is delivered alongside any entity emissions its applier produces

**Given** the ratchet after this story
**When** CI runs
**Then** the baseline holds only call sites owned by the Electron adapter
**And** any remaining exception is listed with its reason in the baseline file

### Story 80.4: Suggestions Inbox updates live

As a PersonalFLOW user,
I want new suggestions to appear in my Inbox as soon as they are created,
So that I don't wait up to 30 seconds or reload to see what arrived.

**Acceptance Criteria:**

**Given** the Inbox is open
**When** a suggestion is created by any path
**Then** it appears within one second without polling
**And** `useSuggestions` subscribes to `kg:change` with `entityType: 'suggestion'` and the 30-second interval is removed

**Given** the app runs with no window (tray)
**When** a window opens
**Then** live queries, including the Inbox, refetch once, because broadcasts sent while no window existed are best-effort

**Given** a burst of 200 suggestions
**When** they commit
**Then** the Inbox refetches at most once per coalesced broadcast, asserted with fake timers in the hook test

**Given** a live-update affordance is added
**When** it renders
**Then** its strings use `useTranslation()` and it announces through an `aria-live="polite"` region (NFR-12)
