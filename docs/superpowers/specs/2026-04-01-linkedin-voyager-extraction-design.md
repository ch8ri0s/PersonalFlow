# LinkedIn Job/Company Extraction — Voyager API Interceptor Design

**Date:** 2026-04-01
**Status:** Approved
**Scope:** Chrome extension (`extensions/linkedin/`)

## Problem

The existing `extractCurrentExperience()` function uses DOM heuristics to extract job title and company from LinkedIn profile pages. LinkedIn uses fully obfuscated, deploy-time-generated CSS class names and two distinct layout variants (single-role, grouped multi-role), causing extraction to fail in multiple ways depending on profile layout: empty fields, partial fills, or duration/employment-type strings polluting the title field.

## Goal

Reliably extract `job_title` and `company` for the current/most-recent position from any LinkedIn profile, with low ongoing maintenance burden.

## Approach: Voyager API Interception (primary) + DOM (fallback)

Inject a MAIN-world content script that wraps `XMLHttpRequest` and `fetch` to intercept LinkedIn's internal Voyager API responses. The structured JSON is far more reliable than DOM parsing. The existing DOM extractor runs unchanged as a fallback for cases where no Voyager call is observed (cached SPA navigation).

## Architecture

### New file: `content/voyager-interceptor.js`

- Injected with `world: "MAIN"` via `chrome.scripting.executeScript` so it wraps the same XHR/fetch instances LinkedIn's React app uses
- Watches for requests whose URL contains `/voyager/api/identity/dash/profiles`
- On match: clones fetch response (or reads XHR `responseText`), parses JSON, extracts fields, writes to `window.__pf_voyager_data`
- Entire script wrapped in try/catch — any failure leaves `__pf_voyager_data` unset, triggering DOM fallback silently
- ~80 lines

**Fields extracted from Voyager JSON:**
| Voyager field | Maps to |
|---|---|
| `firstName` | `first_name` |
| `lastName` | `last_name` |
| `headline` | `headline` |
| First current position `title` | `job_title` |
| First current position `companyName` | `company` |
| Company logo URL | `company_logo_url` |

"Current position" = first entry in `positionView.elements` (or `profilePositionGroups`) where `timePeriod.endDate` is absent.

### Modified: `content/extractor.js`

At the top of `extractProfileData()`, check for `window.__pf_voyager_data`:
- If present: map Voyager fields directly to `data.*`, skip DOM name/headline/job/company extraction, delete `window.__pf_voyager_data`
- If absent: existing DOM extraction runs unchanged for all fields

Fields always extracted from DOM regardless of Voyager data: `linkedin_url`, `profile_photo_url`, `email`, `phone`, `location`.

### Modified: `background/service-worker.js`

In `handleExtraction()`, inject `voyager-interceptor.js` (MAIN world) before `extractor.js` (ISOLATED world):

```js
await chrome.scripting.executeScript({
  target: { tabId },
  files: ['content/voyager-interceptor.js'],
  world: 'MAIN',
});

await chrome.scripting.executeScript({
  target: { tabId },
  files: ['content/extractor.js'],
});
```

### Not changed: `manifest.json`

No new permissions required. `scripting` already covers MAIN world injection. Version bump only.

## Data Flow

```
LinkedIn page loads
  → voyager-interceptor.js wraps XHR/fetch (MAIN world)
  → LinkedIn calls /voyager/api/identity/dash/profiles?...
  → interceptor captures response → writes window.__pf_voyager_data

User clicks popup
  → service worker injects voyager-interceptor.js (MAIN world)
  → service worker injects extractor.js (ISOLATED world)
  → extractor checks window.__pf_voyager_data
      present  → maps structured fields (job_title, company clean)
      absent   → DOM extraction runs as today
  → result written to window.__personalflow_extraction_result
  → service worker polls and reads result
```

## Fallback Chain

| Failure scenario | Behaviour |
|---|---|
| Interceptor throws at inject time | DOM extraction runs, user unaffected |
| Profile already cached (no new Voyager call) | `__pf_voyager_data` absent → DOM fallback |
| Voyager JSON schema changes | Parse throws → caught → DOM fallback |
| DOM fallback produces garbage | Partially filled fields, user fixes manually (same as today) |

## Maintenance

The only breaking change scenario is LinkedIn renaming the Voyager endpoint away from `/voyager/api/identity/dash/profiles`. This endpoint has been stable for 3+ years. If it changes: update one URL substring in `voyager-interceptor.js`. No other maintenance expected.

Logs follow existing `[PersonalFLOW]` prefix convention:
- `[PersonalFLOW] Voyager data captured: firstName lastName`
- `[PersonalFLOW] Voyager interceptor error: <msg>` (on parse failure)
- `[PersonalFLOW] Using Voyager data` / `[PersonalFLOW] Voyager data absent — using DOM`

## Files Changed

| File | Change |
|---|---|
| `extensions/linkedin/content/voyager-interceptor.js` | New (~80 lines) |
| `extensions/linkedin/content/extractor.js` | ~15 lines (priority check at top of `extractProfileData`) |
| `extensions/linkedin/background/service-worker.js` | ~8 lines (inject interceptor before extractor) |
| `extensions/linkedin/manifest.json` | Version bump only |

## Out of Scope

- Background/passive interception (interceptor runs on-demand when popup opens)
- Normalizing job titles to categories (raw title only)
- Any changes to the popup UI or API server
