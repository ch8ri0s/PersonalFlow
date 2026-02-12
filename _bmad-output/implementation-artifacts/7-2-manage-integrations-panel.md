# Story 7.2: Manage Integrations Panel

Status: ready-for-dev

## Story

As a user,
I want a central view of all my connected integrations,
so that I can manage them in one place.

## Acceptance Criteria

**AC1: View All Integrations**
- **Given** I am in the settings section
- **When** I navigate to Integrations
- **Then** I see a list of all available integrations (Gmail, Mac Contacts, LinkedIn)

**AC2: Connected Integration Display**
- **Given** I view the integrations panel
- **When** an integration is connected
- **Then** I see its status (connected), account info, and last sync time
- **And** I see options to refresh, configure, or disconnect

**AC3: Disconnected Integration Display**
- **Given** I view the integrations panel
- **When** an integration is not connected
- **Then** I see a "Connect" button
- **And** I see a brief description of what the integration provides

**AC4: Integration Detail View**
- **Given** I click on a connected integration
- **When** the detail view opens
- **Then** I see sync history, permissions granted, and configuration options

## Tasks / Subtasks

- [ ] Task 1: Backend - Integration status aggregation (AC: #1, #2, #3)
  - [ ] 1.1: Create getIntegrationStatuses() method in SettingsService
  - [ ] 1.2: Query Integration entities from KG for connection status
  - [ ] 1.3: Return list with: name, type, connected, account_info, last_sync
  - [ ] 1.4: Add IPC handler integrations:get-all-statuses

- [ ] Task 2: Frontend - Integrations list UI (AC: #1, #2, #3)
  - [ ] 2.1: Create IntegrationsPanel.tsx in settings
  - [ ] 2.2: Display integration cards in grid layout
  - [ ] 2.3: Show connection status badge (Connected/Not Connected)
  - [ ] 2.4: Show Connect button for disconnected integrations
  - [ ] 2.5: Show Configure | Refresh | Disconnect for connected ones
  - [ ] 2.6: Add integration icons (Gmail, Mac Contacts, LinkedIn)

- [ ] Task 3: Frontend - Integration detail view (AC: #4)
  - [ ] 3.1: Create IntegrationDetail.tsx component
  - [ ] 3.2: Display sync history (last 10 sync operations)
  - [ ] 3.3: Display granted permissions/scopes
  - [ ] 3.4: Add configuration options specific to integration
  - [ ] 3.5: Make detail view a modal or side panel

- [ ] Task 4: Integration - Wire up connection actions (AC: #2, #3)
  - [ ] 4.1: Connect button triggers OAuth flow for Gmail
  - [ ] 4.2: Disconnect button revokes credentials and updates KG
  - [ ] 4.3: Refresh button triggers manual sync
  - [ ] 4.4: Add confirmation dialog for disconnect action

- [ ] Task 5: Testing (AC: All)
  - [ ] 5.1: Unit test getIntegrationStatuses() returns correct data
  - [ ] 5.2: Component test IntegrationsPanel renders all integrations
  - [ ] 5.3: Component test shows correct UI for connected vs disconnected
  - [ ] 5.4: Integration test connect/disconnect flow updates UI

## Dev Notes

### DO NOT REINVENT - These Already Exist

| What | Location | Use Instead Of |
|------|----------|----------------|
| GmailService | src/services/integrations/GmailService.ts | Custom Gmail integration |
| Integration entities | Knowledge Graph (type: 'Integration') | Custom integration storage |
| SettingsService | src/services/kg/SettingsService.ts | Custom settings queries |
| OAuth flow | Existing Gmail OAuth implementation | New OAuth system |

### Architecture Compliance

- Integration entities in KG with properties: type, connected, account_email, last_sync_at, scopes
- Available integrations (current): Gmail
- Future integrations: Mac Contacts (Epic 9), LinkedIn (Epic 12)
- Each integration card should be a reusable component
- Backend: snake_case (last_sync_at), Frontend: camelCase (lastSyncAt)

### References

- [Source: _bmad-output/planning-artifacts/epics.md#Story-7.2] - Acceptance criteria
- [Story 6.4: Manage Consent Per Integration] - Related consent management
- [Epic 3: Gmail Integration] - Gmail connection flow details

## Dev Agent Record

### Agent Model Used

Claude Sonnet 4.5 (claude-sonnet-4-5-20250929)

### Completion Notes List

- Central integrations management panel
- Extensible for future integration types
- Built on existing Integration entity pattern

### File List

_To be filled during implementation_
