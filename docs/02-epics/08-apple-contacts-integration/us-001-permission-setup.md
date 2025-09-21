# US-001: Initial Permission Request and Setup

## User Story
**As a** Sales Professional
**I want to** connect my Apple Contacts to PersonalFlow
**So that** I can import my existing contacts while maintaining full control over my data

## Acceptance Criteria

### AC1: Permission Request Initiation
- **Given** I am setting up Apple Contacts integration for the first time
- **When** I navigate to Settings > Integrations > Apple Contacts
- **Then** I should see a clear overview explaining:
  - What data PersonalFlow will access (names, emails, phones, organizations)
  - How the data will be used (contact import and deduplication)
  - Privacy protections (local processing, no cloud transmission)
- **And** I should see a "Connect Apple Contacts" button

### AC2: System Permission Dialog
- **Given** I click "Connect Apple Contacts"
- **When** the system permission request is triggered
- **Then** macOS should display the standard Contacts access permission dialog
- **And** the dialog should show "PersonalFlow" as the requesting application
- **And** I should be able to grant or deny permission

### AC3: Permission Granted Success Flow
- **Given** I grant Contacts permission in the macOS dialog
- **When** permission is successfully granted
- **Then** PersonalFlow should detect the permission change within 2 seconds
- **And** I should see a success message: "Apple Contacts connected successfully"
- **And** the integration status should update to "Connected"
- **And** I should see the total number of contacts available for import

### AC4: Permission Denied Handling
- **Given** I deny Contacts permission in the macOS dialog
- **When** permission is denied
- **Then** I should see an informative message with instructions to enable in System Preferences
- **And** I should see a "Open System Preferences" button
- **And** I should see a "Try Again" button to re-check permissions

### AC5: Permission Status Monitoring
- **Given** Apple Contacts integration is configured
- **When** the user changes permissions in macOS System Preferences
- **Then** PersonalFlow should detect permission changes within 5 seconds
- **And** the integration status should update accordingly
- **And** appropriate notifications should be shown

## Technical Requirements

### Implementation Details
- Extend `MacContactsBridge` to handle permission flows
- Use macOS Contacts framework authorization APIs
- Implement permission state monitoring
- Store permission status in encrypted local storage

### Services to Use
- `MacContactsBridge` - Native Apple Contacts access
- `SecurityService` - Permission state encryption
- `NotificationService` - User notifications

### IPC Handlers
```typescript
// Handler: 'apple-contacts:request-permission'
// Handler: 'apple-contacts:check-permission'
// Handler: 'apple-contacts:open-system-preferences'
```

## Privacy Requirements
- Never attempt to access contacts without explicit user permission
- Clearly document all data access patterns
- Provide easy permission revocation
- Respect macOS privacy indicators

## Testing Scenarios
1. Permission granted on first request
2. Permission denied on first request
3. Permission revoked after being granted
4. Permission re-granted after being denied
5. System Preferences navigation
6. Multiple permission state changes

## Definition of Done
- [ ] Permission request flow implemented
- [ ] Permission monitoring active
- [ ] Error states handled gracefully
- [ ] UI shows current permission status
- [ ] Unit tests passing (>95% coverage)
- [ ] Integration tests passing
- [ ] Privacy compliance validated
- [ ] User documentation updated