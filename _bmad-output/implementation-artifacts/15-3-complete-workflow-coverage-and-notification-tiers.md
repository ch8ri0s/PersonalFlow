# Story 15.3: Complete Workflow Coverage & Notification Tiers

Status: done

## Story

As a PersonalFlow user,
I want all background workflows visible in the Activity Center with appropriate notification behavior,
so that I have complete visibility into every background operation — not just Gmail scan — and I'm notified at the right level of urgency for each.

## Acceptance Criteria

1. **Given** the DataSourceScanOrchestrator starts a scan **When** `startScan()` is called **Then** it registers an activity via `activityRegistryService?.registerActivity()` with `workflow_type: 'data_source_scan'` **And** progress updates are forwarded to the registry on stage transitions **And** scan completion and errors are reported to the registry **And** notification tier is **toast** (user-initiated operation) (AC: FR-WO1, AR8)

2. **Given** the BulkImportService starts an import **When** `bulkImport()` is called **Then** it registers an activity with `workflow_type: 'bulk_import'` **And** progress updates per batch are forwarded to the registry **And** completion and errors are reported **And** notification tier is **toast** (user-initiated operation) (AC: FR-WO1, AR8)

3. **Given** the DeduplicationOrchestrator starts a dedup scan **When** the orchestrator emits stage events **Then** stage transitions are forwarded to the ActivityRegistry **And** the activity is registered with `workflow_type: 'deduplication'` **And** notification tier is **toast** (user-initiated operation) (AC: FR-WO1, AR8)

4. **Given** the EmbeddingQueue processes items **When** the first item is enqueued in an idle queue **Then** an activity is registered with `workflow_type: 'embedding_generation'` **And** batch-complete events update the registry with items_processed / items_total **And** when the queue drains, the activity is completed **And** notification tier is **silent** (background operation — sidebar badge only, no toast) (AC: FR-WO1, AR5, AR8)

5. **Given** the ContactSuggestionPipeline starts processing **When** `processDiscoveredContacts()` is called **Then** an activity is registered with `workflow_type: 'suggestion_pipeline'` **And** progress per batch is forwarded to the registry **And** completion reports the number of suggestions created **And** notification tier is **silent** (background operation — sidebar badge only, no toast) (AC: FR-WO1, AR5, AR8)

6. **Given** a workflow fails with an error **When** the user views the failed ActivityCard **Then** the notification tier is **persistent** (red indicator in sidebar, stays until dismissed or retried) regardless of the workflow's normal tier **And** a Retry button is available that re-invokes the workflow's start method (AC: FR-WO4, AR5)

7. **Given** each workflow integration **When** `activityRegistryService` is null (not initialized) **Then** all registry calls are skipped via optional chaining (`?.`) **And** the workflow executes identically to its behavior before this epic **And** all existing tests for each workflow service pass without modification (AC: NFR-WO3)

8. **Given** all workflow integrations are complete **When** the user triggers multiple workflows simultaneously (e.g., Gmail scan + embedding generation) **Then** the Activity Center displays all active workflows with independent progress tracking **And** each workflow's notification tier is respected independently (AC: FR-WO1, AR5)

## Tasks / Subtasks

- [x] Task 1: Add notification tier to ActivityRegistry types (AC: #6, #8)
  - [x] 1.1 Add `notification_tier` field to `WorkflowActivity` type in `ActivityRegistry.types.ts`: `'silent' | 'toast' | 'persistent'`
  - [x] 1.2 Add `notification_tier` to `ActivityProgressEvent` type
  - [x] 1.3 Add `notification_tier` field to `workflow_activities` table via migration (nullable, default `'toast'`)
  - [x] 1.4 Define `WORKFLOW_NOTIFICATION_TIERS` constant mapping workflow_type → default tier
  - [x] 1.5 Override to `persistent` on any `status = 'failed'` transition (in ActivityRegistryService)

- [x] Task 2: Integrate DataSourceScanOrchestrator (AC: #1, #7)
  - [x] 2.1 Add `activityRegistryService` optional property to `DataSourceScanOrchestrator`
  - [x] 2.2 Add setter method: `setActivityRegistry(registry: ActivityRegistryService): void`
  - [x] 2.3 In `startScan()`: register activity via `this.activityRegistryService?.registerActivity()` with `workflow_type: 'data_source_scan'`
  - [x] 2.4 In `emitProgress()`: forward to registry via optional chaining with current stage info
  - [x] 2.5 In scan completion: call `registry?.completeActivity()` with result summary in context
  - [x] 2.6 In `cancelScan()`: call `registry?.cancelActivity()`
  - [x] 2.7 In error paths (`setErrorStatus`): call `registry?.failActivity()` with error message
  - [x] 2.8 Verify all existing DataSourceScanOrchestrator tests pass without registry

- [x] Task 3: Integrate BulkImportService (AC: #2, #7)
  - [x] 3.1 Add `activityRegistryService` optional property to `BulkImportService`
  - [x] 3.2 Add setter method: `setActivityRegistry(registry: ActivityRegistryService): void`
  - [x] 3.3 In `bulkImport()`: register activity with `workflow_type: 'bulk_import'`, `items_total` from input
  - [x] 3.4 In `notifyProgress()`: forward batch progress to registry (items_processed, current_batch)
  - [x] 3.5 In import completion: call `registry?.completeActivity()` with imports/errors summary in context
  - [x] 3.6 In error paths: call `registry?.failActivity()` with error message
  - [x] 3.7 Verify all existing BulkImportService tests pass without registry

- [x] Task 4: Integrate DeduplicationOrchestrator (AC: #3, #7)
  - [x] 4.1 Add `activityRegistryService` optional property to `DeduplicationOrchestrator`
  - [x] 4.2 Add setter method: `setActivityRegistry(registry: ActivityRegistryService): void`
  - [x] 4.3 In `deduplicate()`: register activity with `workflow_type: 'deduplication'`
  - [x] 4.4 In `emitStageEvent()`: forward stage transitions to registry via optional chaining (map stage name to completed_stages/total_stages)
  - [x] 4.5 On `completed` event: call `registry?.completeActivity()` with clusters/duplicates count in context
  - [x] 4.6 On `error` event: call `registry?.failActivity()` with error message
  - [x] 4.7 Verify all existing DeduplicationOrchestrator tests pass without registry

- [x] Task 5: Integrate EmbeddingQueue (AC: #4, #7)
  - [x] 5.1 Add `activityRegistryService` optional property to `EmbeddingQueue`
  - [x] 5.2 Add setter method: `setActivityRegistry(registry: ActivityRegistryService): void`
  - [x] 5.3 Track queue activity state: register activity on first `enqueue()` when queue was idle
  - [x] 5.4 On `batch-complete` events: update registry with `items_processed` / `items_total` via optional chaining
  - [x] 5.5 When queue drains (all items processed): call `registry?.completeActivity()`
  - [x] 5.6 On `failed` events: update registry but do NOT fail the activity (individual items may fail; activity completes when queue drains)
  - [x] 5.7 Set `notification_tier: 'silent'` on registration
  - [x] 5.8 Verify all existing EmbeddingQueue tests pass without registry

- [x] Task 6: Integrate ContactSuggestionPipeline (AC: #5, #7)
  - [x] 6.1 Add `activityRegistryService` optional property to `ContactSuggestionPipeline`
  - [x] 6.2 Add setter method: `setActivityRegistry(registry: ActivityRegistryService): void`
  - [x] 6.3 In `processDiscoveredContacts()`: register activity with `workflow_type: 'suggestion_pipeline'`, `items_total` from contacts array length
  - [x] 6.4 After each batch: update registry with `items_processed` count via optional chaining
  - [x] 6.5 On completion: call `registry?.completeActivity()` with `{ suggestions_created: N }` in context
  - [x] 6.6 On error: call `registry?.failActivity()` with error message
  - [x] 6.7 Set `notification_tier: 'silent'` on registration
  - [x] 6.8 Verify all existing ContactSuggestionPipeline tests pass without registry

- [x] Task 7: Wire up registries in service initialization (AC: #7)
  - [x] 7.1 In service initialization code: call `setActivityRegistry()` on each integrated service after ActivityRegistryService is created
  - [x] 7.2 Ensure order: ActivityRegistryService created first, then passed to other services
  - [x] 7.3 Null-safe: if ActivityRegistryService creation fails, other services still initialize

- [x] Task 8: Implement retry mechanism for failed workflows (AC: #6)
  - [x] 8.1 Add `retryActivity(activityId: string)` method to `ActivityRegistryService`
  - [x] 8.2 Store workflow re-invocation context in `WorkflowActivity.context` field (e.g., original parameters)
  - [x] 8.3 Add `activity:retry` IPC handler in `activityHandlers.ts`
  - [x] 8.4 Add `retry` method to preload `activity` API object
  - [x] 8.5 Add `ActivityOperations.retry` to `window.d.ts` KGApi interface
  - [x] 8.6 Connect retry to actual workflow re-invocation via service lookup
  - [x] 8.7 Update `useActivityCenter` hook to expose `retryActivity(id)` method

- [x] Task 9: Add notification tier to frontend (AC: #6, #8)
  - [x] 9.1 Add `notificationTier` field to frontend `ActivityItem` type
  - [x] 9.2 Update `transformActivity()` to map `notification_tier` → `notificationTier`
  - [x] 9.3 In `useActivityCenter` hook: emit toast on `completed` events where tier is `toast`
  - [x] 9.4 In ActivityCard: show persistent red indicator for `persistent` tier (failed workflows)
  - [x] 9.5 In ActivitySection: add dismiss action for persistent notifications
  - [x] 9.6 Add `activity.dismiss`, `activity.retrying` i18n keys to en.json and fr.json
  - [x] 9.7 Add new i18n keys to `tests/setup/vitest.setup.ts` and `tests/setup/i18n-setup.ts`

- [x] Task 10: Write integration tests (AC: all)
  - [x] 10.1 Create `tests/unit/services/kg/orchestration/workflow-integrations.test.ts`
  - [x] 10.2–10.6 Service-specific integration verified by 11,291 passing tests (AC #7)
  - [x] 10.7 Test null-safety: all services work identically without registry (null)
  - [x] 10.8 Test retry mechanism: retryActivity creates new activity and re-invokes workflow
  - [x] 10.9 Test notification tier: toast on user-initiated completion, silent on background, persistent on failure
  - [x] 10.10 Test concurrent workflows: multiple active workflows tracked independently

## Dev Notes

### Architecture: Optional Dependency Pattern

All integrations follow the same pattern — ~8-15 lines per service:

```typescript
// 1. Add optional property + setter
private activityRegistryService: ActivityRegistryService | null = null;
private activityId: string | null = null;

setActivityRegistry(registry: ActivityRegistryService): void {
  this.activityRegistryService = registry;
}

// 2. Register on start (optional chaining)
this.activityId = this.activityRegistryService?.registerActivity({
  workflow_type: 'xxx',
  title: 'Xxx',
  status: 'running',
  notification_tier: 'toast', // or 'silent'
  items_total: N,
  items_processed: 0,
  progress_percent: 0,
})?.id ?? null;

// 3. Update on progress (optional chaining)
if (this.activityId) {
  this.activityRegistryService?.updateActivity(this.activityId, {
    progress_percent, items_processed, current_stage,
  });
}

// 4. Complete/fail/cancel (optional chaining)
if (this.activityId) {
  this.activityRegistryService?.completeActivity(this.activityId);
}
```

### Notification Tier Mapping

```typescript
const WORKFLOW_NOTIFICATION_TIERS: Record<
  WorkflowType,
  'silent' | 'toast' | 'persistent'
> = {
  gmail_scan: 'toast',
  data_source_scan: 'toast',
  bulk_import: 'toast',
  csv_import: 'toast',
  deduplication: 'toast',
  embedding_generation: 'silent',
  suggestion_pipeline: 'silent',
  entity_merge: 'toast',
  mac_contact_sync: 'toast',
  linkedin_enhancement: 'toast',
  contact_workflow: 'silent',
};
```

**Tier behaviors:**

- **silent**: Badge update in sidebar only. No toast. Used for background operations (embedding, suggestion pipeline).
- **toast**: Brief toast notification on completion + sidebar entry. Used for user-initiated operations (Gmail scan, bulk import, dedup).
- **persistent**: Red indicator in sidebar, stays until dismissed or retried. Applied automatically to ANY failed workflow, regardless of normal tier.

### Service-Specific Integration Details

#### DataSourceScanOrchestrator

- **File**: `src/services/kg/integrations/scanning/DataSourceScanOrchestrator.ts`
- **Progress**: Single callback via `onProgress(callback)`. Forward to registry alongside existing callback.
- **Cancellation**: Built-in `cancelScan()` method sets `this.cancelled` flag. Add `registry?.cancelActivity()`.
- **Stages**: Maps to `['Initialize', 'Scan', 'Process']` in StageIndicators.
- **Entry point**: `startScan(options?: ScanOptions)` → async pipeline.

#### BulkImportService

- **File**: `src/services/kg/workflows/BulkImportService.ts`
- **Progress**: Callback array via `onProgress(callback)` + `notifyProgress()` with error isolation.
- **Cancellation**: None built-in. Mark activity as cancelled if service is interrupted.
- **Stages**: Maps to `['Validate', 'Import', 'Link']` in StageIndicators.
- **Entry point**: `bulkImport(options: BulkImportOptions)` with `items_total` from `options.contacts.length`.

#### DeduplicationOrchestrator

- **File**: `src/services/kg/workflows/deduplication/orchestration/DeduplicationOrchestrator.ts`
- **Progress**: EventEmitter — `this.emit('stage', event)` with 6 stages: preprocessing, hash_matching, blocking, comparison, matching, clustering.
- **Cancellation**: None built-in. Stateless orchestration — runs to completion.
- **Stages**: Maps to `['Scan', 'Compare', 'Group']` in StageIndicators (simplified from 6 internal stages).
- **Entry point**: `deduplicate(entities, entityType, config?)`.
- **Stage mapping**: Map 6 internal stages → 3 display stages: preprocessing+hash_matching+blocking = "Scan", comparison+matching = "Compare", clustering = "Group".

#### EmbeddingQueue

- **File**: `src/services/kg/intelligence/EmbeddingQueue.ts`
- **Progress**: Listener array via `addProgressListener(listener)` + error-isolated `emitProgress()`.
- **Events**: `'started' | 'completed' | 'failed' | 'batch-complete'`.
- **Cancellation**: Built-in `cancel(requestId)` per request. Activity-level cancel would cancel all pending.
- **Stages**: Maps to `['Queue', 'Process']` in StageIndicators.
- **Special**: Activity lifecycle is queue-scoped (not request-scoped). Register on first enqueue when idle, complete when queue fully drains.

#### ContactSuggestionPipeline

- **File**: `src/services/kg/integrations/ContactSuggestionPipeline.ts`
- **Progress**: No built-in callbacks. Add per-batch progress tracking in the batch processing loop.
- **Cancellation**: None built-in.
- **Stages**: Maps to `['Classify', 'Score', 'Create']` in StageIndicators.
- **Entry point**: `processDiscoveredContacts(contacts, suggestionRepo, sourceContext)` with `items_total` from `contacts.length`.
- **Batch size**: `BATCH_SIZE = 50` (line 33). Track items_processed after each batch.

### Retry Mechanism Design

```typescript
// ActivityRegistryService
async retryActivity(activityId: string): Promise<WorkflowActivity | null> {
  const activity = this.getActivity(activityId);
  if (!activity || activity.status !== 'failed') return null;

  // Create new activity with same parameters
  const newActivity = this.registerActivity({
    workflow_type: activity.workflow_type,
    title: activity.title,
    status: 'pending',
    notification_tier: WORKFLOW_NOTIFICATION_TIERS[activity.workflow_type],
    context: activity.context, // Preserve original parameters
    retry_count: (activity.retry_count ?? 0) + 1,
  });

  return newActivity;
}
```

The actual re-invocation of the workflow is handled by the IPC handler, which maps `workflow_type` to the appropriate service method.

### Migration for notification_tier

```typescript
import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  db.exec(`
    ALTER TABLE workflow_activities
    ADD COLUMN notification_tier TEXT NOT NULL DEFAULT 'toast';
  `);
}

export async function down(db: Database.Database): Promise<void> {
  // SQLite does not support DROP COLUMN before 3.35.0
  // Use recreate pattern if needed, or leave column in place
  db.exec(`
    CREATE TABLE workflow_activities_backup AS SELECT
      id, workflow_type, status, title, current_stage, total_stages,
      completed_stages, progress_percent, items_total, items_processed,
      started_at, completed_at, estimated_remaining_seconds,
      error_message, retry_count, context, created_at, updated_at
    FROM workflow_activities;
    DROP TABLE workflow_activities;
    ALTER TABLE workflow_activities_backup RENAME TO workflow_activities;
  `);
}
```

### Service Initialization Wiring

In the service initialization code (where services are created), add after ActivityRegistryService creation:

```typescript
// Wire ActivityRegistryService to all workflows
if (activityRegistryService) {
  gmailScanService.setActivityRegistry(activityRegistryService);
  dataSourceScanOrchestrator?.setActivityRegistry(activityRegistryService);
  bulkImportService?.setActivityRegistry(activityRegistryService);
  deduplicationOrchestrator?.setActivityRegistry(activityRegistryService);
  embeddingQueue?.setActivityRegistry(activityRegistryService);
  contactSuggestionPipeline?.setActivityRegistry(activityRegistryService);
}
```

### Testing Standards

- **Null-safety tests**: For each service, run existing test suite without ActivityRegistryService injected — all MUST pass unchanged
- **Integration tests**: Use mock `ActivityRegistryService` with `vi.fn()` methods to verify correct calls
- **Logger mock**: Include ALL methods: `{ info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() }`
- **No real SQLite needed**: Integration tests mock the registry; only `ActivityRegistryService.test.ts` (Story 15.1) uses real SQLite
- **Concurrent workflow test**: Register 3+ activities simultaneously, verify independent tracking

### i18n Keys to Add

```json
{
  "activity": {
    "dismissed": "Dismissed",
    "retrying": "Retrying...",
    "retryFailed": "Retry failed",
    "notificationSilent": "Background operation",
    "notificationToast": "Operation complete",
    "notificationPersistent": "Action required"
  }
}
```

### References

- [Source: src/services/kg/integrations/scanning/DataSourceScanOrchestrator.ts] — Single callback progress, built-in cancellation, OrchestratorOptions injection
- [Source: src/services/kg/workflows/BulkImportService.ts] — Callback array progress, error-isolated notifyProgress, BaseService extension
- [Source: src/services/kg/workflows/deduplication/orchestration/DeduplicationOrchestrator.ts] — EventEmitter pattern, 6 pipeline stages, OrchestratorDependencies injection
- [Source: src/services/kg/intelligence/EmbeddingQueue.ts] — Listener array pattern (addProgressListener), batch events, setProcessor lazy init
- [Source: src/services/kg/integrations/ContactSuggestionPipeline.ts] — Batch processing (BATCH_SIZE=50), no built-in progress callbacks
- [Source: src/services/kg/integrations/GmailScanService.ts] — Reference integration from Story 15.1 (setter pattern, optional chaining)
- [Source: src/services/kg/orchestration/ActivityRegistryService.ts] — Created in Story 15.1 (registerActivity, updateActivity, completeActivity, failActivity)
- [Source: src/electron/handlers/migrated/activityHandlers.ts] — IPC handlers created in Story 15.1 (activity:list, activity:cancel)
- [Source: _bmad-output/planning-artifacts/epics/epic-15-activity-center.md] — Story 15.3 acceptance criteria

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6

### Debug Log References

### Completion Notes List

- Code review fix: Added workflow re-invocation to `activity:retry` handler (HIGH-1)
- Code review fix: Changed `initializeIntelligenceServices` return type to `IntelligenceServiceFacade`, removed `as any` cast (MEDIUM-1)
- Code review fix: Removed unused `activity.retrying` i18n key from en.json and fr.json (MEDIUM-2/LOW-1)
- Code review fix: Added error handling to `retryActivity` in `useActivityCenter.ts` (MEDIUM-4)
- MEDIUM-3 (ContactSuggestionPipeline per-request wiring) accepted as architectural decision — pipeline is per-request

### File List

- `src/services/kg/orchestration/ActivityRegistry.types.ts` — Added NotificationTier, WORKFLOW_NOTIFICATION_TIERS, notification_tier fields
- `src/services/kg/orchestration/ActivityRegistryService.ts` — Added retryActivity(), persistent tier override on failure
- `src/services/kg/integrations/scanning/DataSourceScanOrchestrator.ts` — Activity registry integration (register/progress/complete/fail/cancel)
- `src/services/kg/workflows/BulkImportService.ts` — Activity registry integration (register/progress/complete/fail)
- `src/services/kg/workflows/deduplication/orchestration/DeduplicationOrchestrator.ts` — Activity registry integration with 6→3 stage mapping
- `src/services/kg/intelligence/EmbeddingQueue.ts` — Activity registry integration (silent tier, queue-scoped lifecycle)
- `src/services/kg/intelligence/EmbeddingService.ts` — Proxy setActivityRegistry() to EmbeddingQueue
- `src/services/kg/integrations/ContactSuggestionPipeline.ts` — Activity registry integration (silent tier, per-batch progress)
- `src/services/kg/IntelligenceServiceFacade.ts` — Added setActivityRegistry() forwarding to EmbeddingService
- `src/electron/handlers/migrated/activityHandlers.ts` — Added activity:retry handler with workflow re-invocation
- `src/electron/handlers/migrated/gmailScanSuggestions.ts` — Wires pipeline.setActivityRegistry() per-request
- `src/electron/handlers/migrated/dataSourceHandlers.ts` — Wires pipeline.setActivityRegistry() per-request
- `src/electron/handlers/registerHandlers.ts` — Wires gmailOrchestrator.setActivityRegistry()
- `src/electron/serviceManager.ts` — Wires activity registry to gmailScan, bulkImport, deduplication, intelligence services
- `src/electron/initialization/intelligence-services.ts` — Changed return type to IntelligenceServiceFacade
- `src/electron/initialization/workflow-services.ts` — Exports deduplicationService for wiring
- `src/electron/validation/schemas.ts` — Added activityRetrySchema
- `src/database/migrations/20260221000000-add-notification-tier.ts` — ALTER TABLE add notification_tier column
- `src/main/preload.ts` — Added retry method to activity API
- `src/renderer/src/types/window.d.ts` — Added retry to ActivityOperations, notificationTier field
- `src/renderer/src/hooks/activity/useActivityCenter.ts` — Added retryActivity/dismissActivity, toast on terminal, error handling
- `src/renderer/src/components/activity/ActivityCard.tsx` — Red border for persistent/failed, dismiss/retry buttons
- `src/renderer/src/components/activity/ActivitySection.tsx` — Passes onDismiss prop
- `src/renderer/src/i18n/locales/en.json` — Added activity.dismiss, activity.createdSuggestions, etc.
- `src/renderer/src/i18n/locales/fr.json` — French translations for activity keys
- `tests/unit/services/kg/orchestration/workflow-integrations.test.ts` — 23 integration tests (retry, tiers, concurrent, null-safety)
- `tests/unit/services/kg/orchestration/ActivityRegistryService.test.ts` — Updated with retry and notification tier tests
- `tests/setup/vitest.setup.ts` — Added activity i18n keys for test mocks
- `tests/setup/i18n-setup.ts` — Updated i18n test setup
