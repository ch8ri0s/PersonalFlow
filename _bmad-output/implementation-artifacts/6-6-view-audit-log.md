# Story 6.6: View Audit Log

Status: ready-for-dev

## Story

As a user,
I want to see a log of all data flow events,
So that I can verify what data has been accessed and processed.

## Acceptance Criteria

1. **Given** I am in the privacy/audit section **When** I open the audit log **Then** I see a chronological list of data events **And** events include: imports, exports, syncs, AI processing, consent changes

2. **Given** I view an audit log entry **When** I look at the details **Then** I see timestamp, event type, and description **And** I see what integration or feature triggered the event

3. **Given** I want to filter the audit log **When** I use filter options **Then** I can filter by event type, date range, or integration

4. **Given** AI processing occurred **When** I view the audit log **Then** I see "Processed locally" indicator for AI operations **And** I see what data was analyzed (e.g., "Analyzed 50 contacts for duplicates")

5. **Given** the audit log grows over time **When** I view the log **Then** older entries are retained for at least 90 days **And** I can export the audit log for compliance purposes

## Tasks / Subtasks

- [ ] Task 1: Create AuditLogService backend (AC: #1, #2, #4, #5)
  - [ ] 1.1: Create `src/services/kg/privacy/AuditLogService.ts`
  - [ ] 1.2: Implement `logEvent(eventType, description, metadata)` storing AuditLog entities in KG
  - [ ] 1.3: Define event types enum: `import`, `export`, `sync`, `ai_processing`, `consent_change`, `data_access`
  - [ ] 1.4: Implement `getAuditLog(filters)` with pagination support
  - [ ] 1.5: Implement `exportAuditLog(format, dateRange)` for CSV/JSON export
  - [ ] 1.6: Implement retention policy: auto-cleanup entries older than 90 days
  - [ ] 1.7: Add "processed_locally" flag for AI operations metadata

- [ ] Task 2: Instrument existing services with audit logging (AC: #1, #4)
  - [ ] 2.1: Add audit log calls to BulkImportService for import events
  - [ ] 2.2: Add audit log calls to GmailService for sync events
  - [ ] 2.3: Add audit log calls to ConsentService for consent change events
  - [ ] 2.4: Add audit log calls to IntelligenceService for AI processing events
  - [ ] 2.5: Add audit log calls to export operations (Story 6.7 dependency)

- [ ] Task 3: Create audit log IPC handlers (AC: #1, #3, #5)
  - [ ] 3.1: Add `privacy:getAuditLog` handler with filter and pagination params
  - [ ] 3.2: Add `privacy:exportAuditLog` handler for compliance export
  - [ ] 3.3: Add Zod validation schemas for filter parameters
  - [ ] 3.4: Register handlers in privacyHandlers.ts

- [ ] Task 4: Create AuditLog UI page (AC: #1, #2, #3, #4)
  - [ ] 4.1: Create `src/renderer/src/components/settings/privacy/AuditLogView.tsx`
  - [ ] 4.2: Render chronological list with event type icons, timestamps, descriptions
  - [ ] 4.3: Add expandable row detail showing integration source and metadata
  - [ ] 4.4: Show "Processed locally" badge for AI operations
  - [ ] 4.5: Add filter bar: event type dropdown, date range picker, integration filter
  - [ ] 4.6: Add pagination controls for large logs
  - [ ] 4.7: Add "Export Audit Log" button with format selection (CSV/JSON)
  - [ ] 4.8: Add i18n keys for all labels, event types, and descriptions

- [ ] Task 5: Create useAuditLog hook (AC: #1, #3)
  - [ ] 5.1: Create `src/renderer/src/hooks/privacy/useAuditLog.ts`
  - [ ] 5.2: Manage filter state, pagination, and data fetching
  - [ ] 5.3: Expose loading/error states and export action

- [ ] Task 6: Test coverage (AC: All)
  - [ ] 6.1: Unit tests for AuditLogService (logEvent, getAuditLog, exportAuditLog)
  - [ ] 6.2: Unit tests for retention policy (cleanup entries > 90 days)
  - [ ] 6.3: Unit tests for IPC handlers with filter validation
  - [ ] 6.4: Component tests for AuditLogView rendering and filtering
  - [ ] 6.5: Integration test for audit event creation through service instrumentation

## Dev Notes

### DO NOT REINVENT - These Already Exist

| What | Location | Use Instead Of |
|------|----------|----------------|
| EntityService (KG storage) | `src/services/kg/EntityServiceFacade.ts` | Custom audit storage |
| ConsentService (audit prep) | `src/services/kg/privacy/ConsentService.ts` | Consent already creates audit-like entities |
| Privacy handlers | `src/electron/handlers/migrated/privacyHandlers.ts` | New handler file |
| Settings page tabs | `src/renderer/src/pages/settings/SettingsTabs.tsx` | New settings page |
| CSV utilities | `src/utils/csvUtils.ts` | New CSV export logic |
| Handler factory | `src/electron/handlers/IpcHandlerFactory.ts` | Custom handler registration |
| SearchService (filtering) | `src/services/kg/SearchService.ts` | Custom query logic |

### Architecture Compliance

- AuditLog entries stored as KG entities (type: `AuditLog`) with observations for metadata
- Properties: `event_type`, `description`, `integration`, `processed_locally`, `metadata_json`
- ConsentService from Story 6.4 already creates audit-like entries - ensure compatibility
- Use EntityService for CRUD, SearchService for filtered queries
- Retention policy runs on app startup and periodically (e.g., daily)
- Export uses existing `csvUtils.ts` for CSV format
- Backend uses `snake_case` (event_type, processed_locally); Frontend uses `camelCase` (eventType, processedLocally)
- Pagination: use offset/limit pattern consistent with other list endpoints

### References

- [Source: _bmad-output/planning-artifacts/architecture.md#Privacy] - Audit log for data flow transparency
- [Source: _bmad-output/planning-artifacts/epics.md#Story-6.6] - Acceptance criteria
- [Source: Story 6.4] - ConsentService already creates consent change audit entries

## Dev Agent Record

### Agent Model Used

{{agent_model_name_version}}

### Debug Log References

### Completion Notes List

### File List
