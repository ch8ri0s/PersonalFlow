# Story 5.6: Refresh Gmail Import

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want to re-scan Gmail for new contacts from recent emails,
So that I can keep my Knowledge Graph current.

## Acceptance Criteria

1. **Given** Gmail is connected **When** I click "Refresh" or "Scan for new contacts" **Then** the system scans emails received since the last scan **And** only new contacts are added to the Suggestions Inbox

2. **Given** a refresh scan runs **When** an email address already exists in my Knowledge Graph **Then** it is not added as a new suggestion

3. **Given** the OAuth token has expired **When** I try to refresh **Then** I am prompted to re-authenticate with Gmail **And** after re-auth, the refresh proceeds normally

4. **Given** Gmail API rate limits are reached **When** the scan is running **Then** the scan pauses and resumes automatically with exponential backoff **And** I see a status message about the rate limit

## Tasks / Subtasks

- [ ] Task 1: Implement incremental scanning (AC: #1)
  - [ ] 1.1: Store last successful scan timestamp in database
  - [ ] 1.2: Add `after:` query parameter to Gmail API calls
  - [ ] 1.3: Only process emails received after last scan
  - [ ] 1.4: Update last scan timestamp on successful completion
  - [ ] 1.5: Handle first-time scan (no previous timestamp)

- [ ] Task 2: Implement duplicate detection (AC: #2)
  - [ ] 2.1: Check extracted email against existing KG contacts
  - [ ] 2.2: Check against pending suggestions
  - [ ] 2.3: Check against dismissed email blocklist
  - [ ] 2.4: Skip duplicates before creating suggestion
  - [ ] 2.5: Log skip reasons for debugging

- [ ] Task 3: Handle token expiration (AC: #3)
  - [ ] 3.1: Detect 401 Unauthorized from Gmail API
  - [ ] 3.2: Attempt token refresh using refresh_token
  - [ ] 3.3: If refresh fails, trigger re-authentication flow
  - [ ] 3.4: Resume scan after successful re-auth
  - [ ] 3.5: Update stored tokens after refresh

- [ ] Task 4: Implement rate limit handling (AC: #4)
  - [ ] 4.1: Detect 429 Too Many Requests from Gmail API
  - [ ] 4.2: Parse Retry-After header if present
  - [ ] 4.3: Implement exponential backoff (1s, 2s, 4s, 8s, max 60s)
  - [ ] 4.4: Show "Rate limited, retrying in Xs" status
  - [ ] 4.5: Resume scan after backoff completes

- [ ] Task 5: Create refresh UI (AC: #1, #4)
  - [ ] 5.1: Add "Refresh" button to Gmail integration panel
  - [ ] 5.2: Show last scan timestamp
  - [ ] 5.3: Show "Scanning new emails since [date]" progress
  - [ ] 5.4: Show rate limit status when applicable
  - [ ] 5.5: Disable refresh button during active scan

- [ ] Task 6: Implement scan state persistence (AC: #1)
  - [ ] 6.1: Save scan progress to database
  - [ ] 6.2: Resume interrupted scans on app restart
  - [ ] 6.3: Track page token for Gmail API pagination
  - [ ] 6.4: Handle scan state cleanup on cancel

- [ ] Task 7: Add IPC handlers
  - [ ] 7.1: Add `gmail:refresh` handler
  - [ ] 7.2: Add `gmail:scan:last-timestamp` handler
  - [ ] 7.3: Update `gmail:scan:progress` for rate limit status
  - [ ] 7.4: Add Zod validation for new handlers

- [ ] Task 8: Test coverage
  - [ ] 8.1: Unit tests for incremental scanning logic
  - [ ] 8.2: Unit tests for duplicate detection
  - [ ] 8.3: Unit tests for token refresh flow
  - [ ] 8.4: Unit tests for rate limit handling
  - [ ] 8.5: Integration test for full refresh flow

## Dev Notes

### DO NOT REINVENT - These Already Exist

| What                  | Location                                               | Use Instead Of             |
| --------------------- | ------------------------------------------------------ | -------------------------- |
| ServiceResult pattern | `src/types/ServiceResult.ts`                           | Custom error handling      |
| GmailScanService      | `src/services/integrations/gmail/GmailScanService.ts`  | New scan implementation    |
| GmailOAuthService     | `src/services/integrations/gmail/GmailOAuthService.ts` | Custom OAuth handling      |
| SearchServiceFacade   | `src/services/kg/SearchServiceFacade.ts`               | Custom duplicate detection |
| SuggestionService     | `src/services/kg/SuggestionService.ts`                 | Custom suggestion handling |

### CRITICAL: Architecture Decisions Already Made

From `architecture.md`:

- **Gmail API Rate Limits**: Exponential backoff, request queuing, quota monitoring
- **Token Refresh**: Automatic refresh before expiry, re-auth on failure
- **Incremental Sync**: Use `after:` date filter for efficient scanning
- **Duplicate Detection**: Check KG, pending suggestions, and blocklist

### Incremental Scan Query

```typescript
// Gmail API query for incremental scan
const query = lastScanTimestamp
  ? `after:${Math.floor(lastScanTimestamp.getTime() / 1000)}`
  : undefined; // Full scan if no previous timestamp

// Example: after:1706140800 (epoch seconds)
```

### Scan State Schema

```sql
-- Store scan state for resume capability
CREATE TABLE IF NOT EXISTS gmail_scan_state (
  id INTEGER PRIMARY KEY DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'idle',  -- idle, scanning, paused, completed
  started_at TEXT,
  last_page_token TEXT,  -- For Gmail pagination resume
  emails_scanned INTEGER DEFAULT 0,
  contacts_found INTEGER DEFAULT 0,
  last_error TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS gmail_scan_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  started_at TEXT NOT NULL,
  completed_at TEXT,
  emails_scanned INTEGER NOT NULL,
  contacts_discovered INTEGER NOT NULL,
  contacts_skipped_duplicate INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL  -- completed, cancelled, error
);
```

### Rate Limit Handler

```typescript
// src/services/integrations/gmail/rateLimitHandler.ts
interface RateLimitConfig {
  initialBackoff: number; // 1000ms
  maxBackoff: number; // 60000ms
  backoffMultiplier: number; // 2
}

async function withRateLimitRetry<T>(
  operation: () => Promise<T>,
  config: RateLimitConfig,
  onRateLimit?: (retryIn: number) => void
): Promise<T> {
  let backoff = config.initialBackoff;

  while (true) {
    try {
      return await operation();
    } catch (error) {
      if (isRateLimitError(error)) {
        const retryAfter = parseRetryAfter(error) || backoff;
        onRateLimit?.(retryAfter);
        await sleep(retryAfter);
        backoff = Math.min(
          backoff * config.backoffMultiplier,
          config.maxBackoff
        );
      } else {
        throw error;
      }
    }
  }
}
```

### Token Refresh Flow

```typescript
// src/services/integrations/gmail/GmailOAuthService.ts
async refreshTokenIfNeeded(): Promise<ServiceResult<boolean>> {
  const tokenInfo = await this.getStoredToken();

  if (!tokenInfo) {
    return ServiceResult.failure('NO_TOKEN', 'Gmail not connected');
  }

  // Refresh if expiring within 5 minutes
  if (tokenInfo.expires_at < Date.now() + 5 * 60 * 1000) {
    try {
      const newTokens = await this.refreshToken(tokenInfo.refresh_token);
      await this.storeTokens(newTokens);
      return ServiceResult.success(true);
    } catch (error) {
      // Refresh failed, need re-authentication
      return ServiceResult.failure('REFRESH_FAILED', 'Re-authentication required');
    }
  }

  return ServiceResult.success(false); // No refresh needed
}
```

### Architecture Compliance

**Naming Conventions (CRITICAL):**

- Backend: `snake_case` (last_scan_at, emails_scanned, page_token)
- Frontend: `camelCase` (lastScanAt, emailsScanned, pageToken)

**Performance Requirements:**

- Incremental scans should be fast (only new emails)
- Rate limit backoff should not block UI
- Progress updates every 1 second

**Privacy Requirements:**

- Only scan email headers (not body)
- Duplicate check must not leak data

### Dependency on Previous Stories

- **Story 5.1**: OAuth with token refresh must be working
- **Story 5.2**: Base scan functionality must exist
- **Story 5.3**: Company extraction must be integrated
- **Story 5.4**: Suggestions Inbox must be ready for new suggestions

### Files to Create

```
src/services/integrations/gmail/rateLimitHandler.ts
src/database/migrations/YYYYMMDD-add-gmail-scan-state.ts
tests/unit/services/integrations/gmail/rateLimitHandler.test.ts
tests/unit/services/integrations/gmail/incrementalScan.test.ts
```

### Files to Modify

```
src/services/integrations/gmail/GmailScanService.ts    # Add incremental logic
src/services/integrations/gmail/GmailOAuthService.ts   # Add token refresh
src/electron/handlers/migrated/gmailHandlers.ts        # Add refresh handler
src/renderer/src/components/integrations/GmailConnect/GmailConnectionStatus.tsx  # Add refresh UI
```

### Pre-mortem Risk Analysis

| Risk                                           | Severity | Mitigation                                       |
| ---------------------------------------------- | -------- | ------------------------------------------------ |
| Token refresh fails during scan                | High     | Pause scan, prompt re-auth, resume after         |
| Rate limit backoff too aggressive              | Medium   | Use reasonable limits, show clear status         |
| Scan state corrupted                           | Medium   | Validate state on load, reset if invalid         |
| Timezone issues with after: query              | Low      | Use UTC epoch seconds, test across timezones     |
| Large gap since last scan (millions of emails) | Medium   | Add date range limit, warn user about long scans |

### Gmail API Query Optimization

```typescript
// Optimize query for better performance
const queryParams = {
  userId: 'me',
  q: lastScanTimestamp ? `after:${epochSeconds}` : undefined,
  maxResults: 100, // Batch size
  includeSpamTrash: false, // Skip spam/trash
  format: 'metadata', // Headers only
  metadataHeaders: ['From', 'To', 'Cc', 'Date'],
};
```

### References

- [Source: _bmad-output/planning-artifacts/epics.md#Story-5.6] - Acceptance criteria
- [Source: _bmad-output/planning-artifacts/architecture.md#Gmail API rate limits] - Rate limiting
- [Source: Story 5.2 (5-2-discover-contacts-from-gmail.md)] - Base scan implementation
- [Gmail API Search Query](https://developers.google.com/gmail/api/guides/filtering)
- [OAuth2 Token Refresh](https://developers.google.com/identity/protocols/oauth2/web-server#offline)

## Dev Agent Record

### Agent Model Used

{{agent_model_name_version}}

### Debug Log References

### Completion Notes List

### File List
