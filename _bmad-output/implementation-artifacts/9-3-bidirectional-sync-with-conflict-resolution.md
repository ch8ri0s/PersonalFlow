# Story 9.3: Bidirectional Sync with Conflict Resolution

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want to write PersonalFLOW changes back to Mac Contacts,
so that both systems stay synchronized.

## Acceptance Criteria

**AC1: Write-Back Toggle in Sync Settings**

- **Given** Mac Contacts integration is connected
- **When** I view sync settings
- **Then** I see an option to enable bidirectional sync (write-back)
- **And** write-back is OFF by default

**AC2: Change Queueing on PersonalFLOW Modification**

- **Given** I enable bidirectional sync
- **When** I modify a contact in PersonalFLOW
- **Then** the change is queued to sync back to Mac Contacts

**AC3: Write-Back Execution**

- **Given** changes are queued for Mac Contacts
- **When** the sync runs
- **Then** changes are written to Mac Contacts
- **And** I see confirmation of synced changes

**AC4: Conflict Detection and Resolution Dialog**

- **Given** the same contact was modified in both systems
- **When** a conflict is detected
- **Then** I see a conflict resolution dialog
- **And** I can choose PersonalFLOW version, Mac Contacts version, or merge

**AC5: Non-Conflicting Change Auto-Apply**

- **Given** a field was modified in Mac Contacts but not in PersonalFLOW
- **When** sync runs
- **Then** the Mac Contacts change is applied automatically (no conflict)
- **And** I see a summary of auto-applied changes

**AC6: Default Conflict Resolution Policy**

- **Given** I prefer one system as the source of truth
- **When** I configure sync settings
- **Then** I can set a default conflict resolution policy (prefer PersonalFLOW, prefer Mac Contacts, or always ask)

**AC7: Conflict Resolution Application and Audit**

- **Given** I resolve a conflict
- **When** I make a selection
- **Then** the chosen version is applied to both systems
- **And** the resolution is logged for audit purposes

**AC8: Write-Back Failure Handling**

- **Given** write-back sync fails (permission revoked, etc.)
- **When** the failure occurs
- **Then** I see an error notification
- **And** the change remains in PersonalFLOW
- **And** I can retry or disable write-back

## Tasks / Subtasks

- [x] Task 1: Backend - WriteBackQueueService for change tracking (AC: #2, #3)
  - [x] 1.1: Create `WriteBackQueueService.ts` at `src/services/kg/integrations/WriteBackQueueService.ts`
  - [x] 1.2: Define `WriteBackEntry` interface with fields: `id`, `contact_id`, `apple_identifier`, `field_name`, `old_value`, `new_value`, `queued_at`, `status` (`pending` | `processing` | `completed` | `failed`), `retry_count`, `error_message`
  - [x] 1.3: Add `write_back_queue` table via new migration at `src/database/migrations/YYYYMMDDHHMMSS-create-write-back-queue-table.ts` with columns matching the interface, FK to `entities(id)`, indexes on `status` and `contact_id`
  - [x] 1.4: Create `WriteBackQueueRepository.ts` at `src/repositories/WriteBackQueueRepository.ts` following `AppleSyncStateRepository` pattern (Zod validation, prepared statements, `rowToEntry` converter)
  - [x] 1.5: Implement `enqueue(contactId, fieldName, oldValue, newValue)` method -- creates pending entry
  - [x] 1.6: Implement `dequeue(batchSize)` method -- returns oldest pending entries, marks as `processing`
  - [x] 1.7: Implement `markCompleted(id)` and `markFailed(id, errorMessage)` methods
  - [x] 1.8: Implement `getQueueStats()` -- returns counts by status
  - [x] 1.9: Implement `retryFailed(maxRetries)` -- resets failed entries with retry_count < maxRetries back to pending

- [x] Task 2: Backend - Extend AppleContactsSyncService with write-back (AC: #2, #3, #5, #8)
  - [x] 2.1: Add `syncContactToApple(contactId: string)` method to `AppleContactsSyncService` (IPC handler already references it but method is missing from service)
  - [x] 2.2: Implement field-level diff between KG entity properties and `MacContactsBridge.getContactById()` result
  - [x] 2.3: Call `MacContactsBridge.update(identifier, fields)` (Swift helper RPC at `src/electron/services/MacContactsBridge.ts`) with only changed fields
  - [x] 2.4: Update `apple_sync_state` record: set `sync_direction = 'to_apple'`, `sync_status = 'synced'`, `last_synced = NOW()`
  - [x] 2.5: Add `processWriteBackQueue()` method that calls `dequeue()`, processes each entry via `syncContactToApple()`, and marks completed/failed
  - [x] 2.6: Handle permission revocation: catch errors from `MacContactsBridge`, check if error indicates `-1743` (errAEEventNotPermitted), surface as user-actionable error
  - [x] 2.7: Add `getWriteBackQueueStats()` method delegating to WriteBackQueueRepository

- [x] Task 3: Backend - ConflictDetectionService (AC: #4, #5, #7)
  - [x] 3.1: Create `ConflictDetectionService.ts` at `src/services/kg/integrations/ConflictDetectionService.ts`
  - [x] 3.2: Implement `detectConflicts(contactId: string)` -- compares KG entity fields against Mac Contacts fields using `apple_sync_state.last_synced` as baseline
  - [x] 3.3: Define `FieldConflict` interface: `{ field_name: string, local_value: any, apple_value: any, local_modified_at: string, apple_modified_at: string }`
  - [x] 3.4: Implement `classifyChanges(contactId)` returning `{ conflicts: FieldConflict[], autoApplyFromApple: FieldChange[], autoApplyToApple: FieldChange[] }` -- non-conflicting changes go to auto-apply
  - [x] 3.5: Implement `resolveConflict(syncStateId, resolution)` using existing `ConflictResolutionSchema` from `src/validation/sync-schemas.ts` -- applies chosen values to both systems
  - [x] 3.6: After resolution, create AuditLog entity via `AuditLogService.logEvent('sync_conflict_resolved', ...)` with field name, chosen strategy, both values
  - [x] 3.7: Support batch conflict resolution for multiple fields on same contact

- [x] Task 4: Backend - Sync Settings and Consent (AC: #1, #6)
  - [x] 4.1: Add new settings keys to `SettingsService.initializeDefaultSettings()`:
    - `macContacts.writeBackEnabled` (default: `false`) -- write-back OFF by default per privacy-first design
    - `macContacts.conflictResolutionPolicy` (default: `'always_ask'`) -- values: `'prefer_personalflow'`, `'prefer_apple'`, `'always_ask'`
    - `macContacts.syncIntervalMinutes` (default: `30`)
  - [x] 4.2: Extend ConsentService scopes -- `mac_contacts` already has `['read_contacts', 'write_contacts']`; ensure `write_contacts` scope is checked before any write-back operation
  - [x] 4.3: Add setting read/write to `AppleContactsSyncService` -- check `writeBackEnabled` before processing queue, check `conflictResolutionPolicy` before showing dialog

- [x] Task 5: Backend - IPC Handlers for write-back and conflict resolution (AC: #1, #3, #4, #7, #8)
  - [x] 5.1: Add to `src/electron/handlers/migrated/macContactHandlers.ts`:
    - `macContacts:getWriteBackStatus` -- returns queue stats + enabled flag
    - `macContacts:processWriteBackQueue` -- triggers queue processing
    - `macContacts:getConflicts` -- returns pending conflicts for review
    - `macContacts:resolveConflict` -- resolves a single conflict with chosen strategy
    - `macContacts:resolveAllConflicts` -- batch resolve with default policy
    - `macContacts:retryFailedWriteBacks` -- retries failed queue entries
  - [x] 5.2: Add Zod schemas to `src/electron/validation/schemas.ts` under `schemas.macContacts` for each new channel
  - [x] 5.3: Add IPC channels to allowed list in `src/preload/security.ts` (already allows `macContacts:` prefix)
  - [x] 5.4: Wire services in `src/electron/serviceManager.ts` -- inject WriteBackQueueService and ConflictDetectionService into service registry

- [x] Task 6: Frontend - Write-Back Toggle and Sync Settings UI (AC: #1, #6)
  - [x] 6.1: Extend `AppleContactsSyncPanel.tsx` with write-back toggle section:
    - Toggle for "Enable bidirectional sync (write-back)"
    - Dropdown for default conflict resolution policy
    - Sync interval selector
  - [x] 6.2: Show consent confirmation dialog when enabling write-back -- use ConsentService pattern from Story 6-4
  - [x] 6.3: Display write-back queue status (pending count, last sync time, error count)
  - [x] 6.4: Add "Process Queue Now" button and "Retry Failed" button
  - [x] 6.5: Add i18n keys for all new text in `en.json` and `fr.json` under `settings.macContacts.*` namespace

- [x] Task 7: Frontend - Conflict Resolution Dialog (AC: #4, #7)
  - [x] 7.1: Create `ConflictResolutionDialog.tsx` at `src/renderer/src/components/settings/panels/ConflictResolutionDialog.tsx`
  - [x] 7.2: Display field-by-field comparison: PersonalFLOW value vs Mac Contacts value with timestamps
  - [x] 7.3: For each conflicting field, allow selecting PersonalFLOW version, Mac Contacts version, or manual merge (edit)
  - [x] 7.4: Add "Apply to All" button that uses default resolution policy
  - [x] 7.5: Include `DialogDescription` with `sr-only` class (accessibility requirement)
  - [x] 7.6: Add i18n keys for dialog text
  - [x] 7.7: Show confirmation summary before applying resolutions

- [x] Task 8: Frontend - Sync Confirmation and Notifications (AC: #3, #5, #8)
  - [x] 8.1: Show toast notification on successful write-back: "X changes synced to Mac Contacts"
  - [x] 8.2: Show toast notification for auto-applied changes: "X changes from Mac Contacts applied automatically"
  - [x] 8.3: Show error notification on write-back failure with "Retry" and "Disable Write-Back" actions
  - [x] 8.4: Add notification for pending conflicts: "X conflicts need resolution" with link to dialog
  - [x] 8.5: Use `ToastWithProgress` component pattern from existing codebase (see `useToastNotifications`)

- [x] Task 9: Testing (AC: All)
  - [x] 9.1: Unit test `WriteBackQueueService` -- enqueue, dequeue, markCompleted, markFailed, retryFailed, getQueueStats
  - [x] 9.2: Unit test `WriteBackQueueRepository` with real in-memory SQLite (unmock better-sqlite3)
  - [x] 9.3: Unit test `ConflictDetectionService` -- detectConflicts, classifyChanges, resolveConflict with all strategies
  - [x] 9.4: Unit test `syncContactToApple` method on `AppleContactsSyncService` -- mock MacContactsBridge
  - [x] 9.5: Unit test `processWriteBackQueue` -- success path, partial failure, permission revocation
  - [x] 9.6: Unit test new IPC handlers -- mock service layer, validate Zod schemas
  - [x] 9.7: Component test `ConflictResolutionDialog` -- renders field comparison, selection, apply action
  - [x] 9.8: Component test `AppleContactsSyncPanel` extensions -- toggle, settings, queue status
  - [x] 9.9: Unit test audit logging for conflict resolutions
  - [x] 9.10: Add i18n keys to `tests/setup/vitest.setup.ts`
  - [x] 9.11: Integration test: full cycle -- enqueue change, process queue, verify sync state updated

## Dev Notes

### Architecture Decision

| Aspect              | Decision                                                                                             |
| ------------------- | ---------------------------------------------------------------------------------------------------- |
| Write-Back Default  | OFF -- privacy-first, requires explicit user consent                                                 |
| Change Tracking     | Dedicated `write_back_queue` table (operational metadata, not KG)                                    |
| Conflict Detection  | Field-level comparison using `last_synced` timestamp as baseline                                     |
| Conflict Resolution | Three policies: prefer PersonalFLOW, prefer Mac Contacts, always ask                                 |
| Native Bridge       | Swift ContactsHelper `update` RPC via `src/electron/services/MacContactsBridge.ts` (NOT AppleScript) |
| Consent             | Uses existing `ConsentService` with `write_contacts` scope on `mac_contacts` integration             |
| Audit Logging       | Uses existing `AuditLogService.logEvent()` for all sync operations                                   |

### Existing Infrastructure to Reuse (DO NOT Reinvent)

| Component                                        | Location                                                                 | Reuse Pattern                                                                        |
| ------------------------------------------------ | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| `AppleContactsSyncService`                       | `src/services/kg/integrations/AppleContactsSyncService.ts`               | Extend with `syncContactToApple()` and `processWriteBackQueue()`                     |
| `MacContactsBridge.update()` (Swift, PRODUCTION) | `src/electron/services/MacContactsBridge.ts`                             | Uses Swift ContactsHelper `update` RPC via JSON-RPC. Replaces AppleScript approach.  |
| `MacContactsBridge.updateContact()` (DEPRECATED) | `src/electron/native/MacContactsBridge.ts`                               | Legacy AppleScript bridge -- do NOT use for new development                          |
| `AppleSyncStateRepository`                       | `src/repositories/AppleSyncStateRepository.ts`                           | Follow same pattern for WriteBackQueueRepository                                     |
| `ConsentService`                                 | `src/services/kg/privacy/ConsentService.ts`                              | Check `write_contacts` scope before write-back                                       |
| `AuditLogService`                                | `src/services/kg/privacy/AuditLogService.ts`                             | Log conflict resolutions and sync operations                                         |
| `ConflictData` interface                         | `src/types/sync.ts`                                                      | Existing type with `local_value`, `apple_value`, `field_name`, `resolution_strategy` |
| `ConflictResolutionSchema`                       | `src/validation/sync-schemas.ts`                                         | Existing Zod schema for conflict resolution input                                    |
| `SyncState` interface                            | `src/types/sync.ts`                                                      | Already has `sync_direction: 'to_apple'` and `sync_status: 'conflict'`               |
| `AppleContactsSyncPanel`                         | `src/renderer/src/components/settings/panels/AppleContactsSyncPanel.tsx` | Extend existing panel, do NOT create new component                                   |
| `macContactHandlers.ts`                          | `src/electron/handlers/migrated/macContactHandlers.ts`                   | Add new handlers to existing register functions                                      |
| `IPCHandlerFactory`                              | `src/electron/handlers/ipcHandlerFactory.ts`                             | Use `factory.register()` pattern                                                     |
| `ToastWithProgress`                              | Existing toast notification component                                    | Use for sync notifications                                                           |
| IPC channel `macContacts:syncContactToApple`     | Already registered in handler                                            | Handler exists but service method is missing -- implement it                         |

### Key Technical Details

**MacContactsBridge Write-Back Flow:**

```
PersonalFLOW entity update
  → WriteBackQueueService.enqueue(contactId, field, oldVal, newVal)
  → processWriteBackQueue() [triggered by sync interval or manual]
    → AppleContactsSyncService.syncContactToApple(contactId)
      → KG entity lookup → field diff vs MacContactsBridge.getContactById()
      → MacContactsBridge.update(appleIdentifier, changedFields)  // Swift helper RPC
      → Update apple_sync_state record
      → AuditLogService.logEvent('sync_write_back', ...)
```

**Conflict Detection Flow:**

```
syncContacts(direction: 'bidirectional')
  → For each synced contact:
    → MacContactsBridge.getContactById(appleId) → current Apple state
    → KG entity lookup → current PersonalFLOW state
    → ConflictDetectionService.classifyChanges(contactId)
      → Compare each field's value against last_synced baseline
      → If both changed same field → FieldConflict
      → If only Apple changed → autoApplyFromApple
      → If only PersonalFLOW changed → autoApplyToApple
    → Auto-apply non-conflicting changes
    → Queue conflicts for user resolution (or apply default policy)
```

**Field Mapping (KG snake_case to Apple camelCase):**

```typescript
const FIELD_MAP: Record<string, string> = {
  first_name: 'givenName',
  last_name: 'familyName',
  middle_name: 'middleName',
  company: 'organizationName',
  job_title: 'jobTitle',
  department: 'departmentName',
  bio: 'note',
};
```

**Write-Back Queue Table Schema:**

```sql
CREATE TABLE write_back_queue (
  id TEXT PRIMARY KEY,
  contact_id TEXT NOT NULL,
  apple_identifier TEXT NOT NULL,
  field_name TEXT NOT NULL,
  old_value TEXT,
  new_value TEXT,
  queued_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  processed_at DATETIME,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK(status IN ('pending', 'processing', 'completed', 'failed')),
  retry_count INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  FOREIGN KEY (contact_id) REFERENCES entities(id) ON DELETE CASCADE
);

CREATE INDEX idx_write_back_queue_status ON write_back_queue(status);
CREATE INDEX idx_write_back_queue_contact ON write_back_queue(contact_id);
```

### Naming Conventions

- **Backend/Database**: `snake_case` -- `write_back_queue`, `field_name`, `sync_status`, `conflict_data`
- **Frontend/React**: `camelCase` -- `writeBackEnabled`, `conflictResolutionPolicy`, `syncInterval`
- **IPC Channels**: `macContacts:getWriteBackStatus`, `macContacts:resolveConflict`
- **i18n Keys**: `settings.macContacts.writeBack.*`, `settings.macContacts.conflict.*`

### Settings Integration

New settings to add to `SettingsService.initializeDefaultSettings()`:

```typescript
{ key: 'macContacts.writeBackEnabled', value: false, category: 'integrations' },
{ key: 'macContacts.conflictResolutionPolicy', value: 'always_ask', category: 'integrations' },
{ key: 'macContacts.syncIntervalMinutes', value: 30, category: 'integrations' },
```

Add to `SETTING_KEY_MAP` in `useSettings.ts`:

```typescript
'macContacts.writeBackEnabled': 'macContacts.writeBackEnabled',
'macContacts.conflictResolutionPolicy': 'macContacts.conflictResolutionPolicy',
'macContacts.syncIntervalMinutes': 'macContacts.syncIntervalMinutes',
```

### Error Handling

- Permission revocation: detect CNError.authorizationDenied from Swift helper error response (the helper returns `{ success: false, error: "..." }` with descriptive error messages)
- On permission error: mark all pending queue entries as failed, notify user, disable write-back setting
- On individual field write failure: mark entry as failed, increment retry_count, continue with next entry
- On network/timeout error: retry with exponential backoff (max 3 retries)
- Failed entries are never auto-discarded -- user must explicitly retry or clear

### Accessibility Requirements

- `ConflictResolutionDialog` MUST include `DialogDescription` (use `sr-only` if visually hidden)
- Field comparison table must use semantic HTML (`<table>` with `<th>` headers)
- Radio buttons for resolution choice must be keyboard-navigable
- Toast notifications must have ARIA live regions
- Write-back toggle must have descriptive label text (not just icon)

### Testing Patterns

- Service tests: use real in-memory SQLite -- `vi.unmock('better-sqlite3'); vi.unmock('better-sqlite3-multiple-ciphers');`
- Mock `MacContactsBridge` for all tests (never call real AppleScript in tests)
- Mock `ConsentService.hasConsent()` to return `true` for happy path, `false` for consent-denied path
- Use `vi.fn()` for `AuditLogService.logEvent` and assert it was called with correct parameters
- Add all new i18n keys to `tests/setup/vitest.setup.ts` resources
- Logger mock must include `debug` method (common oversight that silently swallows errors)

### Dependencies

- **Story 9.1** (Import Contacts from Mac Contacts): provides `AppleContactsSyncService`, `MacContactsBridge`, `AppleSyncStateRepository`, `apple_sync_state` table
- **Story 9.2** (Detect Mac Contacts Changes): provides change detection baseline (delta sync via `last_synced` timestamps)
- **Story 6-4** (Manage Consent Per Integration): provides `ConsentService` with `mac_contacts` integration type and `write_contacts` scope
- **Story 6-6** (View Audit Log): provides `AuditLogService` for logging sync operations

### Project Structure Notes

New files to create:

```
src/services/kg/integrations/WriteBackQueueService.ts
src/services/kg/integrations/ConflictDetectionService.ts
src/repositories/WriteBackQueueRepository.ts
src/database/migrations/YYYYMMDDHHMMSS-create-write-back-queue-table.ts
src/renderer/src/components/settings/panels/ConflictResolutionDialog.tsx
tests/unit/services/WriteBackQueueService.test.ts
tests/unit/services/ConflictDetectionService.test.ts
tests/unit/repositories/WriteBackQueueRepository.test.ts
tests/unit/handlers/macContactWriteBackHandlers.test.ts
tests/unit/components/ConflictResolutionDialog.test.tsx
```

Files to modify:

```
src/services/kg/integrations/AppleContactsSyncService.ts  (add syncContactToApple, processWriteBackQueue)
src/electron/handlers/migrated/macContactHandlers.ts       (add write-back and conflict IPC handlers)
src/electron/validation/schemas.ts                         (add Zod schemas for new channels)
src/electron/serviceManager.ts                             (wire new services)
src/renderer/src/components/settings/panels/AppleContactsSyncPanel.tsx  (extend with write-back UI)
src/services/kg/SettingsService.ts                         (add default settings)
src/renderer/src/pages/settings/useSettingsLogic.ts        (add SETTING_KEY_MAP entries)
src/renderer/src/i18n/locales/en.json                      (add i18n keys)
src/renderer/src/i18n/locales/fr.json                      (add i18n keys)
tests/setup/vitest.setup.ts                                (add i18n keys for tests)
```

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-09-mac-contacts-sync.md#Story 9.3]
- [Source: _bmad-output/planning-artifacts/architecture.md#Mac Contacts Integration]
- [Source: _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md#FR55]
- [Source: _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md#Privacy Integration Matrix]
- [FR55: Bidirectional Mac Contacts sync with explicit consent and conflict resolution]
- [FR47: Import contacts from Mac Contacts]
- [FR48: Detect Mac Contacts changes]
- [NFR: Privacy-first -- write-back OFF by default]
- [ADR-003: Apple sync state in dedicated table, not Knowledge Graph]

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (claude-opus-4-6)

### Completion Notes List

- Write-back is OFF by default -- requires explicit user consent via ConsentService (privacy-first design)
- `MacContactsBridge.update()` at `src/electron/services/MacContactsBridge.ts` uses Swift ContactsHelper `update` RPC -- the AppleScript bridge at `src/electron/native/MacContactsBridge.ts` is deprecated
- IPC handler `macContacts:syncContactToApple` already registered but service method is missing -- implement it
- Conflict detection uses field-level timestamp comparison against `apple_sync_state.last_synced` baseline
- `ConflictData` and `ConflictResolutionSchema` already exist in `src/types/sync.ts` and `src/validation/sync-schemas.ts` -- reuse them
- `write_back_queue` is operational metadata (like `apple_sync_state`) -- stored in dedicated table, not KG
- ConsentService already defines `write_contacts` scope for `mac_contacts` integration type
- All user-facing strings must use i18n -- add keys to both `en.json` and `fr.json`

### File List

**New files created:**

- `src/services/kg/integrations/WriteBackQueueService.ts`
- `src/services/kg/integrations/ConflictDetectionService.ts`
- `src/repositories/WriteBackQueueRepository.ts`
- `src/database/migrations/20260309000000-create-write-back-queue-table.ts`
- `src/renderer/src/components/settings/panels/ConflictResolutionDialog.tsx`
- `tests/unit/services/WriteBackQueueService.test.ts`
- `tests/unit/services/ConflictDetectionService.test.ts`
- `tests/unit/services/ConflictDetectionService.audit.test.ts`
- `tests/unit/repositories/WriteBackQueueRepository.test.ts`
- `tests/unit/handlers/macContactHandlers.writeback.test.ts`
- `tests/unit/components/settings/ConflictResolutionDialog.test.tsx`
- `tests/unit/components/settings/panels/AppleContactsSyncPanel.writeback.test.tsx`
- `tests/unit/services/integrations/AppleContactsSyncService.writeback.test.ts`
- `tests/unit/services/integrations/WriteBackCycle.integration.test.ts`

**Modified files:**

- `src/electron/handlers/migrated/macContactHandlers.ts`
- `src/electron/validation/schemas.ts`
- `src/electron/serviceInitialization.ts`
- `src/services/kg/integrations/AppleContactsSyncService.ts` (added `syncContactToApple`, `processWriteBackQueue`)
- `src/services/kg/SettingsService.ts`
- `src/renderer/src/hooks/app/useSettings.ts`
- `src/renderer/src/components/settings/panels/AppleContactsSyncPanel.tsx`
- `src/renderer/src/i18n/locales/en.json`
- `src/renderer/src/i18n/locales/fr.json`
- `src/types/sync.ts`
- `src/types/serviceManager.ts`
