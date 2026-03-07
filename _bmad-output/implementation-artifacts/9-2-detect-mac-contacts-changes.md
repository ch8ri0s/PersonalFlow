# Story 9.2: Detect Mac Contacts Changes

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want to be notified when my Mac Contacts have changed,
so that I can keep my Knowledge Graph current.

## Acceptance Criteria

**AC1: Change Detection on Sync Check**

- **Given** Mac Contacts integration is connected
- **When** I modify a contact in Mac Contacts (job change, phone update)
- **Then** PersonalFLOW detects the change on next sync check

**AC2: Change Notification**

- **Given** changes are detected in Mac Contacts
- **When** the sync check completes
- **Then** I see a notification "3 contacts updated in Mac Contacts"
- **And** changes appear in a review queue

**AC3: Side-by-Side Change Review**

- **Given** I am reviewing detected changes
- **When** I view a change
- **Then** I see the old value and new value side by side
- **And** I can accept or ignore each change

**AC4: Company Change Handling**

- **Given** a contact's company changed in Mac Contacts
- **When** I review the change
- **Then** I see the company transition highlighted
- **And** accepting creates a new `works_at` relationship with proper dates

**AC5: Change Application with Audit Trail**

- **Given** I accept a change
- **When** the update is applied
- **Then** my Knowledge Graph is updated
- **And** the change is logged in the audit trail

## Tasks / Subtasks

- [ ] Task 1: Backend - Change Detection Service (AC: #1)
  - [ ] 1.1: Create `MacContactsChangeDetector` in `src/services/kg/integrations/MacContactsChangeDetector.ts`
  - [ ] 1.2: Implement `computeContactHash(contact: MacContact): string` using SHA-256 over normalized, sorted field values (given_name, family_name, organization_name, job_title, emails, phones)
  - [ ] 1.3: Implement `detectChanges(): Promise<DetectedChange[]>` - fetch all contacts from MacContactsBridge, compare hash against `apple_sync_state.change_token`, return list of changed contacts with old/new field diffs
  - [ ] 1.4: Implement `buildFieldDiff(oldSnapshot: ContactSnapshot, newContact: MacContact): FieldDiff[]` to produce per-field old/new value pairs
  - [ ] 1.5: Store field snapshot in `apple_sync_state.metadata` JSON (`{ field_snapshot: { given_name, family_name, ... } }`) at import time and after each accepted change
  - [ ] 1.6: Use `MacContactsBridge.getChanges(sinceToken)` from `src/electron/services/MacContactsBridge.ts` which calls the Swift helper's `getChanges` RPC method (CNChangeHistoryFetchRequest). The old AppleScript `getContactsModifiedSince()` stub is deprecated.

- [ ] Task 2: Backend - Change Queue Management (AC: #1, #2)
  - [ ] 2.1: Add `detected_changes` table via migration: `id TEXT PK, sync_state_id TEXT FK, contact_id TEXT FK, change_type TEXT CHECK('field_update','company_change','new_fields','deleted'), field_diffs TEXT (JSON), status TEXT CHECK('pending','accepted','ignored','applied'), detected_at DATETIME, resolved_at DATETIME`
  - [ ] 2.2: Create `ChangeQueueRepository` in `src/repositories/ChangeQueueRepository.ts` with `save()`, `findPending()`, `findByContactId()`, `updateStatus()`, `getStats()`
  - [ ] 2.3: Integrate change detection into `AppleContactsSyncService.detectChanges()` method (enhance existing stub) to persist detected changes to queue
  - [ ] 2.4: Add batch processing: detect changes in batches of 50 contacts to avoid memory spikes with large contact books

- [ ] Task 3: Backend - IPC Handlers for Change Detection (AC: #1, #2, #3)
  - [ ] 3.1: Add `macContacts:detectChanges` handler - triggers change detection, returns `{ total: N, changes: DetectedChange[] }`
  - [ ] 3.2: Add `macContacts:getDetectedChanges` handler - returns pending changes from queue with field diffs
  - [ ] 3.3: Add `macContacts:acceptChange` handler - accepts single change by ID, applies to KG
  - [ ] 3.4: Add `macContacts:ignoreChange` handler - marks change as ignored
  - [ ] 3.5: Add `macContacts:acceptAllChanges` handler - batch accept all pending changes for a contact
  - [ ] 3.6: Add `macContacts:getChangeStats` handler - returns `{ pending: N, accepted: N, ignored: N }`
  - [ ] 3.7: Add Zod schemas for all new handlers in `src/electron/validation/schemas.ts` under `schemas.macContacts`

- [ ] Task 4: Backend - Change Application Logic (AC: #4, #5)
  - [ ] 4.1: Implement `applyFieldChange(changeId: string)` - updates entity via `EntityService.updateEntity()` for simple field changes (name, phone, email, job_title)
  - [ ] 4.2: Implement `applyCompanyChange(changeId: string)` - handles company transition: end old `works_at` (set `is_current=0`, `end_date=today`), find-or-create new Company entity, create new `works_at` with `start_date=today`, `is_current=1`
  - [ ] 4.3: Update `apple_sync_state.change_token` with new hash and `metadata.field_snapshot` after applying changes
  - [ ] 4.4: Log all applied changes via `AuditLogService` with action `sync_change_applied`, recording old/new values
  - [ ] 4.5: Handle email/phone changes: update or create Email/Phone entities and their `has_email`/`has_phone` relationships

- [ ] Task 5: Frontend - Change Review Queue UI (AC: #2, #3, #4)
  - [ ] 5.1: Create `ChangeReviewQueue.tsx` in `src/renderer/src/components/MacContacts/ChangeReviewQueue.tsx` - list of contacts with pending changes, grouped by contact
  - [ ] 5.2: Create `ChangeReviewCard.tsx` - per-contact card showing all field diffs with accept/ignore buttons per field
  - [ ] 5.3: Create `FieldDiffDisplay.tsx` - side-by-side old vs new value display with color coding (red strikethrough for old, green for new)
  - [ ] 5.4: Create `CompanyChangeHighlight.tsx` - special visual treatment for company transitions showing "Old Company -> New Company" with works_at relationship explanation
  - [ ] 5.5: Add "Accept All" / "Ignore All" buttons per contact and globally
  - [ ] 5.6: Wire to `useMacContactsChanges` hook for data fetching and mutation

- [ ] Task 6: Frontend - Notification and Hook (AC: #2)
  - [ ] 6.1: Create `useMacContactsChanges.ts` hook in `src/renderer/src/hooks/` with `detectChanges()`, `getDetectedChanges()`, `acceptChange()`, `ignoreChange()`, `acceptAll()`
  - [ ] 6.2: After sync check completes with changes, show toast notification via existing toast system: "N contacts updated in Mac Contacts" with action to open review queue
  - [ ] 6.3: Add badge count on Mac Contacts section in Settings/Integrations panel showing pending change count
  - [ ] 6.4: Integrate with ActivityCenter to log sync check as activity

- [ ] Task 7: Frontend - i18n Keys (AC: All)
  - [ ] 7.1: Add all user-facing strings to `en.json` and `fr.json` under `macContacts.changes.*` namespace
  - [ ] 7.2: Keys needed: `changes.detected`, `changes.notification`, `changes.accept`, `changes.ignore`, `changes.acceptAll`, `changes.ignoreAll`, `changes.fieldChanged`, `changes.companyChanged`, `changes.oldValue`, `changes.newValue`, `changes.noChanges`, `changes.reviewTitle`, `changes.applied`, `changes.companyTransition`

- [ ] Task 8: Testing (AC: All)
  - [ ] 8.1: Unit test `MacContactsChangeDetector` - hash computation determinism, diff generation accuracy, company change detection
  - [ ] 8.2: Unit test `ChangeQueueRepository` - CRUD operations with real in-memory SQLite
  - [ ] 8.3: Unit test IPC handlers - validate schema, mock service calls
  - [ ] 8.4: Unit test `applyCompanyChange` - verify old works_at ended, new company created/found, new works_at created with dates
  - [ ] 8.5: Unit test `applyFieldChange` - verify entity updated, email/phone entities handled
  - [ ] 8.6: Component test `ChangeReviewCard` - renders field diffs, accept/ignore buttons work
  - [ ] 8.7: Component test `CompanyChangeHighlight` - renders company transition correctly
  - [ ] 8.8: Unit test `useMacContactsChanges` hook - IPC calls, state management
  - [ ] 8.9: Add i18n keys to `tests/setup/vitest.setup.ts`

## Dev Notes

### Architecture Decision: CNChangeHistoryFetchRequest (Updated 2026-03-06 per Spike)

**IMPORTANT: The spike established that CNChangeHistoryFetchRequest via the Swift ContactsHelper is the correct approach for change detection, replacing the hash-based approach.**

**Why CNChangeHistoryFetchRequest instead of hash comparison:**

- Native macOS API (macOS 12+) that provides incremental sync with add/update/delete events
- Token-based: opaque `Data` blob persisted between syncs, no need to compute hashes
- Returns actual `CNChangeHistoryEvent` objects with full contact data
- Much more efficient for large contact books (no need to re-fetch and hash everything)
- **Known issue**: `currentHistoryToken` may return `nil` — workaround is to `enumerateContacts()` first to force initialization (validated by spike)

**The Swift ContactsHelper `getChanges` RPC method handles this:**

- Input: `{ token: null }` for full sync, or `{ token: "<base64>" }` for incremental
- Output: `{ token: "<base64>", full_sync: bool, changes: [...], contacts: [...] }`
- Token stored in `apple_sync_state.change_token` column (already exists)

**Fallback**: If `CNChangeHistoryFetchRequest` fails (token expired, API unavailable), fall back to full re-sync with field-level diff using `apple_sync_state.metadata` snapshots. The hash-based approach below can serve as this fallback.

**Hash computation algorithm:**

```typescript
function computeContactHash(contact: MacContact): string {
  // Normalize and sort all fields for deterministic hash
  const normalized = {
    given_name: (contact.givenName || '').trim().toLowerCase(),
    family_name: (contact.familyName || '').trim().toLowerCase(),
    organization_name: (contact.organizationName || '').trim().toLowerCase(),
    job_title: (contact.jobTitle || '').trim().toLowerCase(),
    emails: (contact.emailAddresses || [])
      .map((e) => e.value.trim().toLowerCase())
      .sort(),
    phones: (contact.phoneNumbers || [])
      .map((p) => p.value.replace(/\D/g, ''))
      .sort(),
  };
  const json = JSON.stringify(normalized);
  // Use Node.js crypto (main process only)
  return require('crypto').createHash('sha256').update(json).digest('hex');
}
```

### Existing Infrastructure to Reuse (DO NOT Reinvent)

| Component                                     | Location                                                   | What It Provides                                                                                                             |
| --------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `MacContactsBridge` (Swift, PRODUCTION)       | `src/electron/services/MacContactsBridge.ts`               | `list()`, `getById()`, `getChanges()` — uses Swift ContactsHelper via JSON-RPC                                               |
| `MacContactsBridge` (AppleScript, DEPRECATED) | `src/electron/native/MacContactsBridge.ts`                 | Legacy — do NOT use for new development                                                                                      |
| `AppleContactsSyncService`                    | `src/services/kg/integrations/AppleContactsSyncService.ts` | `detectChanges()` method (enhance, don't replace), `importContacts()`, field mapping, batch ops                              |
| `AppleSyncStateRepository`                    | `src/repositories/AppleSyncStateRepository.ts`             | `findByAppleId()`, `findAll()`, `save()`, `updateStatus()`, `getStats()`                                                     |
| `apple_sync_state` table                      | Migration exists                                           | Columns: `id, contact_id, apple_identifier, change_token, last_synced, sync_status, sync_direction, conflict_data, metadata` |
| `SyncState` type                              | `src/types/sync.ts`                                        | Full type definitions for sync state, conflict data, metadata                                                                |
| Zod schemas                                   | `src/validation/sync-schemas.ts`                           | `SyncStateSchema`, `ConflictDataSchema`, `SyncMetadataSchema`, `AppleIdentifierSchema`                                       |
| IPC handlers                                  | `src/electron/handlers/migrated/macContactHandlers.ts`     | Existing: `macContacts:getStatus`, `macContacts:import`, `macContacts:sync`, etc. Add new handlers here                      |
| IPCHandlerFactory                             | `src/electron/handlers/ipcHandlerFactory.ts`               | Factory pattern for registering handlers with Zod validation and rate limiting                                               |

### Company Change Handling Pattern

Follow the existing employment history pattern from Story 1.8:

```typescript
// 1. End old works_at relationship
const oldRelations = await relationshipService.getRelations(contactId, {
  relation_type: 'works_at',
  is_current: true,
});
for (const rel of oldRelations) {
  await relationshipService.updateRelation(rel.id, {
    is_current: false,
    end_date: new Date().toISOString().split('T')[0],
  });
}

// 2. Find or create new company
let company = await entityService.findByName('Company', newCompanyName);
if (!company) {
  company = await entityService.createEntity('Company', {
    name: newCompanyName,
  });
}

// 3. Create new works_at relationship
await relationshipService.createRelation(contactId, company.id, 'works_at', {
  is_current: true,
  start_date: new Date().toISOString().split('T')[0],
  job_title: newJobTitle || undefined,
});
```

### IPC Handler Registration Pattern

Add new handlers in `registerSyncHandlers` or create a new `registerChangeDetectionHandlers` function in `macContactHandlers.ts`:

```typescript
factory.register({
  channel: 'macContacts:detectChanges',
  schema: schemas.macContacts.detectChanges,
  rateLimit: { maxRequests: 5, windowMs: 60000 },
  handler: async () => {
    // ... implementation
  },
});
```

### Naming Conventions

- **Backend (services, repositories, DB):** `snake_case` - `change_token`, `field_diffs`, `sync_state_id`, `detected_at`
- **Frontend (components, hooks):** `camelCase` - `changeToken`, `fieldDiffs`, `syncStateId`, `detectedAt`
- **Transformer:** Convert at IPC boundary in handlers

### Key Types to Create

```typescript
// src/types/sync.ts - Add these

/** Snapshot of contact fields for diff comparison */
interface ContactSnapshot {
  given_name: string;
  family_name: string;
  organization_name: string;
  job_title: string;
  emails: string[];
  phones: string[];
}

/** Single field difference */
interface FieldDiff {
  field_name: string;
  old_value: string | string[] | null;
  new_value: string | string[] | null;
  is_company_change: boolean;
}

/** Detected change for a contact */
interface DetectedChange {
  id: string;
  sync_state_id: string;
  contact_id: string;
  contact_name: string;
  change_type: 'field_update' | 'company_change' | 'new_fields' | 'deleted';
  field_diffs: FieldDiff[];
  status: 'pending' | 'accepted' | 'ignored' | 'applied';
  detected_at: Date;
  resolved_at?: Date;
}
```

### Migration for `detected_changes` Table

```typescript
// src/database/migrations/YYYYMMDDHHMMSS-create-detected-changes-table.ts
export async function up(db: Database.Database): Promise<void> {
  db.exec(`
    CREATE TABLE IF NOT EXISTS detected_changes (
      id TEXT PRIMARY KEY,
      sync_state_id TEXT NOT NULL,
      contact_id TEXT,
      change_type TEXT NOT NULL CHECK(change_type IN ('field_update','company_change','new_fields','deleted')),
      field_diffs TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','ignored','applied')),
      detected_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      resolved_at DATETIME,
      FOREIGN KEY (sync_state_id) REFERENCES apple_sync_state(id) ON DELETE CASCADE,
      FOREIGN KEY (contact_id) REFERENCES entities(id) ON DELETE CASCADE
    )
  `);

  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_detected_changes_status ON detected_changes(status)`
  );
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_detected_changes_contact ON detected_changes(contact_id)`
  );
}

export async function down(db: Database.Database): Promise<void> {
  db.exec(`DROP TABLE IF EXISTS detected_changes`);
}
```

### Testing Standards

- Use real in-memory SQLite for repository tests (`vi.unmock('better-sqlite3'); vi.unmock('better-sqlite3-multiple-ciphers');`)
- Mock `MacContactsBridge` in service tests (AppleScript not available in CI)
- Mock IPC calls in hook tests
- Add all new i18n keys to `tests/setup/vitest.setup.ts`
- Logger mock must include ALL methods: `info, error, warn, debug`

### Audit Trail Integration

Use existing `AuditLogService` pattern:

```typescript
await auditLogService.log({
  action: 'sync_change_applied',
  entity_type: 'Contact',
  entity_id: contactId,
  details: {
    source: 'mac_contacts',
    change_type: change.change_type,
    fields_changed: change.field_diffs.map((d) => d.field_name),
    old_values: Object.fromEntries(
      change.field_diffs.map((d) => [d.field_name, d.old_value])
    ),
    new_values: Object.fromEntries(
      change.field_diffs.map((d) => [d.field_name, d.new_value])
    ),
  },
});
```

### Project Structure Notes

- All new backend services go in `src/services/kg/integrations/` (alongside existing `AppleContactsSyncService.ts`)
- All new frontend components go in `src/renderer/src/components/MacContacts/` (per architecture spec)
- New hook goes in `src/renderer/src/hooks/useMacContactsChanges.ts`
- IPC handler additions go in existing `src/electron/handlers/migrated/macContactHandlers.ts`
- New repository goes in `src/repositories/ChangeQueueRepository.ts`
- Migration file naming: `YYYYMMDDHHMMSS-create-detected-changes-table.ts` in `src/database/migrations/`

### Dependencies

- **Story 9.1 (Import from Mac Contacts):** Must exist first. This story assumes contacts have already been imported and `apple_sync_state` records exist with `change_token` hashes and `metadata.field_snapshot` data. If 9.1 does not store snapshots yet, Task 1.5 must also retroactively populate snapshots for existing sync states.

### NFR Compliance

- **NFR-P1 (Performance):** Batch processing in groups of 50 to avoid memory spikes
- **NFR-R2 (Reliability):** Change detection failure does not prevent app use; errors are logged and surfaced to user
- **Privacy:** All processing is local; no contact data leaves the device
- **Accessibility:** Change review UI must include `DialogDescription`, proper `aria-labels` on accept/ignore buttons, keyboard navigable

### References

- [Source: _bmad-output/planning-artifacts/epics.md#Story 9.2]
- [Source: _bmad-output/planning-artifacts/architecture.md#Mac Contacts Integration]
- [Source: src/electron/native/MacContactsBridge.ts]
- [Source: src/services/kg/integrations/AppleContactsSyncService.ts]
- [Source: src/repositories/AppleSyncStateRepository.ts]
- [Source: src/electron/handlers/migrated/macContactHandlers.ts]
- [Source: src/types/sync.ts]
- [Source: src/validation/sync-schemas.ts]
- [Source: _bmad-output/planning-artifacts/ux-design-specification.md#Data Provenance]
- [FR47-50: Mac Contacts sync]

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (claude-opus-4-6)

### Completion Notes List

- Hash-based change detection using SHA-256 over normalized contact fields stored in `apple_sync_state.change_token`
- Field snapshots stored in `apple_sync_state.metadata` JSON for side-by-side diff display
- Company changes follow employment history pattern (Story 1.8): end old `works_at`, create new company if needed, create new `works_at` with dates
- New `detected_changes` table for change queue persistence (separate from `apple_sync_state` which is for sync tracking)
- Extends existing `macContactHandlers.ts` with 6 new IPC channels
- All audit logging via existing `AuditLogService`
- Depends on Story 9.1 having populated sync state records with hashes and snapshots

### File List

_To be filled during implementation_
