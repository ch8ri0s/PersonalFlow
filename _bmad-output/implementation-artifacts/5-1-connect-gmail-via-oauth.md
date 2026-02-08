# Story 5.1: Connect Gmail via OAuth

Status: ready-for-dev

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

- [ ] Task 1: Create GmailOAuthService (AC: #1, #2, #3)
  - [ ] 1.1: Create `src/services/integrations/gmail/GmailOAuthService.ts`
  - [ ] 1.2: Implement OAuth2 authorization URL generation with required scopes
  - [ ] 1.3: Set up local HTTP server for OAuth callback (loopback redirect)
  - [ ] 1.4: Implement token exchange (authorization code → access/refresh tokens)
  - [ ] 1.5: Handle OAuth errors and user cancellation gracefully

- [ ] Task 2: Create KeychainService for secure token storage (AC: #2)
  - [ ] 2.1: Create `src/services/native/KeychainService.ts`
  - [ ] 2.2: Implement `setCredential(service, account, password)` using keytar or safeStorage
  - [ ] 2.3: Implement `getCredential(service, account)` for token retrieval
  - [ ] 2.4: Implement `deleteCredential(service, account)` for token removal
  - [ ] 2.5: Add encryption layer for tokens before keychain storage

- [ ] Task 3: Create Gmail integration IPC handlers (AC: #1, #2, #3, #4)
  - [ ] 3.1: Create `src/electron/handlers/migrated/gmailHandlers.ts`
  - [ ] 3.2: Implement `gmail:connect` handler to initiate OAuth flow
  - [ ] 3.3: Implement `gmail:status` handler to check connection state
  - [ ] 3.4: Implement `gmail:disconnect` handler (prep for Story 5.5)
  - [ ] 3.5: Add Zod validation schemas for all handlers

- [ ] Task 4: Create GmailConnect UI components (AC: #1, #3, #4)
  - [ ] 4.1: Create `src/renderer/src/components/integrations/GmailConnect/` directory
  - [ ] 4.2: Create `GmailConnectButton.tsx` with loading/connected states
  - [ ] 4.3: Create `GmailConnectionStatus.tsx` showing email and connection date
  - [ ] 4.4: Create error handling UI for denied permissions
  - [ ] 4.5: Add connection status to Integrations settings panel

- [ ] Task 5: Create integration consent tracking (AC: #4)
  - [ ] 5.1: Create GmailIntegration entity type in KG schema
  - [ ] 5.2: Store connection metadata (connected_at, email, scopes granted)
  - [ ] 5.3: Create audit log entry for consent actions
  - [ ] 5.4: Implement consent verification before any Gmail API calls

- [ ] Task 6: Test coverage
  - [ ] 6.1: Unit tests for GmailOAuthService
  - [ ] 6.2: Unit tests for KeychainService (mocked keytar)
  - [ ] 6.3: Unit tests for gmail IPC handlers
  - [ ] 6.4: Component tests for GmailConnect UI
  - [ ] 6.5: Integration test for full OAuth flow (mocked Google endpoints)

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
- [Source: _bmad-output/planning-artifacts/epics.md#Story-5.1] - Acceptance criteria and user story
- [Google OAuth2 for Desktop Apps](https://developers.google.com/identity/protocols/oauth2/native-app)
- [Gmail API Scopes Reference](https://developers.google.com/gmail/api/auth/scopes)

## Dev Agent Record

### Agent Model Used

{{agent_model_name_version}}

### Debug Log References

### Completion Notes List

### File List
