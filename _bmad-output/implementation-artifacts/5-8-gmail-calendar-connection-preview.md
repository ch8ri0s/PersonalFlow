# Story 5.8: Gmail & Calendar Connection Preview

Status: done

## Story

As a user,
I want to see my last 5 emails and next 5 calendar events in the AI Configuration panel when Gmail is connected,
So that I can confirm the Gmail/Calendar integration is actually working before relying on AI contact suggestions.

## Context

The AI Configuration right-side panel previously showed contact suggestions (from `gmail:getContactSuggestions`) when Gmail was connected. However, this didn't prove the actual Gmail API connection was live -- suggestions could be stale data from a previous scan stored in the local database. The user requested replacing suggestions with **live Gmail data** (recent emails and upcoming calendar events) as a connection health check.

Calendar events require the `calendar.readonly` OAuth scope, which was not previously included. Users who connected Gmail before this change will need to disconnect and reconnect to grant the new scope.

## Acceptance Criteria

1. **Given** Gmail is connected and authenticated **When** I navigate to the Settings page (AI Configuration panel) **Then** I see a card showing the last 5 emails (sender name, subject, relative date) and a card showing the next 5 calendar events (title, date/time, location)

2. **Given** Gmail is not connected **When** I view the AI Configuration panel **Then** I see a "Connect Gmail" button and a message explaining the integration

3. **Given** Gmail is connected **When** I click "Refresh" **Then** the recent emails and upcoming events are re-fetched from the Gmail/Calendar APIs

4. **Given** Gmail is connected but calendar scope was not previously granted **When** the panel loads **Then** the calendar card shows a helpful error message suggesting to re-connect Gmail for calendar access

5. **Given** the Gmail API returns an error (rate limit, token expired) **When** the panel loads **Then** an error message is displayed in the relevant card without crashing

## Tasks / Subtasks

- [x] Task 1: Add Gmail API functions for email snippets and calendar events
  - [x] 1.1: Add `fetchRecentEmails()` to `gmailApiClient.ts` - fetches message list then metadata (Subject, From, Date) for each
  - [x] 1.2: Add `fetchUpcomingEvents()` to `gmailApiClient.ts` - fetches from Google Calendar API primary calendar
  - [x] 1.3: Add `EmailSnippet` and `CalendarEvent` interfaces to `gmailApiClient.ts`

- [x] Task 2: Add OAuth scope for Google Calendar
  - [x] 2.1: Add `https://www.googleapis.com/auth/calendar.readonly` to `getDefaultOAuthConfig()` in `GmailService.ts`
  - [x] 2.2: Handle 403 Forbidden from Calendar API gracefully (scope not yet granted)

- [x] Task 3: Add IPC handlers for the new endpoints
  - [x] 3.1: Add `gmail:getRecentEmails` handler with Zod validation schema (limit param, max 10, default 5)
  - [x] 3.2: Add `gmail:getUpcomingEvents` handler with Zod validation schema (limit param, max 10, default 5)
  - [x] 3.3: Register both in `gmailHandlers.ts` with rate limiting (10 req/min)
  - [x] 3.4: Add `gmailGetRecentEmailsSchema` and `gmailGetUpcomingEventsSchema` to validation schemas

- [x] Task 4: Rework the AI Configuration panel frontend
  - [x] 4.1: Replace `SuggestionPreview` state/interface with `EmailSnippet[]` and `CalendarEventPreview[]` states
  - [x] 4.2: Replace `loadSuggestionPreview()` with `loadRecentEmails()` and `loadUpcomingEvents()` (called in parallel)
  - [x] 4.3: Extract `RecentEmailsCard` component showing sender, subject, relative date
  - [x] 4.4: Extract `UpcomingEventsCard` component showing event title, date/time, location
  - [x] 4.5: Add helper functions `formatFrom()`, `formatDate()`, `formatEventTime()` for display formatting
  - [x] 4.6: Handle loading, error, and empty states for both cards
  - [x] 4.7: Update disconnected state messaging to reference emails and calendar (not suggestions)
  - [x] 4.8: Ensure ESLint cognitive complexity stays under 15 by extracting sub-components

- [x] Task 5: Testing
  - [x] 5.1: Add unit tests for `fetchRecentEmails()` and `fetchUpcomingEvents()` API client functions
  - [x] 5.2: Add handler tests for `gmail:getRecentEmails` and `gmail:getUpcomingEvents`
  - [x] 5.3: Verify existing Gmail handler tests still pass (23 tests)

## Technical Notes

### New IPC Channels

| Channel | Params | Returns |
|---------|--------|---------|
| `gmail:getRecentEmails` | `{ limit?: number }` (max 10, default 5) | `{ success: boolean; data: EmailSnippet[] }` |
| `gmail:getUpcomingEvents` | `{ limit?: number }` (max 10, default 5) | `{ success: boolean; data: CalendarEvent[] }` |

### EmailSnippet type
```typescript
{ id: string; subject: string; from: string; date: string }
```

### CalendarEvent type
```typescript
{ id: string; summary: string; start: string; end: string; location?: string }
```

### Privacy
- Emails: Only metadata is fetched (Subject, From, Date headers) -- no message bodies
- Calendar: Only event summary, time, and location -- no attendees or descriptions
- All data stays local, never sent to external services

### OAuth Scope Change
- Added `calendar.readonly` to the default OAuth config
- Existing users must disconnect and reconnect to grant the new scope
- Calendar card gracefully handles 403 (scope not granted) with a helpful message

## Files Changed

| File | Change |
|------|--------|
| `src/services/kg/integrations/gmailApiClient.ts` | Added `fetchRecentEmails()`, `fetchUpcomingEvents()`, and related types |
| `src/services/kg/integrations/GmailService.ts` | Added `calendar.readonly` OAuth scope |
| `src/electron/validation/schemas.ts` | Added `gmailGetRecentEmailsSchema`, `gmailGetUpcomingEventsSchema` |
| `src/electron/handlers/migrated/gmailHandlers.ts` | Added `gmail:getRecentEmails` and `gmail:getUpcomingEvents` IPC handlers |
| `src/renderer/src/components/AIAssistant/AIAssistantPanel.tsx` | Rewrote `GmailSyncPanel` with `RecentEmailsCard` + `UpcomingEventsCard` |
| `tests/unit/services/integrations/gmail/gmailApiClientPreview.test.ts` | NEW: 30 unit tests for `fetchRecentEmails()` and `fetchUpcomingEvents()` |
| `tests/unit/handlers/gmailHandlers.test.ts` | Added 15 handler tests for `gmail:getRecentEmails` and `gmail:getUpcomingEvents` |

## Dev Notes

- The `gmail:getStatus` handler was previously called without arguments from the frontend, causing "Invalid input: expected object, received undefined" errors. Fixed by passing `{}`.
- Previous implementation showed `gmail:getContactSuggestions` data which is stored locally -- not a real connection health check. New implementation calls live Gmail/Calendar APIs.

## Dev Agent Record

### Implementation Plan
- Task 5 (Testing): Write comprehensive unit tests for the new API client functions and IPC handler tests using the existing project test patterns (Vitest + vi.mock for node-fetch, factory pattern handler testing).

### Completion Notes
- **Task 5.1**: Created `gmailApiClientPreview.test.ts` with 27 unit tests covering: token validation, empty responses, limit parameters, authorization headers, email snippet mapping, missing headers/dates fallbacks, rate limit errors (429), API errors, and Calendar-specific 403 scope errors.
- **Task 5.2**: Extended `gmailHandlers.test.ts` with 15 handler tests (8 for getRecentEmails, 7 for getUpcomingEvents) covering: service unavailable, no integration, token failure, success paths, limit passthrough, error propagation, and rate limit config verification.
- **Task 5.3**: Ran all 363 Gmail-related tests (14 test files) with 0 failures. Full regression suite: 10,462 tests pass, 0 failures.

## Senior Developer Review (AI)

**Reviewer:** Olivier on 2026-02-15
**Outcome:** Approved with fixes applied

### Findings & Fixes Applied

1. **[HIGH] FIXED** - `fetchRecentEmails` used hardcoded `/users/me/` instead of `GMAIL_SCAN_CONFIG.user_id`. Changed to use config constant for consistency with existing scan functions.

2. **[HIGH] FIXED** - `fetchRecentEmails` did not handle 401 (expired token) at the message-list level. Added 401 handling with `{ status: 401 }` error property, matching the existing pattern in `fetchMessageList`.

3. **[MEDIUM] FIXED** - Metadata fetch in `fetchRecentEmails` silently swallowed 401/429 errors via `Promise.allSettled`. Added `isRateLimitError`/`isAuthError` re-throw in result collection loop, matching the existing `collectBatchResults` pattern.

4. **[MEDIUM] FALSE POSITIVE** - Duplicate i18n keys: upon investigation, the keys are properly namespaced under different top-level sections (`settings`, `suggestions`, `aiPanel`). No conflict.

5. **[MEDIUM] NOTED** - No frontend tests for `GmailSyncPanel`, `RecentEmailsCard`, or `UpcomingEventsCard`. Backend coverage is strong (68 tests). Frontend test gap accepted as low risk for this story.

### Test Impact
- Added 3 new tests to `gmailApiClientPreview.test.ts`: 401 at list level, 401 propagation from metadata, 429 propagation from metadata
- Total story tests: 68 (30 API client + 38 handler) — all pass
- Full regression: 10,518 tests pass, 0 failures

## Change Log

- 2026-02-15: Code review — fixed 3 issues (inconsistent user_id, missing 401 handling, silent error swallowing in metadata batch). Added 3 tests. Full suite: 10,518 tests pass, 0 failures.
- 2026-02-15: Completed Task 5 (Testing) - Added 42 tests (27 API client unit tests + 15 handler tests). All existing Gmail tests (363) continue to pass. Full suite: 10,462 tests pass, 0 failures.
