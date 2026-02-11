# Story 6.4: Manage Consent Per Integration

Status: ready-for-dev

## Story

As a user,
I want to control consent for each integration independently,
So that I can enable some features while keeping others disabled.

## Acceptance Criteria

1. **Given** I am in the integrations settings **When** I view available integrations **Then** I see each integration (Gmail, Mac Contacts, LinkedIn) with its own consent toggle

2. **Given** an integration is disabled **When** I try to use features that require it **Then** I see a message explaining the feature requires that integration **And** I can enable it from that context

3. **Given** I enable an integration **When** the consent is recorded **Then** an audit log entry is created with timestamp **And** the specific permissions granted are recorded

4. **Given** I disable an integration **When** the change is saved **Then** features dependent on that integration stop working **And** an audit log entry records the consent revocation

## Tasks / Subtasks

- [ ] Task 1: Create ConsentService (AC: #3, #4)
  - [ ] 1.1: Create `src/services/kg/privacy/ConsentService.ts`
  - [ ] 1.2: Implement `grantConsent(integration, scopes)` creating Consent entity in KG
  - [ ] 1.3: Implement `revokeConsent(integration)` updating Consent entity
  - [ ] 1.4: Implement `getConsent(integration)` returning current consent state
  - [ ] 1.5: Implement `getConsentHistory(integration)` returning audit trail
  - [ ] 1.6: Create audit log entries for all consent changes

- [ ] Task 2: Create consent IPC handlers (AC: #1, #3, #4)
  - [ ] 2.1: Add `privacy:getConsents` handler listing all integration consent states
  - [ ] 2.2: Add `privacy:grantConsent` handler
  - [ ] 2.3: Add `privacy:revokeConsent` handler
  - [ ] 2.4: Add Zod validation schemas

- [ ] Task 3: Create ConsentToggle UI component (AC: #1)
  - [ ] 3.1: Create `src/renderer/src/components/settings/privacy/ConsentToggle.tsx`
  - [ ] 3.2: Show toggle per integration with description
  - [ ] 3.3: Confirm before disabling (destructive action)
  - [ ] 3.4: Add i18n keys

- [ ] Task 4: Create consent gate utility (AC: #2)
  - [ ] 4.1: Create `src/renderer/src/utils/consentGate.ts`
  - [ ] 4.2: Check consent before integration features
  - [ ] 4.3: Show enable prompt when consent not granted

- [ ] Task 5: Test coverage
  - [ ] 5.1: Unit tests for ConsentService
  - [ ] 5.2: Unit tests for consent IPC handlers
  - [ ] 5.3: Component tests for ConsentToggle
  - [ ] 5.4: Unit tests for consent gate utility

## Dev Notes

### DO NOT REINVENT - These Already Exist

| What | Location | Use Instead Of |
|------|----------|----------------|
| Consent entity creation | `GmailService.createConsentEntity()` | New consent pattern |
| SettingsService | `src/services/kg/SettingsService.ts` | Custom settings storage |
| EntityService | `src/services/kg/EntityServiceFacade.ts` | Custom entity storage |

### Architecture Compliance

- Store Consent as KG entities (type: 'Consent') with properties: integration_type, granted, scopes, granted_at, revoked_at
- Audit entries also as KG entities (type: 'AuditLog') - prepares for Story 6.6
- GmailService already creates Consent entities - extend this pattern

### References

- [Source: _bmad-output/planning-artifacts/architecture.md#Privacy] - Granular consent per integration
- [Source: _bmad-output/planning-artifacts/epics.md#Story-6.4] - Acceptance criteria

## Dev Agent Record

### Agent Model Used

{{agent_model_name_version}}

### Debug Log References

### Completion Notes List

### File List
