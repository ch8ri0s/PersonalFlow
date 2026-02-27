# Story 18.1: Email Content Extraction Pipeline

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a PersonalFlow user,
I want the system to extract and store email body content from my Gmail account locally,
So that AI can analyze my contacts' communication patterns without sending data to external services.

## Acceptance Criteria

### Email Body Fetching

1. **Given** a Gmail account is connected and has synced contacts **When** the user triggers an email content extraction for a contact **Then** the system fetches the last 50 email threads (configurable) involving that contact via the Gmail API **And** extracts plain-text body content from each email (stripping HTML, signatures, and quoted replies) **And** stores each extracted email body as an observation on the contact entity with `observation_type: 'email_content'` and `source: 'gmail_import'`

2. **Given** an email thread contains multiple messages **When** extraction runs **Then** only messages authored by the contact (not the user) are extracted for personality analysis **And** the user's own messages are excluded from the contact's personality corpus

### Observation Storage

3. **Given** the extraction pipeline processes emails **When** an email body is extracted **Then** the observation `data` JSON stores: `{ subject, body_text, sent_at, word_count, thread_id, message_id }` **And** `confidence` is set to 1.0 (raw data, not inference) **And** `observer_type` is set to `'system'`

### Incremental Extraction

4. **Given** extraction has previously run for a contact **When** the user triggers extraction again **Then** only new emails since the last extraction are fetched (incremental, using `last_seen_at` timestamp from the most recent `email_content` observation) **And** duplicate emails are not re-imported (idempotent by `message_id` stored in observation data)

### Rate Limiting & Error Handling

5. **Given** the Gmail API rate limit is reached during extraction **When** a 429 response is received **Then** the pipeline applies exponential backoff (reusing existing rate limit patterns from `gmailApiClient.ts`) **And** progress is reported to the ActivityRegistry with `workflow_type: 'email_content_extraction'`

### Noise Filtering

6. **Given** the extraction pipeline runs **When** it encounters machine-generated emails (noreply, newsletters, automated notifications) **Then** these emails are filtered out using the existing `isHumanEmail()` function from `emailParser.ts` **And** only human-authored emails are stored for personality analysis

### Completion

7. **Given** extraction completes for a contact **When** the pipeline finishes **Then** the total number of emails extracted is reported **And** the contact's `updated_at` timestamp is refreshed **And** an `email_corpus_ready` observation is created on the contact with `observation_type: 'email_corpus_status'` and `data: { emails_extracted: number, last_extraction_at: ISO8601 }`

### IPC Channel

8. **Given** the renderer process calls `personality:extract-emails` with a `contact_id` **When** the handler processes the request **Then** it validates the contact exists and has a linked email entity **And** it looks up the Gmail integration to obtain a valid access token **And** it starts the extraction pipeline **And** returns `ServiceResult<{ activity_id: string }>` for progress tracking

## Tasks / Subtasks

- [ ] Task 1: Add `fetchMessageBody` function to gmailApiClient (AC: #1)
  - [ ] 1.1 Add `fetchMessageBody(accessToken: string, messageId: string): Promise<GmailMessageBody | null>` to `src/services/kg/integrations/gmailApiClient.ts`
  - [ ] 1.2 Call `GET /gmail/v1/users/me/messages/{messageId}` with `format=full` (not `metadata` — need body)
  - [ ] 1.3 Parse MIME parts: extract `text/plain` body, fall back to `text/html` → strip HTML tags
  - [ ] 1.4 Add `fetchBatchBodies(accessToken, messageIds, isCancelled): Promise<GmailMessageBody[]>` with same concurrency control pattern (batch of 10, `Promise.allSettled`)
  - [ ] 1.5 Add types: `GmailMessageBody { id: string, thread_id: string, body_text: string, subject: string, from: string, sent_at: string }`
  - [ ] 1.6 Reuse existing error handling: `isRateLimitError()`, `isAuthError()`, status code attach pattern

- [ ] Task 2: Add email body text cleaning utilities (AC: #1)
  - [ ] 2.1 Create `src/services/kg/integrations/emailBodyParser.ts`
  - [ ] 2.2 Add `stripHtmlTags(html: string): string` — remove all HTML, decode entities
  - [ ] 2.3 Add `stripQuotedReplies(text: string): string` — remove lines starting with `>`, `On ... wrote:` blocks, and `---------- Forwarded message ----------` blocks
  - [ ] 2.4 Add `stripSignatures(text: string): string` — remove content after common signature delimiters (`-- `, `___`, `Sent from my iPhone`, etc.)
  - [ ] 2.5 Add `cleanEmailBody(rawBody: string): string` that chains all three in order: HTML → quotes → signatures
  - [ ] 2.6 Add `countWords(text: string): number` utility

- [ ] Task 3: Create EmailContentExtractionService (AC: #1, #2, #3, #4, #5, #6, #7)
  - [ ] 3.1 Create `src/services/kg/integrations/EmailContentExtractionService.ts` extending `BaseService`
  - [ ] 3.2 Constructor dependencies: `db`, `gmailService` (for access token), `entityService` (for entity/observation queries)
  - [ ] 3.3 Add `async extractEmailContent(contactId: string, options?: { maxThreads?: number }): Promise<ServiceResult<ExtractionResult>>`
  - [ ] 3.4 Implementation flow:
    1. Validate contact exists and is current
    2. Find linked Email entity via `has_email` relation
    3. Get Gmail integration entity and valid access token via `gmailService.getValidAccessToken()`
    4. Determine user's own email (from integration entity `user_email` property) for filtering (AC #2)
    5. Query Gmail API: `q=from:{contactEmail} OR to:{contactEmail}` with `maxResults=50`
    6. Fetch message bodies in batches (Task 1)
    7. For each message: filter by sender (exclude user's own emails per AC #2), run `isHumanEmail()` check (AC #6), clean body text (Task 2)
    8. Check for existing `email_content` observations to avoid duplicates (AC #4)
    9. Store each email as observation (Task 4)
    10. Create/update `email_corpus_status` observation (AC #7)
  - [ ] 3.5 Add rate limit handling: catch `isRateLimitError()` → exponential backoff using existing `RATE_LIMIT_CONFIG` pattern (AC #5)
  - [ ] 3.6 Add cancellation support via `isCancelled()` callback pattern (matching `GmailScanService`)

- [ ] Task 4: Observation creation for email content (AC: #3)
  - [ ] 4.1 Create observation records using direct SQL (matching `CommonRelationshipHooks.logToObservations` pattern):
    ```sql
    INSERT INTO observations (id, entity_id, observed_at, observer_type, observation_type, data, confidence, created_at)
    VALUES (?, ?, ?, 'system', 'email_content', ?, 1.0, ?)
    ```
  - [ ] 4.2 `data` JSON structure: `{ subject: string, body_text: string, sent_at: string, word_count: number, thread_id: string, message_id: string }`
  - [ ] 4.3 Use `globalThis.crypto.randomUUID()` for observation IDs
  - [ ] 4.4 For corpus status observation (AC #7): `observation_type: 'email_corpus_status'`, `data: { emails_extracted: number, last_extraction_at: string }`
  - [ ] 4.5 Wrap all inserts in a transaction for atomicity (use `db.transaction()` pattern)

- [ ] Task 5: ActivityRegistry integration (AC: #5)
  - [ ] 5.1 Add `'email_content_extraction'` to `WorkflowType` union in `src/services/kg/orchestration/ActivityRegistry.types.ts`
  - [ ] 5.2 Add default notification tier: `email_content_extraction: 'toast'` in `WORKFLOW_NOTIFICATION_TIERS`
  - [ ] 5.3 In `EmailContentExtractionService.extractEmailContent()`: register activity with `total_stages: 3` (Fetching → Cleaning → Storing)
  - [ ] 5.4 Update progress: `items_total` = message count, `items_processed` incremented per email
  - [ ] 5.5 Complete or fail activity on finish

- [ ] Task 6: IPC handler registration (AC: #8)
  - [ ] 6.1 Create `src/electron/handlers/migrated/personalityHandlers.ts`
  - [ ] 6.2 Register channel `personality:extract-emails` with Zod schema: `{ contact_id: z.string().uuid() }`
  - [ ] 6.3 Rate limit: `{ maxRequests: 5, windowMs: 60000 }` (prevent abuse)
  - [ ] 6.4 Handler flow: validate contact → get email entity → start extraction → return `{ activity_id }`
  - [ ] 6.5 Register in `registerHandlersWithFactory()` in `registerHandlers.ts` under integration handlers section
  - [ ] 6.6 Add `emailContentExtractionService` to `Services` interface in `src/types/serviceManager.ts` (typed as `EmailContentExtractionService | null`)

- [ ] Task 7: Service initialization wiring (AC: #8)
  - [ ] 7.1 Instantiate `EmailContentExtractionService` in service initialization (alongside other integration services)
  - [ ] 7.2 Wire dependencies: `db`, `gmailService`, `entityService`
  - [ ] 7.3 Set `services.emailContentExtractionService` in the Services container
  - [ ] 7.4 Optional chaining pattern: handler checks `if (!services.emailContentExtractionService)` before use

- [ ] Task 8: Renderer API bridge (AC: #8)
  - [ ] 8.1 Add `personality:extract-emails` to preload API whitelist
  - [ ] 8.2 Add TypeScript type for the channel in the renderer API types

- [ ] Task 9: Tests
  - [ ] 9.1 **emailBodyParser.test.ts** — Unit tests for text cleaning:
    - `stripHtmlTags`: basic HTML, nested tags, HTML entities, empty input
    - `stripQuotedReplies`: `>` prefixed lines, `On DATE wrote:` blocks, forwarded blocks
    - `stripSignatures`: `-- ` delimiter, `___` delimiter, `Sent from` patterns
    - `cleanEmailBody`: full pipeline (HTML → quotes → signatures)
    - `countWords`: normal text, extra whitespace, empty
  - [ ] 9.2 **gmailApiClient.test.ts** — Add tests for `fetchMessageBody`:
    - Successful body fetch (text/plain MIME)
    - HTML fallback (text/html MIME → stripped)
    - Rate limit error (429 → `isRateLimitError` returns true)
    - Auth error (401 → `isAuthError` returns true)
    - `fetchBatchBodies` concurrency and cancellation
  - [ ] 9.3 **EmailContentExtractionService.test.ts** — Integration tests:
    - Successful extraction with mocked Gmail API responses
    - User's own emails excluded (AC #2)
    - Machine-generated emails filtered (AC #6)
    - Incremental extraction skips existing observations (AC #4)
    - Rate limit handling with retry (AC #5)
    - Corpus status observation created on completion (AC #7)
    - Error when contact has no linked email
    - Error when Gmail not connected
  - [ ] 9.4 **personalityHandlers.test.ts** — IPC handler tests:
    - Valid request returns activity_id
    - Invalid contact_id returns validation error
    - Service unavailable returns error

## Dev Notes

### Architecture & Constraints

- **Backend naming**: `snake_case` — `observation_type`, `email_content`, `body_text`, `word_count`, `thread_id`, `message_id`
- **Privacy-first**: Email bodies are fetched and stored locally only. Never transmitted externally.
- **Gmail API scope**: The existing `gmail.readonly` scope is sufficient for fetching message bodies — no additional OAuth scopes needed.
- **Format change**: Current `GmailScanService` fetches with `format=metadata` (headers only). This story adds `format=full` for body access. Both formats coexist — scan uses metadata, extraction uses full.
- **Observation storage**: Direct SQL INSERT (matching `CommonRelationshipHooks.logToObservations` pattern). No `ObservationRepository` exists — follow existing convention.
- **InsightsService.storeInsight() is broken**: Its SQL references columns that don't exist in the observations table schema (`type`, `category`, `content`, `inference_model`, `evidence`). Do NOT use it. Use direct SQL with correct schema columns: `id`, `entity_id`, `observed_at`, `observer_type`, `observation_type`, `data`, `confidence`, `created_at`.

### Gmail API Details for Body Fetching

**Endpoint**: `GET https://gmail.googleapis.com/gmail/v1/users/me/messages/{messageId}?format=full`

**Response structure** (relevant fields):

```json
{
  "id": "message-id",
  "threadId": "thread-id",
  "payload": {
    "mimeType": "multipart/alternative",
    "headers": [
      { "name": "From", "value": "contact@example.com" },
      { "name": "Subject", "value": "Re: Meeting tomorrow" },
      { "name": "Date", "value": "Tue, 25 Feb 2026 10:30:00 -0500" }
    ],
    "parts": [
      {
        "mimeType": "text/plain",
        "body": { "data": "base64url-encoded-text" }
      },
      {
        "mimeType": "text/html",
        "body": { "data": "base64url-encoded-html" }
      }
    ]
  }
}
```

**Body decoding**: `data` field is base64url-encoded (RFC 4648 §5). Decode with:

```typescript
Buffer.from(data, 'base64url').toString('utf-8');
```

**MIME handling priority**:

1. Look for `text/plain` part → use directly
2. Fall back to `text/html` part → strip HTML tags
3. Handle nested `multipart/*` parts recursively
4. If `payload.body.data` exists directly (no parts) → use as-is

**Query for contact-specific emails**: `q=from:{contactEmail} OR to:{contactEmail}`

### Existing Code to Reuse

| Component            | Location                               | What to Reuse                                                  |
| -------------------- | -------------------------------------- | -------------------------------------------------------------- |
| Rate limit config    | `GmailScanService.ts:15-20`            | `RATE_LIMIT_CONFIG` constants                                  |
| Error classification | `gmailApiClient.ts`                    | `isRateLimitError()`, `isAuthError()`                          |
| Token management     | `GmailService.ts`                      | `getValidAccessToken(integrationId)`                           |
| Noise filtering      | `emailParser.ts`                       | `isHumanEmail(email)`, `parseEmailHeader()`                    |
| Activity tracking    | `ActivityRegistryService.ts`           | `registerActivity()`, `updateActivity()`, `completeActivity()` |
| Concurrency control  | `gmailApiClient.ts:fetchBatchMetadata` | Batch-of-10 + `Promise.allSettled` pattern                     |
| Service pattern      | `BaseService.ts`                       | `withErrorHandling()`, `handleError()`                         |
| User email lookup    | `GmailService.ts` integration entity   | `properties.user_email` on Integration entity                  |

### Observation Table Schema (for reference)

```sql
CREATE TABLE observations (
  id TEXT PRIMARY KEY,
  entity_id TEXT NOT NULL,
  observed_at DATETIME NOT NULL,
  observer_type TEXT NOT NULL,       -- 'user' | 'system' | 'intelligence_service'
  observation_type TEXT NOT NULL,    -- 'email_content' (NEW), 'email_corpus_status' (NEW)
  data JSON,                        -- flexible structured data
  confidence REAL DEFAULT 1.0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
)
```

### Indexes on observations table (existing)

```
idx_observations_entity     ON observations(entity_id)
idx_observations_type       ON observations(observation_type)
idx_observations_observed   ON observations(observed_at)
```

### Critical: Determining User's Own Email

The user's email is stored on the Gmail Integration entity:

```typescript
// Find the Gmail integration entity
const integrations = entityService.findEntities({
  type: 'Integration',
  properties: { provider: 'gmail', status: 'connected' },
});
const userEmail = integrations[0]?.properties?.user_email;
```

This is needed to exclude the user's own emails from the personality corpus (AC #2).

### Critical: Finding Contact's Email Address

```typescript
// Traverse has_email relation from contact
const emailRelations = relationshipService.getRelationships(contactId, {
  relation_type: 'has_email',
  is_current: 1,
});
const emailEntity = entityService.getEntity(emailRelations[0].to_entity_id);
const contactEmail = emailEntity.properties.address;
```

### Critical: Incremental Extraction (AC #4)

To determine the last extraction timestamp:

```sql
SELECT MAX(json_extract(data, '$.sent_at')) as last_sent_at
FROM observations
WHERE entity_id = ? AND observation_type = 'email_content'
```

Then pass to Gmail API query: `q=from:{email} OR to:{email} after:{epochSeconds}`

### Project Structure Notes

**New files:**

- `src/services/kg/integrations/EmailContentExtractionService.ts` — Main service
- `src/services/kg/integrations/emailBodyParser.ts` — Email body text cleaning
- `src/electron/handlers/migrated/personalityHandlers.ts` — IPC handler

**Files to modify:**

- `src/services/kg/integrations/gmailApiClient.ts` — Add `fetchMessageBody`, `fetchBatchBodies`
- `src/services/kg/orchestration/ActivityRegistry.types.ts` — Add `email_content_extraction` workflow type
- `src/electron/handlers/registerHandlers.ts` — Wire personality handlers
- `src/types/serviceManager.ts` — Add `emailContentExtractionService` to Services interface
- Service initialization files — Wire new service

**Test files (new):**

- `tests/unit/services/kg/integrations/emailBodyParser.test.ts`
- `tests/unit/services/kg/integrations/EmailContentExtractionService.test.ts`
- `tests/unit/services/kg/integrations/gmailApiClient.fetchMessageBody.test.ts`
- `tests/unit/handlers/personalityHandlers.test.ts`

### References

- [Source: src/services/kg/integrations/gmailApiClient.ts — existing Gmail API functions, error handling, concurrency patterns]
- [Source: src/services/kg/integrations/GmailScanService.ts — scan lifecycle, rate limit config, progress tracking]
- [Source: src/services/kg/integrations/GmailService.ts — OAuth, token management, integration entity schema]
- [Source: src/services/kg/integrations/emailParser.ts — isHumanEmail(), parseEmailHeader(), noise filtering]
- [Source: src/services/kg/orchestration/ActivityRegistryService.ts — registerActivity(), updateActivity(), completeActivity()]
- [Source: src/services/kg/orchestration/ActivityRegistry.types.ts — WorkflowType union, NotificationTier]
- [Source: src/database/migrations/20251001000000-create-kg-core-tables.ts — observations table schema]
- [Source: src/services/kg/intelligence/InsightsService.ts — storeInsight() BROKEN (wrong SQL columns), avoid]
- [Source: src/electron/handlers/ipcHandlerFactory.ts — factory.register() pattern]
- [Source: src/electron/handlers/registerHandlers.ts — handler registration wiring]

## Dev Agent Record

### Agent Model Used

{{agent_model_name_version}}

### Debug Log References

### Completion Notes List

### File List
