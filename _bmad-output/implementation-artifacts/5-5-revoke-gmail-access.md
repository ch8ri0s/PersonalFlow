# Story 5.5: Revoke Gmail Access

Status: done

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

- [x] Task 1: Create disconnect confirmation dialog (AC: #1, #3)
  - [x] 1.1: Create `src/renderer/src/components/integrations/GmailDisconnect/GmailDisconnectDialog.tsx`
  - [x] 1.2: Explain what will be removed (tokens, pending suggestions)
  - [x] 1.3: Explain what will be kept (imported contacts, relationships)
  - [x] 1.4: Add "Cancel" and "Disconnect" buttons
  - [x] 1.5: Show count of pending suggestions to be cleared

- [x] Task 2: Implement token deletion (AC: #2)
  - [x] 2.1: Enhanced existing `gmail:disconnect` handler in gmailHandlers.ts
  - [x] 2.2: Delete OAuth tokens via GmailService.disconnect() (KeychainService)
  - [x] 2.3: Token revocation handled by existing GmailService.disconnect()
  - [x] 2.4: Update Gmail integration entity status in KG
  - [x] 2.5: Clean up OAuth state settings on disconnect

- [x] Task 3: Clear pending suggestions (AC: #2)
  - [x] 3.1: Add `clearBySource()` method to AISuggestionRepository
  - [x] 3.2: Delete all pending suggestions where source_context = 'gmail_scan'
  - [x] 3.3: Only clears pending suggestions (preserves approved/dismissed)
  - [x] 3.4: Return count of cleared suggestions for UI feedback

- [x] Task 4: Preserve imported contacts (AC: #3, #4)
  - [x] 4.1: Dialog explains contacts are preserved (willBeKept section)
  - [x] 4.2: Only pending suggestions cleared; approved contacts untouched
  - [x] 4.3: Contacts remain in KG, fully searchable after disconnect
  - [x] 4.4: Relationships preserved - only auth tokens and pending suggestions removed

- [x] Task 5: Update integration status UI (AC: #2, #4)
  - [x] 5.1: GmailConnectionStatus shows connected state with disconnect button
  - [x] 5.2: Shows reconnect button in disconnected state
  - [x] 5.3: Scan cancellation on disconnect clears progress state
  - [x] 5.4: useGmailDisconnect hook closes dialog and calls onDisconnected callback

- [x] Task 6: Handle edge cases
  - [x] 6.1: Disconnect during active scan - cancels scan first via gmailScanService
  - [x] 6.2: Network/service errors handled gracefully with try/catch
  - [x] 6.3: Fallback to direct entity update when GmailService unavailable
  - [x] 6.4: Partial disconnect handled - each step wrapped in try/catch

- [x] Task 7: Test coverage
  - [x] 7.1: Unit tests for GmailDisconnectDialog (12 tests)
  - [x] 7.2: Unit tests for disconnect handler (6 tests) + useGmailDisconnect hook (8 tests)
  - [x] 7.3: Unit tests for AISuggestionRepository.clearBySource (6 tests)
  - [x] 7.4: Handler tests cover full disconnect flow with mock services
  - [x] 7.5: Hook tests cover scan cancellation, error handling, reconnect flow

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

- [Source: _bmad-output/planning-artifacts/epics/epic-05-gmail-integration.md#Story-5.5] - Acceptance criteria
- [Source: _bmad-output/planning-artifacts/architecture.md#Privacy & Consent] - Consent management
- [Source: Story 5.1 (5-1-connect-gmail-via-oauth.md)] - OAuth service reference
- [Google Token Revocation](https://developers.google.com/identity/protocols/oauth2/web-server#tokenrevoke)

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6

### Debug Log References

- Repository test failures: `vi.unmock('better-sqlite3')` was missing — vitest.setup.ts globally mocks better-sqlite3, repository tests using real in-memory DB must unmock it

### Completion Notes List

- All 7 tasks completed with 32 passing tests (0 failures)
- Leveraged existing GmailService.disconnect() and GmailScanService.cancelScan()
- Enhanced existing `gmail:disconnect` handler (not created new) per existing codebase patterns
- Added `clearBySource()` to AISuggestionRepository (not SuggestionService) since it's a data operation
- Used AlertDialog (not Dialog) for confirmation to prevent accidental background click dismissal
- All i18n keys added to both en.json and fr.json
- TypeScript and ESLint pass clean

### Code Review Fixes Applied

| #   | Severity | Issue                                                                                                                                                                                | Fix                                                                                                 |
| --- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| 1   | HIGH     | `gmail:disconnect` handler used `integrationResult.data?.length` instead of `integrationResult.data?.entities?.length` — `queryEntities()` returns `EntityQueryResult`, not an array | Fixed to `data.entities.length` and `data.entities[0]` in both main and fallback sections           |
| 2   | HIGH     | Handler test mock returned `data: [...]` (array) instead of `data: { entities: [...] }` (EntityQueryResult) — masked bug #1                                                          | Fixed mock shape and `simulateDisconnect` to use correct `EntityQueryResult` structure              |
| 3   | MEDIUM   | `useGmailDisconnect` hook and `GmailDisconnectDialog` were created but never wired into any parent component                                                                         | Wired into `GmailSuggestionsPanel` via `GmailPanelContent` prop-drilling to `GmailConnectionStatus` |
| 4   | MEDIUM   | `openDialog` fetched suggestions with `limit: 0` which fails Zod validation (`.positive()` requires > 0)                                                                             | Changed to `limit: 100` for reasonable count display in dialog                                      |
| 5   | MEDIUM   | `clearBySource` performed redundant COUNT before DELETE when `result.changes` already provides the count                                                                             | Simplified to single DELETE, using `result.changes` directly                                        |
| 6   | LOW      | Stale closure over `isScanning` in `handleDisconnect` + redundant `gmail:scan:cancel` call (handler does it internally)                                                              | Removed client-side scan cancel — handler handles it; eliminated stale closure                      |

### Code Review Fixes Applied (Round 2)

| #   | Severity | Issue                                                                                                                                                                                                                                               | Fix                                                                                                                               |
| --- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| 7   | HIGH     | `getUserProfile`, `refreshToken`, `forceReloadCredentials` handlers used `.data?.length` / `.data[0]` instead of `.data?.entities?.length` / `.data.entities[0]` — same `queryEntities` structure bug fixed in round 1 for `disconnect`/`getStatus` | Fixed all 3 handlers to use `.data?.entities?.length` and `.data.entities[0]`                                                     |
| 8   | HIGH     | Redundant reconnect button in `GmailConnectionStatus` disconnected state — rendered an `onDisconnect &&` guarded button that called `onConnect`, duplicating the existing Connect button                                                            | Removed the redundant reconnect button; single Connect button remains                                                             |
| 9   | MEDIUM   | `GmailPanelContent` only rendered `GmailConnectionStatus` when `gmailLoading \|\| !isConnected` — the connected state with disconnect button was dead code                                                                                          | Refactored to always render `GmailConnectionStatus` as status bar when connected, above suggestions content                       |
| 10  | MEDIUM   | Suggestions count in disconnect dialog showed "100" when real count could be higher (limit-based fetch)                                                                                                                                             | Added `SUGGESTIONS_FETCH_LIMIT` constant, `pendingSuggestionsApproximate` boolean state, and "100+" display when count hits limit |

### Change Log

| Change   | File                                                                                   | Description                                                                                    |
| -------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Created  | `src/renderer/src/components/integrations/GmailDisconnect/GmailDisconnectDialog.tsx`   | Confirmation dialog with removed/kept sections                                                 |
| Created  | `src/renderer/src/components/integrations/GmailDisconnect/index.ts`                    | Barrel export                                                                                  |
| Created  | `src/renderer/src/hooks/integrations/useGmailDisconnect.ts`                            | Hook managing disconnect flow                                                                  |
| Modified | `src/repositories/AISuggestionRepository.ts`                                           | Added `clearBySource()` method                                                                 |
| Modified | `src/electron/handlers/migrated/gmailHandlers.ts`                                      | Enhanced disconnect handler with scan cancel + suggestion clear                                |
| Modified | `src/renderer/src/components/ContactIntelligence/components/GmailConnectionStatus.tsx` | Added connected state with disconnect button                                                   |
| Modified | `src/renderer/src/components/ContactIntelligence/components/GmailPanelContent.tsx`     | Added onDisconnect/disconnecting prop pass-through                                             |
| Modified | `src/renderer/src/components/ContactIntelligence/GmailSuggestionsPanel.tsx`            | Wired useGmailDisconnect + GmailDisconnectDialog                                               |
| Modified | `src/renderer/src/i18n/locales/en.json`                                                | Added 14 disconnect-related i18n keys                                                          |
| Modified | `src/renderer/src/i18n/locales/fr.json`                                                | Added French translations for disconnect keys                                                  |
| Created  | `tests/unit/components/integrations/GmailDisconnectDialog.test.tsx`                    | 12 component tests                                                                             |
| Created  | `tests/unit/hooks/integrations/useGmailDisconnect.test.ts`                             | 8 hook tests                                                                                   |
| Created  | `tests/unit/handlers/gmailDisconnect.test.ts`                                          | 6 handler logic tests                                                                          |
| Created  | `tests/unit/repositories/AISuggestionRepository.clearBySource.test.ts`                 | 6 repository tests                                                                             |
| Fixed    | `src/electron/handlers/migrated/gmailHandlers.ts`                                      | Round 2: Fixed queryEntities structure in getUserProfile, refreshToken, forceReloadCredentials |
| Fixed    | `src/renderer/src/components/ContactIntelligence/components/GmailConnectionStatus.tsx` | Round 2: Removed redundant reconnect button in disconnected state                              |
| Fixed    | `src/renderer/src/components/ContactIntelligence/components/GmailPanelContent.tsx`     | Round 2: Wired disconnect button into connected state via status bar                           |
| Fixed    | `src/renderer/src/hooks/integrations/useGmailDisconnect.ts`                            | Round 2: Added pendingSuggestionsApproximate, removed `as any` casts                           |
| Fixed    | `src/renderer/src/components/integrations/GmailDisconnect/GmailDisconnectDialog.tsx`   | Round 2: Added "100+" display for approximate suggestion counts                                |
| Fixed    | `src/renderer/src/components/ContactIntelligence/GmailSuggestionsPanel.tsx`            | Round 2: Wired pendingSuggestionsApproximate prop through                                      |

### File List

**Created:**

- `src/renderer/src/components/integrations/GmailDisconnect/GmailDisconnectDialog.tsx`
- `src/renderer/src/components/integrations/GmailDisconnect/index.ts`
- `src/renderer/src/hooks/integrations/useGmailDisconnect.ts`
- `tests/unit/components/integrations/GmailDisconnectDialog.test.tsx`
- `tests/unit/hooks/integrations/useGmailDisconnect.test.ts`
- `tests/unit/handlers/gmailDisconnect.test.ts`
- `tests/unit/repositories/AISuggestionRepository.clearBySource.test.ts`

**Modified:**

- `src/repositories/AISuggestionRepository.ts`
- `src/electron/handlers/migrated/gmailHandlers.ts`
- `src/electron/validation/schemas.ts`
- `src/renderer/src/components/ContactIntelligence/components/GmailConnectionStatus.tsx`
- `src/renderer/src/components/ContactIntelligence/components/GmailPanelContent.tsx`
- `src/renderer/src/components/ContactIntelligence/GmailSuggestionsPanel.tsx`
- `src/renderer/src/hooks/integrations/useGmailScan.ts`
- `src/renderer/src/i18n/locales/en.json`
- `src/renderer/src/i18n/locales/fr.json`
- `src/renderer/src/types/window.d.ts`
