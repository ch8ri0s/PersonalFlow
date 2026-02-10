# Story 5.2: Discover Contacts from Gmail

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want the system to discover contacts from my email history,
So that I can populate my Knowledge Graph without manual entry.

## Acceptance Criteria

1. **Given** Gmail is connected **When** I initiate contact discovery **Then** the system scans my email headers for contact information **And** I see progress ("Scanning 1,247 emails...")

2. **Given** the scan is in progress **When** contacts are found **Then** they are extracted with name and email address **And** the scan processes at least 100 contacts per minute

3. **Given** privacy mode is enabled **When** contact discovery runs **Then** only email metadata (sender, recipient, date) is processed **And** email body content is NEVER stored or cached locally **And** this is clearly communicated in the privacy settings

4. **Given** the scan completes **When** contacts have been discovered **Then** discovered contacts appear in the Suggestions Inbox **And** I see a summary ("Found 247 contacts from Gmail")

5. **Given** the same email address appears multiple times **When** processing contacts **Then** only one suggestion is created per unique email

## Tasks / Subtasks

- [ ] Task 1: Create GmailScanService (AC: #1, #2, #5)
  - [ ] 1.1: Create `src/services/integrations/gmail/GmailScanService.ts`
  - [ ] 1.2: Implement Gmail API client initialization with OAuth tokens
  - [ ] 1.3: Implement `messages.list()` pagination to scan all emails
  - [ ] 1.4: Extract sender/recipient from email headers only (From, To, Cc)
  - [ ] 1.5: Implement deduplication by unique email address
  - [ ] 1.6: Track last scan timestamp for incremental scanning (Story 5.6)

- [ ] Task 2: Create SuggestionService for AI suggestions (AC: #4, #5)
  - [ ] 2.1: Create `src/services/kg/SuggestionService.ts`
  - [ ] 2.2: Implement `createSuggestion()` for new contact suggestions
  - [ ] 2.3: Implement `getSuggestions()` with filtering and pagination
  - [ ] 2.4: Implement `dismissSuggestion()` with "don't suggest again" tracking
  - [ ] 2.5: Add suggestion source tracking (gmail, manual, etc.)

- [ ] Task 3: Create Gmail scan IPC handlers (AC: #1, #4)
  - [ ] 3.1: Add `gmail:scan:start` handler to initiate scan
  - [ ] 3.2: Add `gmail:scan:progress` event for real-time progress updates
  - [ ] 3.3: Add `gmail:scan:cancel` handler for user cancellation
  - [ ] 3.4: Add `gmail:scan:status` handler to check ongoing scan state
  - [ ] 3.5: Add Zod validation for all new handlers

- [ ] Task 4: Create scan progress UI (AC: #1, #4)
  - [ ] 4.1: Create `src/renderer/src/components/integrations/GmailScan/` directory
  - [ ] 4.2: Create `GmailScanProgress.tsx` with progress bar and email count
  - [ ] 4.3: Create `GmailScanSummary.tsx` showing discovery results
  - [ ] 4.4: Add cancel button with confirmation
  - [ ] 4.5: Show estimated time remaining based on scan rate

- [ ] Task 5: Implement privacy-first scanning (AC: #3)
  - [ ] 5.1: Use `format=metadata` in Gmail API calls (no body content)
  - [ ] 5.2: Add privacy mode setting to control scan behavior
  - [ ] 5.3: Display clear privacy notice before scan starts
  - [ ] 5.4: Log audit entry for scan initiation
  - [ ] 5.5: Verify no email body data reaches local storage

- [ ] Task 6: Optimize scan performance (AC: #2)
  - [ ] 6.1: Implement batch fetching (100 messages per API call)
  - [ ] 6.2: Use worker thread for email header parsing
  - [ ] 6.3: Implement request queuing to respect rate limits
  - [ ] 6.4: Add exponential backoff for rate limit errors
  - [ ] 6.5: Cache scan progress for resume on interruption

- [ ] Task 7: Test coverage
  - [ ] 7.1: Unit tests for GmailScanService
  - [ ] 7.2: Unit tests for SuggestionService
  - [ ] 7.3: Unit tests for gmail scan handlers
  - [ ] 7.4: Component tests for scan progress UI
  - [ ] 7.5: Integration test for end-to-end scan flow (mocked Gmail API)

## Dev Notes

### DO NOT REINVENT - These Already Exist

| What                    | Location                                     | Use Instead Of            |
| ----------------------- | -------------------------------------------- | ------------------------- |
| ServiceResult pattern   | `src/types/ServiceResult.ts`                 | Custom error handling     |
| Logger                  | `src/utils/logger.ts`                        | console.log               |
| GmailOAuthService       | Story 5.1 creates this                       | New OAuth implementation  |
| AISuggestionRepository  | `src/repositories/AISuggestionRepository.ts` | Custom suggestion storage |
| Progress tracking hooks | `src/renderer/src/hooks/ai/`                 | Custom progress patterns  |

### CRITICAL: Architecture Decisions Already Made

From `architecture.md`:

- **Privacy First**: Email body content NEVER stored or cached
- **Gmail API Rate Limits**: Exponential backoff, request queuing, quota monitoring
- **Scan Speed Target**: At least 100 contacts per minute (NFR-P requirement)
- **Metadata Only**: Use `format=metadata` to only fetch headers

### Gmail API Configuration

```typescript
// Gmail API metadata-only request
const GMAIL_SCAN_CONFIG = {
  userId: 'me',
  maxResults: 100, // Batch size per request
  format: 'metadata', // Headers only, no body
  metadataHeaders: ['From', 'To', 'Cc', 'Date'],
};

// Rate limit handling
const RATE_LIMIT_CONFIG = {
  initialBackoff: 1000, // 1 second
  maxBackoff: 60000, // 60 seconds
  maxRetries: 5,
};
```

### GmailScanService Design

```typescript
// src/services/integrations/gmail/GmailScanService.ts
import { ServiceResult } from '../../../types/ServiceResult';

interface ScanProgress {
  total_emails: number;
  scanned_emails: number;
  discovered_contacts: number;
  status: 'scanning' | 'completed' | 'cancelled' | 'error';
  started_at: Date;
  estimated_remaining_seconds?: number;
}

interface DiscoveredContact {
  email: string;
  name?: string;
  first_seen_at: Date;
  occurrence_count: number;
}

export class GmailScanService {
  async startScan(options?: {
    incremental?: boolean;
  }): Promise<ServiceResult<void>> {
    /* ... */
  }
  async cancelScan(): Promise<ServiceResult<void>> {
    /* ... */
  }
  async getProgress(): Promise<ServiceResult<ScanProgress>> {
    /* ... */
  }
  async getDiscoveredContacts(): Promise<ServiceResult<DiscoveredContact[]>> {
    /* ... */
  }

  // Internal methods
  private async fetchEmailBatch(
    pageToken?: string
  ): Promise<gmail_v1.Schema$Message[]> {
    /* ... */
  }
  private extractContacts(
    message: gmail_v1.Schema$Message
  ): DiscoveredContact[] {
    /* ... */
  }
  private deduplicateContacts(
    contacts: DiscoveredContact[]
  ): DiscoveredContact[] {
    /* ... */
  }
}
```

### Email Header Parsing

```typescript
// Parse email address from header value
// Handles: "John Doe <john@example.com>", "john@example.com", "<john@example.com>"
function parseEmailHeader(header: string): { email: string; name?: string }[] {
  const EMAIL_REGEX =
    /(?:"?([^"<>]*)"?\s*)?<?([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})>?/g;
  // Implementation...
}
```

### Architecture Compliance

**Naming Conventions (CRITICAL):**

- Backend fields: `snake_case` (discovered_at, occurrence_count, email_address)
- Frontend props: `camelCase` (discoveredAt, occurrenceCount, emailAddress)
- Transform at IPC boundary

**Privacy Requirements (CRITICAL):**

- NEVER fetch email body content
- NEVER store raw email data locally
- Only extract: sender email, sender name, date
- Audit log all scan operations

**Performance Requirements:**

- Process 100+ contacts per minute
- Batch API requests (100 messages per call)
- Show progress every 1 second

### Dependency on Story 5.1

This story requires Story 5.1 (Connect Gmail via OAuth) to be complete:

- GmailOAuthService must be working
- OAuth tokens must be retrievable from keychain
- Token refresh must be implemented

### Files to Create

```
src/services/integrations/gmail/GmailScanService.ts
src/services/integrations/gmail/GmailScanService.types.ts
src/services/integrations/gmail/emailParser.ts
src/services/kg/SuggestionService.ts
src/services/kg/SuggestionService.types.ts
src/renderer/src/components/integrations/GmailScan/GmailScanProgress.tsx
src/renderer/src/components/integrations/GmailScan/GmailScanSummary.tsx
src/renderer/src/components/integrations/GmailScan/index.ts
src/renderer/src/hooks/integrations/useGmailScan.ts
tests/unit/services/integrations/gmail/GmailScanService.test.ts
tests/unit/services/integrations/gmail/emailParser.test.ts
tests/unit/services/kg/SuggestionService.test.ts
tests/unit/components/integrations/GmailScan.test.tsx
```

### Files to Modify

```
src/electron/handlers/migrated/gmailHandlers.ts    # Add scan handlers
src/electron/serviceManager.ts                     # Add GmailScanService, SuggestionService
src/main/preload.ts                                # Add scan IPC channels
src/renderer/src/types/window.d.ts                 # Add scan API types
```

### Pre-mortem Risk Analysis

| Risk                                  | Severity | Mitigation                                       |
| ------------------------------------- | -------- | ------------------------------------------------ |
| Gmail API quota exceeded              | High     | Implement quota tracking, warn user before limit |
| Large mailboxes (100K+ emails)        | High     | Incremental scanning, progress persistence       |
| Rate limit errors mid-scan            | Medium   | Exponential backoff, automatic retry             |
| Memory issues with large contact sets | Medium   | Stream processing, batch database inserts        |
| User closes app during scan           | Low      | Persist progress, resume on next launch          |

### Gmail API Quota Limits

**Default quotas (per user):**

- 250 quota units per user per second
- messages.list = 5 units per request
- messages.get = 5 units per request (metadata only)

**Practical limit:** ~50 messages/second = 3000 messages/minute

### References

- [Source: _bmad-output/planning-artifacts/architecture.md#Gmail API rate limits] - Rate limiting strategy
- [Source: _bmad-output/planning-artifacts/epics.md#Story-5.2] - Acceptance criteria
- [Source: Story 5.1 (5-1-connect-gmail-via-oauth.md)] - OAuth dependency
- [Gmail API messages.list](https://developers.google.com/gmail/api/reference/rest/v1/users.messages/list)
- [Gmail API messages.get](https://developers.google.com/gmail/api/reference/rest/v1/users.messages/get)

## Dev Agent Record

### Agent Model Used

{{agent_model_name_version}}

### Debug Log References

### Completion Notes List

### File List
