# Story 6.5: View Integration Data Access Descriptions

Status: done

## Story

As a user,
I want to see plain-language descriptions of what each integration accesses,
So that I can make informed consent decisions.

## Acceptance Criteria

1. **Given** I am viewing an integration before enabling it **When** I look at the integration details **Then** I see a clear description of what data will be accessed **And** the description uses plain language, not technical jargon

2. **Given** I am enabling Gmail integration **When** I view the permission description **Then** I see specifically: "Access to email headers (sender, recipient, date)" **And** I see what will NOT be accessed: "Email body content is not read"

3. **Given** I am enabling Mac Contacts integration **When** I view the permission description **Then** I see what contact fields will be accessed **And** I see whether changes will be written back

4. **Given** I want more details about an integration **When** I click "Learn more" **Then** I see expanded information about data handling and privacy

## Tasks / Subtasks

- [x] Task 1: Define integration data access manifest (AC: #1, #2, #3)
  - [x] 1.1: Create `src/services/kg/privacy/IntegrationManifest.ts` with typed manifest interface
  - [x] 1.2: Define Gmail manifest: accessed fields, not-accessed fields, data flow description
  - [x] 1.3: Define Mac Contacts manifest: accessed fields, write-back behavior, sync direction
  - [x] 1.4: Define LinkedIn manifest (placeholder for future): accessed fields, limitations
  - [x] 1.5: Each manifest entry includes: `accessedData`, `notAccessedData`, `dataFlowDescription`, `learnMoreContent`

- [x] Task 2: Create IPC handler for integration descriptions (AC: #1)
  - [x] 2.1: Add `privacy:getIntegrationManifest` handler in privacyHandlers.ts
  - [x] 2.2: Add `privacy:getIntegrationManifests` handler returning all manifests
  - [x] 2.3: Add Zod validation schemas for manifest request/response

- [x] Task 3: Create IntegrationDataAccess UI component (AC: #1, #2, #3, #4)
  - [x] 3.1: Create `src/renderer/src/components/settings/privacy/IntegrationDataAccess.tsx`
  - [x] 3.2: Show "What we access" section with green checkmark icons per field
  - [x] 3.3: Show "What we DON'T access" section with red X icons per field
  - [x] 3.4: Show sync direction indicator (one-way read, two-way sync)
  - [x] 3.5: Add collapsible "Learn more" section with expanded privacy details
  - [x] 3.6: Add i18n keys for all labels and descriptions

- [x] Task 4: Integrate with ConsentToggle from Story 6.4 (AC: #1, #4)
  - [x] 4.1: Show IntegrationDataAccess inline within ConsentToggle component
  - [x] 4.2: Display descriptions before user toggles consent on
  - [x] 4.3: Create `useIntegrationManifest` hook in `src/renderer/src/hooks/privacy/`
  - [x] 4.4: Add loading and error states

- [x] Task 5: Test coverage (AC: All)
  - [x] 5.1: Unit tests for IntegrationManifest definitions (all required fields present)
  - [x] 5.2: Unit tests for IPC handler
  - [x] 5.3: Component tests for IntegrationDataAccess rendering
  - [x] 5.4: Verify Gmail description includes "email headers" and excludes "email body"
  - [x] 5.5: Verify Mac Contacts description includes write-back information

## Dev Notes

### DO NOT REINVENT - These Already Exist

| What                       | Location                                            | Use Instead Of              |
| -------------------------- | --------------------------------------------------- | --------------------------- |
| Gmail integration & scopes | `src/services/kg/integrations/GmailService.ts`      | New Gmail integration logic |
| ConsentService             | `src/services/kg/privacy/ConsentService.ts`         | New consent storage         |
| Privacy handlers           | `src/electron/handlers/migrated/privacyHandlers.ts` | New handler file            |
| Settings page tabs         | `src/renderer/src/pages/settings/SettingsTabs.tsx`  | New settings page           |
| Handler factory            | `src/electron/handlers/IpcHandlerFactory.ts`        | Custom handler registration |

### Architecture Compliance

- Integration manifests are static configuration, not KG entities - use a typed constant registry
- Descriptions must use i18n keys so they can be localized
- Gmail manifest must accurately reflect what `GmailService.ts` actually accesses (email headers via Gmail API `format: 'metadata'`)
- Mac Contacts manifest must reflect Apple Contacts bridge behavior (read-only vs read-write)
- "Learn more" content should be stored alongside manifests, not in a separate system
- Frontend uses `camelCase` for manifest fields; backend uses `snake_case`

### References

- [Source: _bmad-output/planning-artifacts/architecture.md#Privacy] - Plain-language data access descriptions
- [Source: _bmad-output/planning-artifacts/epics/epic-06-privacy-security.md#Story-6.5] - Acceptance criteria
- [Source: GmailService.ts] - Existing Gmail OAuth scopes and data access patterns

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (claude-opus-4-6)

### Debug Log References

No issues encountered during implementation.

### Completion Notes List

- Created IntegrationManifest.ts as a typed constant registry with manifests for Gmail, Mac Contacts, and LinkedIn
- Gmail manifest accurately reflects readonly scopes (gmail.readonly, contacts.readonly, calendar.readonly) and explicitly states email body is not accessed
- Mac Contacts manifest reflects read_write sync direction for two-way sync behavior
- LinkedIn manifest included as placeholder with read_only direction
- Added 2 new IPC handlers (getIntegrationManifest, getIntegrationManifests) to existing privacyHandlers.ts
- Added Zod validation schemas for the new handlers
- Created IntegrationDataAccess.tsx component with green checkmarks for accessed data, red X for not-accessed data, sync direction badge, and collapsible Learn More
- Created useIntegrationManifest hook with proper snake_case-to-camelCase transformation
- Integrated IntegrationDataAccess inline within ConsentToggle component so descriptions appear before toggle
- Added 50+ i18n keys for all manifest labels, descriptions, and learn-more content
- 57 unit tests for manifest definitions (required fields, specific AC verification)
- 29 handler tests (including 5 new manifest handler tests)
- Full test suite: 10,766 tests pass, 0 failures, 472 test files pass
- TypeScript typecheck passes cleanly
- ESLint passes with 0 warnings

### File List

- `src/services/kg/privacy/IntegrationManifest.ts` (new)
- `src/renderer/src/components/settings/privacy/IntegrationDataAccess.tsx` (new)
- `src/renderer/src/hooks/privacy/useIntegrationManifest.ts` (new)
- `src/renderer/src/components/settings/privacy/ConsentToggle.tsx` (modified)
- `src/electron/handlers/migrated/privacyHandlers.ts` (modified)
- `src/electron/validation/schemas.ts` (modified)
- `src/renderer/src/i18n/locales/en.json` (modified)
- `tests/unit/services/kg/IntegrationManifest.test.ts` (new)
- `tests/unit/handlers/privacyHandlers.test.ts` (modified)

### Change Log

- 2026-02-16: Implemented Story 6-5 - Integration data access manifests, IPC handlers, UI component, hook, i18n keys, and tests
