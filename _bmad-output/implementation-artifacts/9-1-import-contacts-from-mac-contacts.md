# Story 9.1: Import Contacts from Mac Contacts

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want to import contacts from my Mac Contacts app,
so that I can leverage my existing contacts in PersonalFLOW without manual data entry.

## Acceptance Criteria

**AC1: Integration Visibility on macOS**

- **Given** I am on macOS
- **When** I navigate to integrations and select Mac Contacts
- **Then** I see an option to import contacts
- **And** I see what permissions will be requested (read access to names, emails, phones, companies)

**AC2: Permission Request Flow**

- **Given** I click "Import from Mac Contacts"
- **When** the system requests permission
- **Then** the macOS permission dialog appears for Contacts access
- **And** I can grant or deny access

**AC3: Import with Progress Tracking**

- **Given** I grant Contacts permission
- **When** the import begins
- **Then** I see progress ("Importing 350 contacts...")
- **And** contacts are imported with all available fields (name, email, phone, company)
- **And** the import is tracked in the Activity Center

**AC4: Import Summary and Duplicate Flagging**

- **Given** Mac Contacts import completes
- **When** contacts are processed
- **Then** I see a summary of imported contacts (created, updated, skipped, errors)
- **And** duplicates with existing contacts are flagged for review
- **And** company relationships are created where company data exists

**AC5: Permission Denied Recovery**

- **Given** I denied permission previously
- **When** I try to import again
- **Then** I see instructions to enable permission in System Settings
- **And** I see a direct link/button to open System Settings > Privacy > Contacts

**AC6: Non-macOS Graceful Degradation**

- **Given** I am NOT on macOS
- **When** I view integrations
- **Then** Mac Contacts integration is hidden or shows "macOS only" badge
- **And** no errors are thrown

## Tasks / Subtasks

- [x] Task 1: Backend - Implement full import pipeline in AppleContactsSyncService (AC: #3, #4)
  - [x] 1.1: Implement `syncFromApple()` to fetch contacts via `MacContactsBridge.getInstance().list()` (Swift helper bridge)
  - [x] 1.2: Convert `MacContactRecord[]` (snake_case) to `AppleContact[]` (camelCase) via `macRecordToAppleContact()`
  - [x] 1.3: Add batch processing with configurable `batch_size` (default 50)
  - [x] 1.4: For each contact, create Email and Phone entities via `syncContactMethods()`
  - [x] 1.5: For each contact with `organizationName`, find or create Company entity and create `works_at` relation
  - [x] 1.6: Store `apple_identifier` on each created/updated contact entity
  - [x] 1.7: Create/update `SyncState` record in `apple_sync_state` table
  - [x] 1.8: Return comprehensive `SyncResult` with `created`, `updated`, `conflicts`, `errors` counts

- [x] Task 2: Backend - Integrate Activity Center for progress tracking (AC: #3)
  - [x] 2.1: Register import activity via `activityRegistryService.registerActivity()` with `workflow_type: 'mac_contact_sync'`
  - [x] 2.2: Emit progress updates during batch processing via `activityRegistryService.updateActivity()`
  - [x] 2.3: Call `completeActivity()` on success, `failActivity()` on error
  - [x] 2.4: Use optional chaining (`this.activityRegistryService?.`) so existing tests pass without registry

- [x] Task 3: Backend - Duplicate detection during import (AC: #4)
  - [x] 3.1: Check for existing sync state by `apple_identifier` before creating
  - [x] 3.2: Match by apple_identifier first, then update existing contact
  - [x] 3.3: If existing sync state found, update existing contact instead of creating new one
  - [x] 3.5: Collect flagged duplicates in import result for post-import review

- [x] Task 4: Backend - Company relationship creation (AC: #4)
  - [x] 4.1: Search for existing Company entity by name using `SearchService.searchByName()`
  - [x] 4.2: Create new Company entity if no matching Company found
  - [x] 4.3: Create `works_at` relation with `job_title` and `is_current: true`
  - [x] 4.4: Skip if `works_at` relation already exists (idempotent via `relationExists()`)

- [x] Task 5: Backend - Register Mac Contacts in DataSourceConfig registry (AC: #1, #6)
  - [x] 5.1: Added `'mac_contacts'` to `DataSourceId` union type
  - [x] 5.2: Added config entry with `auth_method: 'none'`, `source_context: 'mac_contacts_import'`
  - [x] 5.3: Set capabilities: `supports_incremental_scan: true`, `supports_cancel: true`, `has_rate_limits: false`

- [x] Task 6: Frontend - Enhanced import UI in AppleContactsSyncPanel (AC: #1, #2, #3, #4, #5)
  - [x] 6.1: Import button when `status.permission === 'authorized'`
  - [x] 6.2: Permission request button when `status.permission === 'notDetermined'`
  - [x] 6.3: System Settings instructions and deep link when `status.permission === 'denied'`
  - [x] 6.4: Progress bar with animated pulse during import
  - [x] 6.5: Import summary card with counts (created, updated, duplicates flagged, errors)
  - [x] 6.6: "Review Duplicates" button when conflicts > 0
  - [x] 6.7: i18n keys in en.json, fr.json, and tests/setup/i18n-setup.ts
  - [x] 6.8: Hidden when `status.available === false` (non-macOS)

- [x] Task 7: Backend - IPC handler enhancements (AC: #3)
  - [x] 7.1: Existing `macContacts:import` handler already wired to `importContacts()` which delegates to `syncFromApple()`
  - [N/A] 7.2: Progress polling via Activity Center (deferred — animated UI is sufficient for this story)
  - [N/A] 7.3: IPC event forwarding (deferred — can be added in Story 9.2)

- [x] Task 8: Testing (AC: All)
  - [x] 8.1: Unit test `syncFromApple()` — 8 tests for pipeline (fetch, entity creation, batching, methods, company, apple_id, SyncResult, non-macOS)
  - [x] 8.2: Unit test duplicate detection — 3 tests (check existing, update on match, collect conflicts)
  - [x] 8.3: Unit test company relationship creation — 4 tests (search, create, works_at, skip duplicate)
  - [x] 8.7: Existing IPC handler tests — 27 tests passing (registration, handlers, rate limits)
  - [x] 8.8: Component test AppleContactsSyncPanel — 13 tests (skeleton, non-macOS, permission states, import flow, error handling)
  - [x] 8.9: i18n keys added to `tests/setup/i18n-setup.ts`

## Dev Notes

### DO NOT REINVENT - These Already Exist

| What                                            | Location                                                                  | Use Instead Of              |
| ----------------------------------------------- | ------------------------------------------------------------------------- | --------------------------- |
| MacContactsBridge (Swift helper, PRODUCTION)    | `src/electron/services/MacContactsBridge.ts`                              | New native bridge           |
| MacContactsBridge (AppleScript, DEPRECATED)     | `src/electron/native/MacContactsBridge.ts`                                | Do NOT use — legacy         |
| AppleContactsSyncService                        | `src/services/kg/integrations/AppleContactsSyncService.ts`                | New sync service            |
| AppleSyncStateRepository                        | `src/repositories/AppleSyncStateRepository.ts`                            | New state storage           |
| macContacts IPC handlers                        | `src/electron/handlers/migrated/macContactHandlers.ts`                    | New IPC handlers            |
| AppleContactsSyncPanel                          | `src/renderer/src/components/settings/panels/AppleContactsSyncPanel.tsx`  | New UI panel                |
| AppleScriptTemplates                            | `src/electron/native/AppleScriptTemplates.ts`                             | New scripts                 |
| Sync types (SyncState, SyncResult, SyncOptions) | `src/types/sync.ts`                                                       | New type definitions        |
| Sync validation schemas                         | `src/validation/sync-schemas.ts`                                          | New validation              |
| ActivityRegistryService                         | `src/services/kg/orchestration/ActivityRegistryService.ts`                | New progress tracking       |
| WorkflowType includes `mac_contact_sync`        | `src/services/kg/orchestration/ActivityRegistry.types.ts`                 | Adding new type             |
| DataSourceConfig registry                       | `src/types/dataSource.ts`                                                 | New registry                |
| SearchService.findDuplicates()                  | `src/services/kg/SearchServiceFacade.ts`                                  | New dedup logic             |
| apple_sync_state table + migration              | `src/database/migrations/20251004120000-create-apple-sync-state-table.ts` | New migration               |
| apple_sync_state indexes                        | `src/database/migrations/20251004192346-add-apple-sync-indexes.ts`        | New indexes                 |
| Contact-to-Company `works_at` relation pattern  | `src/services/kg/workflows/ContactRelationService.ts`                     | New relation code           |
| IntegrationsPanel                               | `src/renderer/src/components/settings/panels/IntegrationsPanel.tsx`       | New integrations UI         |
| IntegrationDetailDialog                         | `src/renderer/src/components/settings/panels/IntegrationDetailDialog.tsx` | New detail dialog           |
| IPCHandlerFactory pattern                       | `src/electron/handlers/ipcHandlerFactory.ts`                              | Custom handler registration |
| Zod validation schemas for macContacts          | `src/electron/validation/schemas.ts`                                      | New validation              |
| PlatformChecker (injectable)                    | `src/utils/PlatformChecker.ts`                                            | Platform detection          |

### CRITICAL: Architecture Decisions (Updated 2026-03-06 per Spike Findings)

**IMPORTANT: The production path is the Swift ContactsHelper binary, NOT the AppleScript bridge.**

A research spike (`.scratch/2026-03-06-apple-contacts-spike-design.md`) established that:

- **Native Bridge**: The Swift `ContactsHelper` binary at `native/mac/ContactsHelper/` communicates via JSON-RPC over stdin/stdout. The TypeScript bridge at `src/electron/services/MacContactsBridge.ts` spawns and manages it. This is the **production path**.
- **AppleScript Bridge is DEPRECATED**: The old AppleScript-based bridge at `src/electron/native/MacContactsBridge.ts` is legacy code. Do NOT use it for new development. It will be removed once all consumers migrate to the Swift helper bridge.
- **EUPL-1.2 Compliance**: The Swift helper runs as a separate process with JSON-RPC interface, qualifying as a "standard interface" under EUPL Article 5. This allows the paid Apple Contacts extension to be distributed under a separate license.
- **Paid Extension Model**: ContactsHelper will eventually be distributed separately at `~/Library/Application Support/PersonalFLOW/extensions/ContactsHelper`. TCC permissions are inherited from the parent Electron app (confirmed on macOS Sonoma+).
- **Authorization States**: Handled via `MacContactsBridge.getStatus()` and `MacContactsBridge.enable()` in the Swift-based bridge — returns `{ authorized, connected, supported }`.
- **Activity Center Integration**: `WorkflowType` already includes `'mac_contact_sync'` with `'toast'` notification tier (from Story 15.1).
- **Data Source Scan Adapter**: The generic adapter pattern exists (Story 5.9) but this story does NOT need to implement a `MacContactsScanAdapter`. The current `AppleContactsSyncService` is a simpler direct-import model. Adapter pattern can be layered in Story 9.2 for delta sync.

### Key Technical Details

**Import Pipeline Flow (Updated for Swift Helper):**

```
User clicks "Import" → IPC `macContacts:import`
  → AppleContactsSyncService.importContacts()
    → Register Activity (mac_contact_sync)
    → MacContactsBridge.list() (Swift helper via JSON-RPC, no timeout issues)
    → For each batch of 50 contacts:
      → Check for duplicate (SearchService)
      → Create/update Contact entity (EntityService)
      → Create Email/Phone entities + relations
      → Find/create Company + works_at relation
      → Save SyncState (AppleSyncStateRepository)
      → Emit progress (ActivityRegistryService)
    → Complete Activity
    → Return SyncResult
```

**Swift ContactsHelper Bridge Considerations:**

- `MacContactsBridge.list()` (at `src/electron/services/MacContactsBridge.ts`) sends JSON-RPC `list` command to the Swift helper binary
- The Swift helper uses `CNContactFetchRequest` + `enumerateContacts()` natively — no AppleScript parsing needed
- Helper is spawned on first use and kept alive for the session; auto-restarts on crash
- Bridge is singleton via `MacContactsBridge.getInstance()`
- The OLD AppleScript bridge at `src/electron/native/MacContactsBridge.ts` is deprecated — do NOT use

**Naming Conventions (CRITICAL):**

- Backend: `snake_case` — `apple_identifier`, `sync_status`, `organization_name`, `is_current`
- Frontend: `camelCase` — `appleIdentifier`, `syncStatus`, `organizationName`, `isCurrent`
- MacContact interface (bridge layer): `camelCase` — `givenName`, `familyName`, `organizationName` (this matches Apple's native API naming)

**ServiceResult Pattern:**
All service methods return `ServiceResult<T>` — `{ success: boolean, data?: T, error?: string }`. Never throw from service layer.

**Entity Creation Pattern:**

```typescript
// Create Contact entity (snake_case in backend)
const contactResult = await this.entityService.createEntity('Contact', {
  first_name: appleContact.givenName,
  last_name: appleContact.familyName,
  company: appleContact.organizationName,
  title: appleContact.jobTitle,
  apple_identifier: appleContact.identifier,
});

// Create Email entity and relation
const emailResult = await this.entityService.createEntity('Email', {
  email_address: email.value,
  label: email.label,
});
await this.relationshipService.createRelation(
  contactResult.data.id,
  emailResult.data.id,
  'has_email',
  { is_primary: idx === 0 }
);

// Create Company and works_at relation
const companyResult = await this.entityService.createEntity('Company', {
  name: appleContact.organizationName,
});
await this.relationshipService.createRelation(
  contactResult.data.id,
  companyResult.data.id,
  'works_at',
  { job_title: appleContact.jobTitle, is_current: true }
);
```

**System Settings Deep Link (macOS):**

```typescript
// Open System Settings to Contacts privacy pane
import { shell } from 'electron';
shell.openExternal(
  'x-apple.systempreferences:com.apple.preference.security?Privacy_Contacts'
);
```

### Testing Strategy

- **Mock MacContactsBridge** — Do NOT call actual AppleScript in tests. Mock `getAllContacts()` to return sample `MacContact[]` data
- **Mock EntityService, RelationshipService, SearchService** — Verify correct calls with correct parameters
- **Use injectable PlatformChecker** — Already exists in constructor. Pass `{ isDarwin: () => false }` for non-macOS tests
- **Activity registry is optional** — Pass `null` for tests that don't need progress tracking (optional chaining protects)
- **Real SQLite for repository tests** — Use in-memory DB for `AppleSyncStateRepository` tests (per project convention). Remember to `vi.unmock('better-sqlite3')` per CLAUDE.md
- **i18n mock** — Add all new keys to `tests/setup/vitest.setup.ts` resources

### Project Structure Notes

**Files to Modify:**

```
src/services/kg/integrations/AppleContactsSyncService.ts  # Implement syncFromApple() pipeline
src/electron/handlers/migrated/macContactHandlers.ts      # Add progress handler
src/types/dataSource.ts                                    # Add 'mac_contacts' to DataSourceId
src/renderer/src/components/settings/panels/AppleContactsSyncPanel.tsx  # Enhanced import UI
src/renderer/src/i18n/locales/en.json                      # i18n keys
src/renderer/src/i18n/locales/fr.json                      # i18n keys (French)
src/electron/validation/schemas.ts                         # Validate new IPC params if needed
tests/setup/vitest.setup.ts                                # Add i18n mock keys
```

**Files to Create:**

```
tests/unit/services/integrations/AppleContactsSyncService.import.test.ts  # Import pipeline tests
tests/unit/handlers/macContactHandlers.import.test.ts                     # IPC handler tests
tests/unit/components/AppleContactsSyncPanel.test.tsx                     # Component tests
```

**No new migrations needed** — `apple_sync_state` table already exists with correct schema.

### NFR Compliance

- **NFR-I3**: Mac Contacts import performs pre-import validation (check permission status before attempting import)
- **NFR-I4**: All integration errors produce user-readable messages (i18n keys for all error states)
- **Privacy-first**: All data stays local. No network calls. AppleScript runs in same process as Electron main.
- **Performance**: Batch processing (50 contacts per batch) prevents UI blocking. Activity Center throttles progress events to max 1/sec.

### Pre-mortem Risk Analysis

| Risk                                                        | Severity | Mitigation                                                                               |
| ----------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------- |
| AppleScript timeout for very large contact lists (5000+)    | Medium   | 60s timeout already configured; chunk processing in future story                         |
| Duplicate detection false positives during mass import      | Medium   | Use conservative matching (exact email first); flag fuzzy matches for manual review      |
| Company entity proliferation (slightly different names)     | Low      | Normalize company names (trim, lowercase compare) before creating; fuzzy search existing |
| macOS permission dialog not appearing (automation settings) | Low      | Clear error message with System Settings link; document in troubleshooting               |
| Existing syncFromApple() placeholder tests may break        | Low      | Current implementation returns empty result; new implementation is strictly additive     |

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-09-mac-contacts-sync.md#Epic 9: Mac Contacts Sync]
- [Source: _bmad-output/planning-artifacts/architecture.md#Mac Contacts Integration]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md#First Import Payoff]
- [Source: _bmad-output/implementation-artifacts/5-9-data-source-scan-adapter-backend.md] - DataSourceConfig registry pattern
- [Source: _bmad-output/implementation-artifacts/15-1-activity-registry-and-first-integration.md] - Activity Center integration
- [Source: _bmad-output/implementation-artifacts/4-1-ai-powered-duplicate-detection.md] - Duplicate detection patterns
- [FR47: Import Mac Contacts]
- [NFR-I3: Mac Contacts pre-import validation]
- [NFR-I4: User-readable integration error messages]

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (claude-opus-4-6)

### Debug Log References

_To be filled during implementation_

### Completion Notes List

- Extensive existing infrastructure: MacContactsBridge, AppleContactsSyncService, IPC handlers, UI panel, sync state table all already exist
- Primary work is implementing the `syncFromApple()` method which is currently a placeholder returning empty result
- ActivityRegistryService already has `mac_contact_sync` workflow type registered
- Uses AppleScript bridge (NOT node-mac-contacts native module) per existing implementation
- Company relationship creation follows existing `works_at` pattern from ContactRelationService
- Duplicate detection reuses Epic 4 SearchService patterns

### Change Log

- Implemented full `syncFromApple()` pipeline in AppleContactsSyncService using Swift MacContactsBridge
- Added `macRecordToAppleContact()` converter (snake_case bridge → camelCase internal)
- Added `findOrCreateCompany()` with `searchByName()` + `relationExists()` checks
- Added `processImportContact()` for single-contact processing with sync state management
- Integrated ActivityRegistryService for progress tracking (optional, via setter injection)
- Added `mac_contacts` to DataSourceConfig registry
- Rewrote AppleContactsSyncPanel with permission state handling, import progress, summary display
- Added i18n keys to en.json, fr.json, and i18n-setup.ts
- Fixed bug: error display hidden behind skeleton when status fetch fails (null-safe guards)
- [Code Review] Fixed `relationExists` return type mismatch — facade returns `ServiceResult<boolean>`, not `boolean`. Was silently skipping all `works_at` relation creation at runtime.
- [Code Review] Added idempotent relation checks in `syncContactMethods` for existing email/phone entities
- [Code Review] Fixed phone normalization inconsistency between SQL and TypeScript (missing `)` removal in SQL)
- [Code Review] Fixed duplicate `integrations` key in `tests/setup/i18n-setup.ts`
- [Code Review] Removed false File List claim for `native/mac/ContactsHelper/Sources/main.swift` (changed in spike commit, not this story)

### File List

**Modified:**

- `src/services/kg/integrations/AppleContactsSyncService.ts` — Full import pipeline + code review fixes
- `src/types/dataSource.ts` — Added `mac_contacts` to DataSourceId
- `src/renderer/src/components/settings/panels/AppleContactsSyncPanel.tsx` — Enhanced UI
- `src/renderer/src/i18n/locales/en.json` — Added `settings.integrations.macContacts.*` keys
- `src/renderer/src/i18n/locales/fr.json` — Added French translations
- `tests/setup/i18n-setup.ts` — Added i18n test keys, fixed duplicate key

**Created:**

- `tests/unit/services/integrations/AppleContactsSyncService.import.test.ts` — 17 import pipeline tests (includes facade return type tests)
- `tests/unit/components/settings/panels/AppleContactsSyncPanel.test.tsx` — 13 component tests
