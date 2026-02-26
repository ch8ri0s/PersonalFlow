# PersonalFLOW LinkedIn Chrome Extension — Design Document

**Date**: 2026-02-26
**Status**: Approved
**Author**: Claude + Olivier

## Summary

A Chrome extension (Manifest V3) that extracts LinkedIn contact data from profile pages and "My Network", sends it to the PersonalFLOW Electron app for import with duplicate detection.

## Decisions

| Aspect | Decision |
|--------|----------|
| Extension type | MV3 popup + content scripts |
| Trigger | Manual — user clicks extension icon |
| Pages supported | Individual profiles (`/in/*`) + My Network |
| Data extracted | Name, headline, title, company, email, phone, location, photo URL, LinkedIn URL |
| Communication | HTTP POST to localhost:8080 (primary) → `com.personalflow.app://` deep link (fallback) |
| Dedup | Leverages PersonalFLOW's existing 3-stage dedup |
| Offline behavior | Queue to `chrome.storage.local`, sync when app available |
| Scraping approach | DOM parsing only — grab what's visible, no API calls |
| Distribution | Bundled with PersonalFLOW |

## Architecture

```
+---------------------------------------------+
|            CHROME EXTENSION                  |
|                                              |
|  Content Script  →  Popup UI  →  Background  |
|  (DOM extract)     (preview)    (HTTP POST)  |
|                                     |        |
+-------------------------------------+--------+
                                      |
                        HTTP POST :8080 (primary)
                        Deep link (fallback)
                                      |
+-------------------------------------+--------+
|          PERSONALFLOW ELECTRON APP           |
|                                              |
|  HTTP Server → ContactWorkflowService        |
|  :8080-8082    • 3-stage dedup               |
|                • Entity + relation create     |
|  Deep link  → open-url handler               |
|  handler       • Parse linkedin/import URL   |
|                • Route to createContact       |
+----------------------------------------------+
```

### Data Flow

1. User navigates to LinkedIn profile (or My Network page)
2. Content script detects page type, extracts visible data from DOM
3. User clicks extension icon → popup opens with extracted data for review
4. User can edit fields, then clicks "Save to PersonalFLOW"
5. Background service worker tries HTTP POST to `localhost:8080/api/linkedin/contact`
6. If PersonalFLOW is offline → opens `com.personalflow.app://linkedin/import?data=<base64>`
7. macOS launches PersonalFLOW, which parses the URL and imports the contact
8. Popup shows result (saved, merged, duplicate warning, or queued for sync)

### Communication Strategy

```
User clicks "Save"
      |
      v
  Try HTTP health check (GET :8080/api/linkedin/health)
      |
  Response?
    /     \
  YES      NO
   |        |
   v        v
 POST      Single contact?
 via HTTP    /       \
   |       YES       NO (batch)
   v        |         |
 Show      Deep link  Queue locally
 result    launch PF  + launch PF via deep link
            |         + sync when HTTP available
            v
         Queue as "pending sync"
         Sync when HTTP available
```

## Chrome Extension Components

### File Structure

```
personalflow-linkedin-extension/
├── manifest.json
├── popup/
│   ├── popup.html
│   ├── popup.css
│   └── popup.js
├── background/
│   └── service-worker.js
├── content/
│   ├── extractor.js             # Individual profile extraction
│   └── network-extractor.js     # My Network page extraction
├── utils/
│   ├── api-client.js            # HTTP + deep link client
│   └── constants.js             # Shared constants
├── icons/
│   ├── icon-16.png
│   ├── icon-32.png
│   ├── icon-48.png
│   └── icon-128.png
└── options/
    ├── options.html
    └── options.js
```

### Permissions

| Permission | Justification |
|-----------|---------------|
| `activeTab` | Access current LinkedIn tab DOM on user click |
| `scripting` | Inject content scripts programmatically |
| `storage` | Save preferences and offline queue |
| `host_permissions: ["https://www.linkedin.com/*"]` | Content scripts on LinkedIn |
| `host_permissions: ["http://localhost:*"]` | POST to PersonalFLOW server |

### Extracted Fields

**Individual Profile** (`linkedin.com/in/*`):

| Field | DOM Source | Required |
|-------|-----------|----------|
| `first_name` + `last_name` | `h1` in profile header | Yes |
| `headline` | Text below name | No |
| `job_title` | Parsed from headline/Experience | No |
| `company` | Parsed from headline/Experience | No |
| `location` | Location text below headline | No |
| `linkedin_url` | `window.location.href` (cleaned) | Yes |
| `profile_photo_url` | Profile photo `img` src | No |
| `email` | Contact info section (if visible) | No |
| `phone` | Contact info section (if visible) | No |

**My Network** (`linkedin.com/mynetwork/*`): Name, headline, profile URL, photo URL only.

### Popup UI Modes

**Mode 1 — Single Profile**: Editable form with all extracted fields, "Save to PersonalFLOW" button.

**Mode 2 — My Network (batch)**: Checklist of visible contacts with select all, "Save N contacts" button. Contacts already in PersonalFLOW shown as disabled with badge.

### States

| State | Display |
|-------|---------|
| Not on LinkedIn | "Navigate to a LinkedIn profile to grab contacts" |
| PersonalFLOW offline | "PersonalFLOW is not running. Click to launch." (deep link) |
| Extracting | Brief spinner |
| Preview | Editable fields + save button |
| Saving | Loading state |
| Saved | Success message |
| Duplicate found | Warning with Merge/Save anyway/Skip options |
| Error | Error message + retry |

## PersonalFLOW Backend Changes

### New API Endpoints

Extend existing OAuth HTTP server (`oauthCallbackServer.ts`, ports 8080-8082):

**`GET /api/linkedin/health`** — Connection check
```json
{ "status": "ok", "version": "1.x" }
```

**`POST /api/linkedin/contact`** — Single contact import
```json
// Request
{
  "contact_data": {
    "first_name": "John",
    "last_name": "Doe",
    "job_title": "Software Engineer",
    "company": "Acme Corp",
    "linkedin_url": "https://www.linkedin.com/in/johndoe",
    "location": "San Francisco, CA",
    "profile_photo_url": "https://media.linkedin.com/...",
    "emails": ["john@acme.com"],
    "phones": ["+1-555-0100"],
    "notes": "Imported from LinkedIn",
    "tags": ["linkedin-import"],
    "source": "linkedin-extension"
  },
  "duplicate_handling": "check"
}

// Success response
{
  "success": true,
  "data": {
    "contact": { "id": "uuid", ... },
    "was_merged": false,
    "duplicates_found": [],
    "is_new": true
  }
}

// Duplicate response
{
  "success": true,
  "data": {
    "contact": null,
    "was_merged": false,
    "duplicates_found": [
      { "id": "uuid", "name": "John Doe", "similarity": 0.92, "match_reason": "linkedin_url" }
    ],
    "is_new": false,
    "action_required": "user_decision"
  }
}
```

**`POST /api/linkedin/contacts/batch`** — Batch import
```json
// Request
{
  "contacts": [ ... ],
  "duplicate_handling": "skip"
}

// Response
{
  "success": true,
  "data": {
    "imported": 2,
    "skipped": 1,
    "duplicates": [{ "name": "Bob K.", "match_reason": "linkedin_url" }],
    "results": [
      { "name": "John Doe", "status": "created" },
      { "name": "Jane Smith", "status": "created" },
      { "name": "Bob K.", "status": "skipped_duplicate" }
    ]
  }
}
```

**`GET /api/linkedin/check?linkedin_url=...`** — Quick duplicate check
```json
{ "exists": true, "contact": { "id": "uuid", "first_name": "John", "last_name": "Doe" } }
```

### Deep Link Handler

Add route to existing `open-url` handler in Electron main process:

```
com.personalflow.app://linkedin/import?data=<base64-encoded-contact-json>
```

Handler parses URL → decodes data → calls `ContactWorkflowService.createContact()`.

### Security

| Concern | Mitigation |
|---------|-----------|
| Origin validation | Accept only `chrome-extension://<id>` and `localhost` |
| Rate limiting | Existing 10 req/60s on createContact |
| Data validation | Zod schema on server side |
| Network exposure | Server listens on localhost only |

## Error Handling & Edge Cases

| Scenario | Handling |
|----------|---------|
| PersonalFLOW not running | Deep link launches app, contact queued locally |
| LinkedIn DOM changes | Multiple fallback selectors, graceful degradation |
| Partial extraction | Show what was found, highlight missing fields |
| Network timeout | 5s timeout, retry button |
| Port conflict | Configurable port in options (8080/8081/8082) |
| Extension without PersonalFLOW | First-run onboarding with download link |
| Multiple LinkedIn tabs | Popup works with active tab only |
| LinkedIn logged out | Detect login page, show message |
| Offline queue full | Max 100 contacts in chrome.storage.local |

## Options Page

- Port configuration (default 8080)
- Connection status indicator
- Auto-tag toggle + default tag
- Offline queue count + sync/clear buttons
- Version info

## Non-Goals

- No LinkedIn API calls (DOM parsing only)
- No automatic scraping (manual trigger only)
- No menu bar widget (future feature)
- No Sales Navigator support (v1)
- No contact enrichment beyond visible data
