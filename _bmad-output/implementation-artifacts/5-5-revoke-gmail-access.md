# Story 5.5: Revoke Gmail Access

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want to disconnect Gmail and understand what happens to imported data,
So that I maintain control over my integrations.

## Acceptance Criteria

1. **Given** Gmail is connected **When** I click "Disconnect Gmail" **Then** I see a dialog explaining what will happen to already-imported data

2. **Given** I see the disconnect confirmation **When** I confirm disconnection **Then** the OAuth token is deleted from the keychain **And** Gmail shows as disconnected in integrations **And** pending Gmail suggestions are cleared from the inbox

3. **Given** I have already imported contacts from Gmail **When** I disconnect Gmail **Then** already-imported contacts remain in my Knowledge Graph **And** I am informed that existing contacts are preserved

4. **Given** Gmail is disconnected **When** I view my contacts **Then** contacts that came from Gmail are still accessible **And** I can reconnect Gmail at any time

## Tasks / Subtasks

- [ ] Task 1: Create disconnect confirmation dialog (AC: #1, #3)
  - [ ] 1.1: Create `src/renderer/src/components/integrations/GmailDisconnect/GmailDisconnectDialog.tsx`
  - [ ] 1.2: Explain what will be removed (tokens, pending suggestions)
  - [ ] 1.3: Explain what will be kept (imported contacts, relationships)
  - [ ] 1.4: Add "Cancel" and "Disconnect" buttons
  - [ ] 1.5: Show count of pending suggestions to be cleared

- [ ] Task 2: Implement token deletion (AC: #2)
  - [ ] 2.1: Add `gmail:disconnect` handler to gmailHandlers.ts
  - [ ] 2.2: Delete OAuth tokens from KeychainService
  - [ ] 2.3: Revoke token with Google API (optional, graceful if fails)
  - [ ] 2.4: Clear Gmail integration entity from KG
  - [ ] 2.5: Create audit log entry for disconnection

- [ ] Task 3: Clear pending suggestions (AC: #2)
  - [ ] 3.1: Add method to SuggestionService to clear by source
  - [ ] 3.2: Delete all suggestions where source = 'gmail'
  - [ ] 3.3: Clear dismissed email blocklist for Gmail source
  - [ ] 3.4: Return count of cleared suggestions for UI feedback

- [ ] Task 4: Preserve imported contacts (AC: #3, #4)
  - [ ] 4.1: Document that contacts are preserved (no code needed)
  - [ ] 4.2: Add source tracking to approved contacts (observation)
  - [ ] 4.3: Verify contacts remain searchable after disconnect
  - [ ] 4.4: Test that relationships are preserved

- [ ] Task 5: Update integration status UI (AC: #2, #4)
  - [ ] 5.1: Update GmailConnectionStatus to show "Not connected"
  - [ ] 5.2: Show "Reconnect" button after disconnect
  - [ ] 5.3: Clear any scan progress state
  - [ ] 5.4: Show success toast on disconnect completion

- [ ] Task 6: Handle edge cases
  - [ ] 6.1: Handle disconnect during active scan (cancel scan first)
  - [ ] 6.2: Handle network error during token revocation (proceed anyway)
  - [ ] 6.3: Handle keychain access errors gracefully
  - [ ] 6.4: Handle partial disconnect (some steps fail)

- [ ] Task 7: Test coverage
  - [ ] 7.1: Unit tests for GmailDisconnectDialog
  - [ ] 7.2: Unit tests for disconnect handler
  - [ ] 7.3: Unit tests for suggestion clearing
  - [ ] 7.4: Integration test for full disconnect flow
  - [ ] 7.5: Test reconnection after disconnect

## Dev Notes

### DO NOT REINVENT - These Already Exist

| What                  | Location                                               | Use Instead Of             |
| --------------------- | ------------------------------------------------------ | -------------------------- |
| ServiceResult pattern | `src/types/ServiceResult.ts`                           | Custom error handling      |
| KeychainService       | `src/services/native/KeychainService.ts` (Story 5.1)   | Custom token deletion      |
| GmailOAuthService     | `src/services/integrations/gmail/GmailOAuthService.ts` | Custom OAuth handling      |
| SuggestionService     | `src/services/kg/SuggestionService.ts` (Story 5.2)     | Custom suggestion handling |
| Dialog components     | `src/renderer/src/ui/dialog.tsx` (shadcn/ui)           | Custom dialog              |

### CRITICAL: Architecture Decisions Already Made

From `architecture.md`:

- **Granular Consent**: Per-integration consent management with audit trails
- **Data Preservation**: Already-imported data remains after disconnect
- **Token Security**: OAuth tokens stored in OS keychain, must be securely deleted
- **Audit Logging**: All consent actions (connect/disconnect) must be logged

### Disconnect Flow

```typescript
// src/services/integrations/gmail/GmailOAuthService.ts
async disconnect(): Promise<ServiceResult<{
  suggestionsCleared: number;
  tokenDeleted: boolean;
  tokenRevoked: boolean;
}>> {
  // 1. Cancel any active scan
  await this.scanService.cancelScan();

  // 2. Clear pending Gmail suggestions
  const cleared = await this.suggestionService.clearBySource('gmail');

  // 3. Delete tokens from keychain
  await this.keychainService.deleteToken('gmail');

  // 4. Revoke token with Google (best effort)
  try {
    await this.revokeGoogleToken();
  } catch (error) {
    this.logger.warn('Token revocation failed, proceeding with disconnect');
  }

  // 5. Clear Gmail integration entity
  await this.entityService.deleteByType('GmailIntegration');

  // 6. Create audit log entry
  await this.auditService.log('gmail_disconnected', { ... });

  return ServiceResult.success({ ... });
}
```

### Disconnect Confirmation Dialog

```typescript
// src/renderer/src/components/integrations/GmailDisconnect/GmailDisconnectDialog.tsx
interface DisconnectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pendingSuggestionsCount: number;
  onConfirm: () => Promise<void>;
}

// Dialog content:
// "Are you sure you want to disconnect Gmail?"
//
// What will be removed:
// - Gmail authentication (you'll need to reconnect to scan again)
// - X pending contact suggestions
//
// What will be kept:
// - All contacts you've already approved
// - All company relationships from Gmail
//
// [Cancel] [Disconnect]
```

### Architecture Compliance

**Naming Conventions (CRITICAL):**

- Backend: `snake_case` (suggestions_cleared, token_revoked)
- Frontend: `camelCase` (suggestionsCleared, tokenRevoked)

**Accessibility Requirements:**

- DialogDescription required for screen readers
- Focus management after dialog closes
- Keyboard accessible confirmation buttons

**Privacy & Consent:**

- Audit log disconnect action
- Clear all Gmail-related ephemeral data
- Preserve user-approved permanent data

### Dependency on Previous Stories

- **Story 5.1**: GmailOAuthService and KeychainService must exist
- **Story 5.2**: SuggestionService must support clearing by source
- **Story 5.4**: Suggestions Inbox must be implemented

### Files to Create

```
src/renderer/src/components/integrations/GmailDisconnect/GmailDisconnectDialog.tsx
src/renderer/src/components/integrations/GmailDisconnect/index.ts
src/renderer/src/hooks/integrations/useGmailDisconnect.ts
tests/unit/components/integrations/GmailDisconnectDialog.test.tsx
tests/unit/hooks/useGmailDisconnect.test.ts
```

### Files to Modify

```
src/services/integrations/gmail/GmailOAuthService.ts  # Add disconnect method
src/services/kg/SuggestionService.ts                   # Add clearBySource method
src/electron/handlers/migrated/gmailHandlers.ts        # Add disconnect handler
src/renderer/src/components/integrations/GmailConnect/GmailConnectionStatus.tsx  # Add disconnect button
```

### Pre-mortem Risk Analysis

| Risk                               | Severity | Mitigation                                            |
| ---------------------------------- | -------- | ----------------------------------------------------- |
| Token deletion fails               | Medium   | Proceed with disconnect, log error, mark as stale     |
| Scan in progress during disconnect | Medium   | Cancel scan before disconnect, wait for completion    |
| User accidentally disconnects      | Medium   | Clear confirmation dialog, can always reconnect       |
| Google token revocation fails      | Low      | Best effort, tokens expire anyway, proceed with local |
| Partial disconnect state           | Low      | Atomic transaction, rollback on failure               |

### Google Token Revocation (Optional)

```typescript
// Revoke token with Google's revocation endpoint
// This is optional but good practice
async revokeGoogleToken(): Promise<void> {
  const token = await this.keychainService.getToken('gmail');
  if (!token) return;

  await fetch(`https://oauth2.googleapis.com/revoke?token=${token}`, {
    method: 'POST',
  });
}
```

### References

- [Source: _bmad-output/planning-artifacts/epics.md#Story-5.5] - Acceptance criteria
- [Source: _bmad-output/planning-artifacts/architecture.md#Privacy & Consent] - Consent management
- [Source: Story 5.1 (5-1-connect-gmail-via-oauth.md)] - OAuth service reference
- [Google Token Revocation](https://developers.google.com/identity/protocols/oauth2/web-server#tokenrevoke)

## Dev Agent Record

### Agent Model Used

{{agent_model_name_version}}

### Debug Log References

### Completion Notes List

### File List
