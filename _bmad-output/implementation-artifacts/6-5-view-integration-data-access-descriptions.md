# Story 6.5: View Integration Data Access Descriptions

Status: ready-for-dev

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

- [ ] Task 1: Define integration data access manifest (AC: #1, #2, #3)
  - [ ] 1.1: Create `src/services/kg/privacy/IntegrationManifest.ts` with typed manifest interface
  - [ ] 1.2: Define Gmail manifest: accessed fields, not-accessed fields, data flow description
  - [ ] 1.3: Define Mac Contacts manifest: accessed fields, write-back behavior, sync direction
  - [ ] 1.4: Define LinkedIn manifest (placeholder for future): accessed fields, limitations
  - [ ] 1.5: Each manifest entry includes: `accessedData`, `notAccessedData`, `dataFlowDescription`, `learnMoreContent`

- [ ] Task 2: Create IPC handler for integration descriptions (AC: #1)
  - [ ] 2.1: Add `privacy:getIntegrationManifest` handler in privacyHandlers.ts
  - [ ] 2.2: Add `privacy:getIntegrationManifests` handler returning all manifests
  - [ ] 2.3: Add Zod validation schemas for manifest request/response

- [ ] Task 3: Create IntegrationDataAccess UI component (AC: #1, #2, #3, #4)
  - [ ] 3.1: Create `src/renderer/src/components/settings/privacy/IntegrationDataAccess.tsx`
  - [ ] 3.2: Show "What we access" section with green checkmark icons per field
  - [ ] 3.3: Show "What we DON'T access" section with red X icons per field
  - [ ] 3.4: Show sync direction indicator (one-way read, two-way sync)
  - [ ] 3.5: Add collapsible "Learn more" section with expanded privacy details
  - [ ] 3.6: Add i18n keys for all labels and descriptions

- [ ] Task 4: Integrate with ConsentToggle from Story 6.4 (AC: #1, #4)
  - [ ] 4.1: Show IntegrationDataAccess inline within ConsentToggle component
  - [ ] 4.2: Display descriptions before user toggles consent on
  - [ ] 4.3: Create `useIntegrationManifest` hook in `src/renderer/src/hooks/privacy/`
  - [ ] 4.4: Add loading and error states

- [ ] Task 5: Test coverage (AC: All)
  - [ ] 5.1: Unit tests for IntegrationManifest definitions (all required fields present)
  - [ ] 5.2: Unit tests for IPC handler
  - [ ] 5.3: Component tests for IntegrationDataAccess rendering
  - [ ] 5.4: Verify Gmail description includes "email headers" and excludes "email body"
  - [ ] 5.5: Verify Mac Contacts description includes write-back information

## Dev Notes

### DO NOT REINVENT - These Already Exist

| What | Location | Use Instead Of |
|------|----------|----------------|
| Gmail integration & scopes | `src/services/kg/integrations/GmailService.ts` | New Gmail integration logic |
| ConsentService | `src/services/kg/privacy/ConsentService.ts` | New consent storage |
| Privacy handlers | `src/electron/handlers/migrated/privacyHandlers.ts` | New handler file |
| Settings page tabs | `src/renderer/src/pages/settings/SettingsTabs.tsx` | New settings page |
| Handler factory | `src/electron/handlers/IpcHandlerFactory.ts` | Custom handler registration |

### Architecture Compliance

- Integration manifests are static configuration, not KG entities - use a typed constant registry
- Descriptions must use i18n keys so they can be localized
- Gmail manifest must accurately reflect what `GmailService.ts` actually accesses (email headers via Gmail API `format: 'metadata'`)
- Mac Contacts manifest must reflect Apple Contacts bridge behavior (read-only vs read-write)
- "Learn more" content should be stored alongside manifests, not in a separate system
- Frontend uses `camelCase` for manifest fields; backend uses `snake_case`

### References

- [Source: _bmad-output/planning-artifacts/architecture.md#Privacy] - Plain-language data access descriptions
- [Source: _bmad-output/planning-artifacts/epics.md#Story-6.5] - Acceptance criteria
- [Source: GmailService.ts] - Existing Gmail OAuth scopes and data access patterns

## Dev Agent Record

### Agent Model Used

{{agent_model_name_version}}

### Debug Log References

### Completion Notes List

### File List
