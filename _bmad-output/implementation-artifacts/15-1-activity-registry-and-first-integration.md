# Story 15.1: Activity Registry & First Integration

Status: ready-for-dev

## Story

As a PersonalFlow user,
I want background workflow progress tracked in a central registry with IPC access,
so that the system can report what is running, what completed, and what failed — starting with Gmail scan as proof of the pipeline.

## Acceptance Criteria

1. **Given** the application starts fresh **When** the database migrations run **Then** a `workflow_activities` table is created with columns: id, workflow_type, status, title, current_stage, total_stages, completed_stages, progress_percent, items_total, items_processed, started_at, completed_at, estimated_remaining_seconds, error_message, retry_count, context (JSON), created_at, updated_at **And** indexes exist on (status, started_at DESC) and (workflow_type, status) (AC: FR-WO6)

2. **Given** the ActivityRegistryService is initialized **When** a workflow calls `registerActivity()` with workflow_type, title, and status **Then** an activity record is created in the in-memory Map AND persisted to SQLite **And** all registered listeners are notified with an `ActivityProgressEvent` (AC: FR-WO1)

3. **Given** an active activity exists **When** the workflow calls `updateActivity()` with progress data **Then** the in-memory Map is updated immediately **And** SQLite is updated ONLY on state transitions (status change, stage change) — NOT on every progress tick **And** IPC progress events are throttled to max 1 per second per activity (AC: NFR-WO1)

4. **Given** an active activity exists **When** the workflow calls `completeActivity()` or `failActivity()` or `cancelActivity()` **Then** the activity status is updated in both in-memory Map and SQLite **And** `completed_at` timestamp is set **And** all listeners are notified (AC: FR-WO1)

5. **Given** the application restarts after a crash **When** ActivityRegistryService initializes **Then** any activities with `status = 'running'` and `started_at` older than 5 minutes are automatically transitioned to `status = 'failed'` with `error_message = 'Interrupted by application restart'` (AC: FR-WO6)

6. **Given** a renderer process calls `activity:list` via IPC **When** the handler processes the request **Then** it returns `{ active: WorkflowActivity[], recent: WorkflowActivity[] }` where active = running/pending activities and recent = last 10 completed/failed/cancelled activities (AC: FR-WO1)

7. **Given** a renderer process calls `activity:cancel` with an activity ID **When** the handler processes the request **Then** the activity is marked as cancelled in the registry (AC: FR-WO3)

8. **Given** `activityRegistryService` is added to the `Services` interface **When** existing service code or tests reference the Services interface **Then** the field is typed as `ActivityRegistryService | null` and all existing tests pass without modification (AC: NFR-WO3)

9. **Given** GmailScanService starts a scan **When** `startScan()` is called **Then** it registers an activity via `this.activityRegistryService?.registerActivity()` (optional chaining) **And** progress updates are forwarded to the registry via optional chaining **And** scan completion, cancellation, and errors are reported to the registry **And** all existing GmailScanService tests pass without the registry injected (null-safe) (AC: FR-WO1, NFR-WO3)

10. **Given** the migration file **When** it is executed **Then** it uses `import type Database from 'better-sqlite3-multiple-ciphers'` and synchronous `db.exec()` pattern **And** a migration test verifies table creation and rollback (AC: FR-WO6)

## Tasks / Subtasks

- [ ] Task 1: Create type definitions (AC: #2, #3, #4)
  - [ ] 1.1 Create `src/services/kg/orchestration/ActivityRegistry.types.ts` with `WorkflowType`, `ActivityStatus`, `WorkflowActivity`, `ActivityProgressEvent`, `ActivityProgressListener` types
  - [ ] 1.2 All types use `snake_case` (backend convention)
  - [ ] 1.3 `WorkflowType` union type includes: `gmail_scan`, `data_source_scan`, `bulk_import`, `csv_import`, `deduplication`, `embedding_generation`, `suggestion_pipeline`, `entity_merge`, `mac_contact_sync`, `linkedin_enhancement`, `contact_workflow`

- [ ] Task 2: Create database migration (AC: #1, #10)
  - [ ] 2.1 Create `src/database/migrations/20260220000000-add-workflow-activity-tables.ts`
  - [ ] 2.2 Use `import type Database from 'better-sqlite3-multiple-ciphers'` + synchronous `db.exec()` pattern
  - [ ] 2.3 Create `workflow_activities` table with all columns from AC #1
  - [ ] 2.4 Create composite indexes: `idx_workflow_activities_status_started` on (status, started_at DESC), `idx_workflow_activities_type_status` on (workflow_type, status)
  - [ ] 2.5 Implement `down()` function that drops indexes then table
  - [ ] 2.6 Write migration test in `tests/unit/database/migrations.test.ts` (add to existing file)

- [ ] Task 3: Create ActivityRegistryService (AC: #2, #3, #4, #5, #6)
  - [ ] 3.1 Create `src/services/kg/orchestration/ActivityRegistryService.ts`
  - [ ] 3.2 In-memory `Map<string, WorkflowActivity>` for active activities
  - [ ] 3.3 `registerActivity()`: create in Map + persist to SQLite + notify listeners
  - [ ] 3.4 `updateActivity()`: update Map immediately; persist to SQLite ONLY on status/stage change; throttle listener notifications to max 1/sec per activity
  - [ ] 3.5 `completeActivity()`, `failActivity()`, `cancelActivity()`: update Map + SQLite + set `completed_at` + notify listeners
  - [ ] 3.6 `getActiveActivities()`: return running/pending from Map
  - [ ] 3.7 `getRecentActivities(limit)`: query SQLite for last N completed/failed/cancelled
  - [ ] 3.8 Crash recovery on init: transition `running` activities older than 5 min to `failed`
  - [ ] 3.9 Listener pattern matching EmbeddingQueue: `addListener()`, `removeListener()`, error-isolated `emitProgress()`
  - [ ] 3.10 Constructor takes `DatabaseService` (or raw db), NOT extending BaseService
  - [ ] 3.11 Use `globalThis.crypto.randomUUID()` for activity IDs

- [ ] Task 4: Register in service manager (AC: #8)
  - [ ] 4.1 Add `activityRegistryService: ActivityRegistryService | null` to `Services` interface in `src/types/serviceManager.ts`
  - [ ] 4.2 Initialize service in the service initialization code where other services are created
  - [ ] 4.3 Verify all existing tests still compile and pass

- [ ] Task 5: Create IPC handlers (AC: #6, #7)
  - [ ] 5.1 Create `src/electron/handlers/migrated/activityHandlers.ts`
  - [ ] 5.2 Implement `registerActivityHandlers(factory, services)` following factory pattern
  - [ ] 5.3 `activity:list` handler → returns `{ active, recent }` from registry
  - [ ] 5.4 `activity:cancel` handler → calls `registry.cancelActivity(id)`
  - [ ] 5.5 Add progress forwarding listener: `registry.addListener((event) => mainWindow?.webContents.send('activity:progress', event))`
  - [ ] 5.6 Add Zod validation schemas for activity channels
  - [ ] 5.7 Add `'activity:'` to `ALLOWED_CHANNEL_PREFIXES` in `src/main/preload.ts`
  - [ ] 5.8 Add `'activity:progress'` to `VALID_EVENT_CHANNELS` in preload
  - [ ] 5.9 Add `activity` API object to preload with `list`, `cancel`, `onProgress` methods
  - [ ] 5.10 Add `ActivityOperations` interface and `activity` field to `KGApi` in `window.d.ts`
  - [ ] 5.11 Register handler in main process initialization alongside other handlers

- [ ] Task 6: Integrate with GmailScanService (AC: #9)
  - [ ] 6.1 Add `activityRegistryService` optional property to GmailScanService
  - [ ] 6.2 Add setter method: `setActivityRegistry(registry: ActivityRegistryService): void`
  - [ ] 6.3 In `startScan()`: register activity via optional chaining `this.activityRegistryService?.registerActivity()`
  - [ ] 6.4 In `emitProgress()`: forward to registry via optional chaining
  - [ ] 6.5 In scan completion: call `registry?.completeActivity()`
  - [ ] 6.6 In `cancelScan()`: call `registry?.cancelActivity()`
  - [ ] 6.7 In error paths: call `registry?.failActivity()`
  - [ ] 6.8 Verify all existing GmailScanService tests pass without registry injected

- [ ] Task 7: Write ActivityRegistryService unit tests (AC: #2-#8)
  - [ ] 7.1 Create `tests/unit/services/orchestration/ActivityRegistryService.test.ts`
  - [ ] 7.2 Use real in-memory SQLite (add `vi.unmock('better-sqlite3'); vi.unmock('better-sqlite3-multiple-ciphers');`)
  - [ ] 7.3 Test register activity (in-memory + SQLite persistence)
  - [ ] 7.4 Test update activity with progress-only (no SQLite write) vs state transition (SQLite write)
  - [ ] 7.5 Test complete/fail/cancel transitions
  - [ ] 7.6 Test listener notification and error isolation
  - [ ] 7.7 Test throttling (multiple rapid updates → max 1 event/sec per activity)
  - [ ] 7.8 Test getActiveActivities / getRecentActivities
  - [ ] 7.9 Test crash recovery (stale running activities → failed)
  - [ ] 7.10 Test concurrent activity registration
  - [ ] 7.11 Logger mock must include ALL methods: info, error, warn, debug

## Dev Notes

### Architecture Patterns

- **Service Pattern**: ActivityRegistryService is a lightweight singleton (like OfflineQueueService), NOT a facade service. Does NOT extend BaseService.
- **Listener Pattern**: Match `EmbeddingQueue.addProgressListener()` exactly — array of listeners, error-isolated emission via try/catch per listener.
- **Progress Callback**: GmailScanService uses single-callback pattern (`onProgress(cb)`). Add registry forwarding ALONGSIDE existing callback, not replacing it.
- **Optional Dependency**: All existing services that reference ActivityRegistryService use optional chaining (`?.`). The `Services` interface types it as `ActivityRegistryService | null`.
- **IPC Handler Factory**: Follow `registerGmailHandlers(factory, services)` pattern — factory.register with channel, schema, rateLimit, handler.
- **snake_case Backend**: All database columns, service types, and IPC responses use `snake_case`. Frontend transformation happens in Story 15.2.
- **ServiceResult**: Handlers return `Promise<{ success: boolean; data?: T; error?: string }>`.

### Throttling Implementation

The IPC throttle (max 1 event/sec per activity) should be implemented in `ActivityRegistryService.emitProgress()`:
```typescript
private lastEmitTime = new Map<string, number>();
private emitProgress(event: ActivityProgressEvent): void {
  const now = Date.now();
  const lastTime = this.lastEmitTime.get(event.activity_id) ?? 0;
  if (now - lastTime < 1000) return; // Throttle
  this.lastEmitTime.set(event.activity_id, now);
  for (const listener of this.listeners) {
    try { listener(event); } catch { /* ignore */ }
  }
}
```
**Note**: State transitions (status change, complete, fail, cancel) should ALWAYS emit immediately, bypassing throttle.

### Migration Pattern

```typescript
import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  db.exec(`
    CREATE TABLE IF NOT EXISTS workflow_activities (
      id TEXT PRIMARY KEY,
      workflow_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      -- ... all columns ...
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_workflow_activities_status_started
      ON workflow_activities(status, started_at DESC);
    CREATE INDEX IF NOT EXISTS idx_workflow_activities_type_status
      ON workflow_activities(workflow_type, status);
  `);
}

export async function down(db: Database.Database): Promise<void> {
  db.exec(`
    DROP INDEX IF EXISTS idx_workflow_activities_type_status;
    DROP INDEX IF EXISTS idx_workflow_activities_status_started;
    DROP TABLE IF EXISTS workflow_activities;
  `);
}
```

### Preload Channel Registration

Add to `ALLOWED_CHANNEL_PREFIXES` in `src/main/preload.ts`:
```typescript
'activity:',
```
Add to `VALID_EVENT_CHANNELS`:
```typescript
'activity:progress',
```

### GmailScanService Integration (~15 lines)

```typescript
// Add to class properties
private activityRegistryService: ActivityRegistryService | null = null;
private activityId: string | null = null;

// Setter
setActivityRegistry(registry: ActivityRegistryService): void {
  this.activityRegistryService = registry;
}

// In startScan():
this.activityId = this.activityRegistryService?.registerActivity({
  workflow_type: 'gmail_scan', title: 'Gmail scan', status: 'running',
  items_total: 0, items_processed: 0, progress_percent: 0,
})?.id ?? null;

// In emitProgress():
this.activityRegistryService?.updateActivity(this.activityId!, {
  progress_percent, items_processed, items_total, current_stage,
});

// In completion:
this.activityRegistryService?.completeActivity(this.activityId!);

// In cancelScan():
this.activityRegistryService?.cancelActivity(this.activityId!);

// In error paths:
this.activityRegistryService?.failActivity(this.activityId!, error.message);
```

### Project Structure Notes

- New files go in `src/services/kg/orchestration/` — new directory for workflow coordination
- IPC handlers go in `src/electron/handlers/migrated/activityHandlers.ts` — matches existing pattern
- Migration goes in `src/database/migrations/20260220000000-add-workflow-activity-tables.ts`
- Test goes in `tests/unit/services/orchestration/ActivityRegistryService.test.ts`

### Testing Standards

- **Real SQLite for service tests**: `vi.unmock('better-sqlite3'); vi.unmock('better-sqlite3-multiple-ciphers');` at top of test file
- **Logger mock**: Must include ALL methods: `{ info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() }`
- **DB Service wrapper**: Create minimal wrapper matching `DatabaseService` interface with real `better-sqlite3` `Database(':memory:')`
- **Schema setup in tests**: Manually create the `workflow_activities` table in `beforeEach()` using `db.exec()`
- **Cleanup**: Close database in `afterEach()` wrapped in try/catch

### References

- [Source: src/services/kg/intelligence/EmbeddingQueue.ts] — Listener pattern (addProgressListener, removeProgressListener, emitProgress with error isolation)
- [Source: src/services/kg/integrations/GmailScanService.ts] — Progress callback pattern, optional dependency setter pattern
- [Source: src/electron/handlers/migrated/gmailScanSuggestions.ts] — IPC handler factory registration pattern
- [Source: src/electron/handlers/migrated/suggestionHandlers.ts] — Lazy-load service pattern, context.userId extraction
- [Source: src/electron/handlers/ipcHandlerFactory.ts] — IPCHandlerConfig interface with channel, schema, rateLimit, handler
- [Source: src/main/preload.ts] — ALLOWED_CHANNEL_PREFIXES, VALID_EVENT_CHANNELS, contextBridge exposure
- [Source: src/renderer/src/types/window.d.ts] — KGApi interface, ServiceResult type, operation interfaces
- [Source: src/types/serviceManager.ts] — Services interface with `Type | null` pattern
- [Source: src/database/migrations/20260218000000-add-offline-queue.ts] — Migration pattern reference
- [Source: src/database/migrations/20260211100000-add-gmail-scan-state.ts] — Migration with data seeding
- [Source: tests/unit/repositories/EntityRepository.test.ts] — Real SQLite test pattern with vi.unmock, in-memory DB, dbService wrapper
- [Source: tests/unit/services/SuggestionApprovalService.test.ts] — Service test with real DB, mock dependencies, comprehensive coverage
- [Source: _bmad-output/planning-artifacts/epics-workflow-orchestration.md] — Epic 15 requirements and acceptance criteria

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List
