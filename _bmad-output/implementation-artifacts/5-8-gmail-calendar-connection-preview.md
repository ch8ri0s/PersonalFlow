# Story 5.8: Gmail & Calendar Connection Preview

Status: in-progress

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

- [ ] Task 5: Testing
  - [ ] 5.1: Add unit tests for `fetchRecentEmails()` and `fetchUpcomingEvents()` API client functions
  - [ ] 5.2: Add handler tests for `gmail:getRecentEmails` and `gmail:getUpcomingEvents`
  - [ ] 5.3: Verify existing Gmail handler tests still pass (23 tests)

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

## Dev Notes

- The `gmail:getStatus` handler was previously called without arguments from the frontend, causing "Invalid input: expected object, received undefined" errors. Fixed by passing `{}`.
- Previous implementation showed `gmail:getContactSuggestions` data which is stored locally -- not a real connection health check. New implementation calls live Gmail/Calendar APIs.
