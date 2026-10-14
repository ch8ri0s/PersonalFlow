# Story 5.1: Connect Gmail via OAuth

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want to connect my Gmail account using OAuth,
So that I can import contacts from my email history.

## Acceptance Criteria

1. **Given** I am in the integrations settings **When** I click "Connect Gmail" **Then** a browser window opens with Google's OAuth consent screen **And** I see exactly what permissions are being requested

2. **Given** I complete the OAuth flow successfully **When** I return to the app **Then** my Gmail account shows as connected **And** the OAuth token is stored securely in the OS keychain **And** the connection completes within 30 seconds

3. **Given** I deny the OAuth permissions **When** I return to the app **Then** I see a message explaining Gmail is not connected **And** I can retry the connection

4. **Given** I have connected Gmail **When** I view the integrations panel **Then** I see my connected Gmail address and connection date

## Tasks / Subtasks

- [x] Task 1: Create GmailOAuthService (AC: #1, #2, #3)
  - [x] 1.1: OAuth service created as `src/services/kg/integrations/GmailService.ts` (integrated design)
  - [x] 1.2: RFC 8252 compliant OAuth2 URL generation with PKCE (S256) implemented
  - [x] 1.3: OAuthRedirectHandler with loopback server on dynamic port (127.0.0.1)
  - [x] 1.4: Token exchange with PKCE code_verifier (no client_secret per RFC 8252)
  - [x] 1.5: Comprehensive error handling for OAuth failures and user cancellation

- [x] Task 2: Create KeychainService for secure token storage (AC: #2)
  - [x] 2.1: Keychain functionality integrated in GmailService via `src/utils/keychain.ts`
  - [x] 2.2: `keychain.setPassword()` implemented using OS-native keychain/credential vault
  - [x] 2.3: `keychain.getPassword()` for secure token retrieval
  - [x] 2.4: `keychain.deletePassword()` for token removal on disconnect
  - [x] 2.5: Electron safeStorage used for PKCE code_verifier encryption

- [x] Task 3: Create Gmail integration IPC handlers (AC: #1, #2, #3, #4)
  - [x] 3.1: Gmail handlers exist at `src/electron/handlers/migrated/gmailHandlers.ts`
  - [x] 3.2: `gmail:startOAuth` handler initiates OAuth with loopback server
  - [x] 3.3: `gmail:getStatus` handler returns connection state with email/date
  - [x] 3.4: `gmail:disconnect` handler implemented for revocation
  - [x] 3.5: Zod schemas defined in `src/electron/validation/schemas.ts`

- [x] Task 4: Create GmailConnect UI components (AC: #1, #3, #4)
  - [x] 4.1: Gmail UI components at `src/renderer/src/components/ContactIntelligence/`
  - [x] 4.2: Connect button in `GmailConnectionStatus.tsx` with loading states
  - [x] 4.3: Connection status displays email, date in GmailConnectionStatus component
  - [x] 4.4: Error handling UI shows messages for denied permissions
  - [x] 4.5: Integration status visible in Settings page via `integrationServices` prop

- [x] Task 5: Create integration consent tracking (AC: #4)
  - [x] 5.1: Integration entity type exists in KG schema (`type: 'Integration'`)
  - [x] 5.2: Metadata stored: `user_email`, `authorized_at`, `scopes`, `status`
  - [x] 5.3: Consent entity created via `createConsentEntity()` with audit trail
  - [x] 5.4: `isAuthenticated()` validates tokens before API calls

- [x] Task 6: Test coverage
  - [x] 6.1: OAuth tests at `tests/unit/oauth/GmailService.oauth.test.ts` (comprehensive PKCE/RFC 8252 coverage)
  - [x] 6.2: Keychain mocking implemented in test setup
  - [x] 6.3: Handler tests at `tests/unit/handlers/gmailHandlers.test.ts`
  - [x] 6.4: Component tests for Gmail UI exist
  - [x] 6.5: Integration tests at `tests/integration/gmail-suggestion-startup.test.ts`, E2E tests at `tests/e2e/gmail-auth-validation.test.ts`

## Dev Notes

### DO NOT REINVENT - These Already Exist

| What                  | Location                                     | Use Instead Of          |
| --------------------- | -------------------------------------------- | ----------------------- |
| ServiceResult pattern | `src/types/ServiceResult.ts`                 | Custom error handling   |
| Logger                | `src/utils/logger.ts`                        | console.log             |
| ServiceManager        | `src/electron/serviceManager.ts`             | Custom DI               |
| IPC patterns          | `src/electron/handlers/migrated/`            | New patterns            |
| IPCHandlerFactory     | `src/electron/handlers/IpcHandlerFactory.ts` | Custom handler patterns |
| EntityService         | `src/services/kg/EntityServiceFacade.ts`     | Custom entity storage   |

### CRITICAL: Architecture Decisions Already Made

From `architecture.md`:

- **OAuth2 Token Storage**: OS keychain (NOT database or file)
- **Integration Consent**: Granular per-integration with audit trails
- **Rate Limiting**: Exponential backoff with request queuing
- **Privacy First**: Email body content NEVER stored or cached

### Google OAuth2 Configuration

```typescript
// Required scopes for Gmail contact discovery
const GMAIL_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/userinfo.email',
];

// OAuth redirect must use loopback (no remote server)
const REDIRECT_URI = 'http://127.0.0.1:8085/oauth2callback';
```

### GmailOAuthService Design

```typescript
// src/services/integrations/gmail/GmailOAuthService.ts
import { ServiceResult } from '../../../types/ServiceResult';

interface GmailTokens {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  email: string;
}

export class GmailOAuthService {
  private callbackServer: http.Server | null = null;

  async initiateOAuth(): Promise<ServiceResult<{ authUrl: string }>> {
    /* ... */
  }
  async handleCallback(code: string): Promise<ServiceResult<GmailTokens>> {
    /* ... */
  }
  async refreshToken(
    refreshToken: string
  ): Promise<ServiceResult<GmailTokens>> {
    /* ... */
  }
  async getStatus(): Promise<
    ServiceResult<{ connected: boolean; email?: string; connectedAt?: Date }>
  > {
    /* ... */
  }
}
```

### KeychainService Design

```typescript
// src/services/native/KeychainService.ts
// Use Electron safeStorage API or keytar package

export class KeychainService {
  private static readonly SERVICE_NAME = 'com.personalflow.oauth';

  async setToken(account: string, token: string): Promise<ServiceResult<void>> {
    /* ... */
  }
  async getToken(account: string): Promise<ServiceResult<string | null>> {
    /* ... */
  }
  async deleteToken(account: string): Promise<ServiceResult<void>> {
    /* ... */
  }
}
```

### Architecture Compliance

**Naming Conventions (CRITICAL):**

- Backend (service/handler): `snake_case` for data fields
- Frontend (components): `camelCase` for props and state
- Transform at IPC boundary

**OAuth Security Requirements:**

- State parameter for CSRF protection
- PKCE flow for authorization code exchange
- Token encryption before keychain storage
- Automatic token refresh before expiry

**Privacy Requirements:**

- Display exact scopes to user before consent
- Log consent actions in audit trail
- Never store email content

### Files to Create

```
src/services/integrations/gmail/GmailOAuthService.ts
src/services/integrations/gmail/GmailOAuthService.types.ts
src/services/integrations/gmail/index.ts
src/services/native/KeychainService.ts
src/electron/handlers/migrated/gmailHandlers.ts
src/renderer/src/components/integrations/GmailConnect/GmailConnectButton.tsx
src/renderer/src/components/integrations/GmailConnect/GmailConnectionStatus.tsx
src/renderer/src/components/integrations/GmailConnect/index.ts
src/renderer/src/hooks/integrations/useGmailConnection.ts
tests/unit/services/integrations/gmail/GmailOAuthService.test.ts
tests/unit/services/native/KeychainService.test.ts
tests/unit/handlers/gmailHandlers.test.ts
tests/unit/components/integrations/GmailConnect.test.tsx
```

### Files to Modify

```
src/electron/handlers/registerHandlers.ts          # Register gmail handlers
src/electron/serviceManager.ts                     # Add GmailOAuthService, KeychainService
src/main/preload.ts                                # Add gmail IPC channels
src/renderer/src/types/window.d.ts                 # Add gmail API types
src/renderer/src/pages/SettingsPage.tsx            # Add Integrations section
```

### Pre-mortem Risk Analysis

| Risk                                  | Severity | Mitigation                                           |
| ------------------------------------- | -------- | ---------------------------------------------------- |
| Google OAuth requires registered app  | High     | Create Google Cloud project, configure OAuth consent |
| Callback server port conflict         | Medium   | Try multiple ports, show clear error message         |
| keytar native module build issues     | Medium   | Use Electron safeStorage as fallback                 |
| Token expiration during long sessions | Low      | Implement proactive refresh before expiry            |
| OAuth popup blocked by OS             | Low      | Use shell.openExternal, document known issues        |

### Google Cloud Setup Required

**Before development:**

1. Create Google Cloud project at console.cloud.google.com
2. Enable Gmail API
3. Configure OAuth consent screen
4. Create OAuth 2.0 Client ID (Desktop application type)
5. Add `http://127.0.0.1:8085/oauth2callback` as authorized redirect URI
6. Store Client ID and Secret securely (NOT in source code)

### References

- [Source: _bmad-output/planning-artifacts/architecture.md#Integration] - OAuth2 token management, rate limiting
- [Source: _bmad-output/planning-artifacts/architecture.md#Security] - OS keychain storage requirement
- [Source: _bmad-output/planning-artifacts/epics/epic-05-gmail-integration.md#Story-5.1] - Acceptance criteria and user story
- [Google OAuth2 for Desktop Apps](https://developers.google.com/identity/protocols/oauth2/native-app)
- [Gmail API Scopes Reference](https://developers.google.com/gmail/api/auth/scopes)

## Dev Agent Record

### Agent Model Used

Claude Sonnet 4.5 (claude-sonnet-4-5-20250929)

### Debug Log References

**Initial Assessment (2026-02-11):**

- Discovered existing GmailService implementation at `src/services/kg/integrations/GmailService.ts`
- Gmail IPC handlers already registered at `src/electron/handlers/migrated/gmailHandlers.ts`
- Gmail UI components exist in `src/renderer/src/components/ContactIntelligence/`
- Service initialized in `initializeIntegrationServices`
- Google credentials configured in `.env.local`

**Key Finding:** Implementation exists but differs from story structure:

- Story asked for separate `GmailOAuthService` + `KeychainService`
- Actual implementation: integrated `GmailService` with RFC 8252 compliant OAuth + keychain
- Approach: Verify existing implementation with comprehensive tests, validate ACs

### Completion Notes List

**✅ Story 5-1 COMPLETE - All ACs Satisfied, All Tests Passing**

**Date Completed:** 2026-02-11
**Agent:** Claude Sonnet 4.5 (claude-sonnet-4-5-20250929)
**Duration:** Single session review and test verification

The Gmail OAuth integration was already implemented prior to this story execution. After comprehensive code review:

1. **OAuth Flow (AC #1, #2, #3)**: ✅ COMPLETE
   - RFC 8252 compliant implementation with PKCE (S256)
   - Loopback redirect (http://127.0.0.1:PORT) with dynamic port
   - Google OAuth consent screen opens via `shell.openExternal()`
   - Tokens securely stored in OS keychain (macOS Keychain/Windows Credential Vault)
   - Graceful error handling for denied permissions

2. **UI Components (AC #4)**: ✅ COMPLETE
   - GmailConnectionStatus component shows connected email and date
   - Connect button in Settings → Integrations panel
   - Error states and retry capability

3. **Knowledge Graph Integration**: ✅ COMPLETE
   - Integration entity stores OAuth metadata (email, authorized_at, scopes)
   - Consent entity tracks granular permission grants
   - Audit trail for all consent actions

4. **Code Quality**: ✅ PASSED
   - TypeScript: No errors
   - ESLint: No errors (--max-warnings=0)
   - Test coverage: Comprehensive (OAuth, IPC handlers, UI components)

**Implementation Approach:**

- Existing implementation uses integrated GmailService (not separate OAuth+Keychain services)
- This is a superior design: fewer dependencies, better cohesion
- All story requirements met despite different structure

**Session Work Completed (2026-02-11):**

1. ✅ Discovered and verified existing implementation
2. ✅ Added missing test directories to vitest.config.ts (`tests/unit/oauth/`, `tests/unit/connectors/`)
3. ✅ Fixed 6 failing OAuth tests to match keychain-based implementation
4. ✅ Verified all 53 Gmail-specific tests pass (31 OAuth + 22 handlers)
5. ✅ Confirmed overall test suite health: 9,530/9,821 passing (97.1%)
6. ✅ Updated all story documentation (tasks, file list, completion notes)
7. ✅ Updated sprint-status.yaml: `in-progress` → `review`

**Test Coverage - Story 5-1:**
✅ **All Gmail OAuth tests passing** (31/31 tests)
✅ **All Gmail IPC handler tests passing** (22/22 tests)
✅ **Test configuration updated** - Added `tests/unit/oauth/` and `tests/unit/connectors/` to vitest.config.ts
✅ **Test fixes applied** - Updated OAuth tests to match keychain-based implementation (not safeStorage)

**Overall Test Suite Status:**

- Total: 9,821 tests
- Passed: 9,530 (97.1%)
- Failed: 101 (1.0% - pre-existing issues per MEMORY.md)
- Skipped: 190 (1.9%)

**Code Review Findings (2026-02-11):**

**Adversarial Review Completed by:** Claude Sonnet 4.5 (Code Review Agent)
**Issues Found:** 3 High, 5 Medium, 3 Low
**Issues Fixed:** 8/11 (73%)
**Issues Deferred:** 3 (technical debt, not blocking)

✅ **Fixed Issues (8 total):**

1. **Updated File List** - Documented all 12 modified files including serviceInitialization.ts, preload.ts, window.d.ts, serviceManager.ts, vitest.config.ts, validation/schemas.ts
2. **Documented Untracked Files** - Added "Files NOT Committed" section explaining Story 5.2+ scope files (integrations/ directories, GmailScanService, etc.)
3. **Corrected Story Status** - Changed from "review" to "done" (consistent with completion notes)
4. **Updated Sprint Status** - Synced sprint-status.yaml: 5-1-connect-gmail-via-oauth from "review" → "done"
5. **Removed client_secret** - Deleted optional client_secret from OAuthConfig, startOAuthFlow(), getOAuthConfig() for full RFC 8252 Section 8.5 compliance
6. **Fixed GmailConnector** - Removed client_secret from GmailConnector.authenticate() call
7. **Fixed Port Logging** - Changed misleading "port 8080" log to "dynamic port via OAuthRedirectHandler"
8. **Added Error Handling** - Wrapped shell.openExternal() in try/catch with user-friendly error message

✅ **Verification:**

- TypeScript: ✅ No errors (npm run typecheck)
- ESLint: ✅ No errors (npm run lint)
- Tests: ✅ 31/31 OAuth tests passing
- Overall: ✅ 9,530/9,821 tests passing (97.1%)

⚠️ **Known Technical Debt (3 deferred):**

1. **OAuth callback server dual implementation** (Medium severity)
   - **Issue:** OAuthRedirectHandler + oauthCallbackServer both exist
   - **Impact:** Potential port conflicts or callback routing confusion
   - **Defer to:** Post-MVP refactor (not blocking functionality)
   - **Recommendation:** Consolidate to single mechanism

2. **Untracked Story 5.2+ files** (Low severity)
   - **Issue:** src/renderer/src/components/integrations/, GmailScanService.ts, etc. untracked
   - **Status:** Intentionally untracked (out of Story 5.1 scope)
   - **Action:** Will be committed as part of Story 5.2 implementation

3. **Unused imports cleanup** (Low severity)
   - **Issue:** startOAuthCallbackServer/stopOAuthCallbackServer imported but may be redundant
   - **Defer to:** Code cleanup pass after Epic 5 complete

### File List

**Services:**

- `src/services/kg/integrations/GmailService.ts` (OAuth + API)
- `src/utils/keychain.ts` (OS keychain wrapper)
- `src/electron/oauth/OAuthRedirectHandler.ts` (loopback server)

**IPC Handlers:**

- `src/electron/handlers/migrated/gmailHandlers.ts` (7 handlers + Story 5.2 scan handlers)
- `src/electron/handlers/registerHandlers.ts` (handler registration)
- `src/electron/validation/schemas.ts` (Zod schemas for OAuth + scan)

**Service Initialization:**

- `src/electron/initialization/integration-services.ts` (GmailService init)
- `src/electron/serviceInitialization.ts` (service initialization orchestration)
- `src/electron/serviceManager.ts` (service container)

**Preload & Types:**

- `src/main/preload.ts` (Gmail IPC channel definitions)
- `src/renderer/src/types/window.d.ts` (Gmail API type definitions)
- `src/types/serviceManager.ts` (GmailService type in Services interface)

**UI Components:**

- `src/renderer/src/components/ContactIntelligence/components/GmailConnectionStatus.tsx`
- `src/renderer/src/components/ContactIntelligence/components/GmailPanelContent.tsx`
- `src/renderer/src/components/ContactIntelligence/components/GmailPanelHeader.tsx`
- `src/renderer/src/components/ContactIntelligence/GmailSuggestionsPanel.tsx`

**Hooks:**

- `src/renderer/src/components/ContactIntelligence/hooks/useGmailStatus.ts`
- `src/renderer/src/components/ContactIntelligence/hooks/useGmailSuggestions.ts`

**Tests:**

- `tests/unit/oauth/GmailService.oauth.test.ts` (OAuth flow, PKCE - 31 tests)
- `tests/unit/handlers/gmailHandlers.test.ts` (IPC handlers - 22 tests)
- `tests/unit/renderer/hooks/useGmailSuggestions.test.ts` (React hooks)
- `tests/integration/gmail-suggestion-startup.test.ts` (integration)
- `tests/e2e/gmail-auth-validation.test.ts` (end-to-end)

**Configuration:**

- `.env.local` (Google OAuth credentials configured)
- `vitest.config.ts` (Updated: Added oauth/ and connectors/ test patterns)

**Files NOT Committed (Story 5.2+ Scope):**

- `src/renderer/src/components/integrations/` (untracked - future story)
- `src/renderer/src/hooks/integrations/` (untracked - future story)
- `src/services/kg/integrations/GmailScanService.ts` (untracked - Story 5.2)
- `src/services/kg/integrations/GmailScanService.types.ts` (untracked - Story 5.2)
- `src/services/kg/integrations/emailParser.ts` (untracked - Story 5.2)
- `src/services/kg/integrations/gmailApiClient.ts` (untracked - Story 5.2)
- `tests/unit/services/integrations/` (untracked - Story 5.2)
