---
name: personalflow-verify-app
description: Use when you need to manually verify PersonalFlow features work in the running Electron app. Drives the app via Playwright or Chrome DevTools MCP, runs through key user flows, and asserts correct state.
allowed-tools: Read, Bash, mcp__chrome-devtools__*, mcp__plugin_playwright_playwright__*
---

# PersonalFlow App Verification

Drive the running PersonalFlow Electron app through key user flows and verify correct behavior.

## Prerequisites

- PersonalFlow must be running (`npm run dev`)
- Either Chrome DevTools MCP or Playwright MCP must be connected

## When I Activate

- After implementing a feature, to verify it works end-to-end
- When debugging a UI bug that tests don't catch
- When user says "verify", "check the app", "does it work", or "test it manually"

## Verification Flows

See [flows/](flows/) for step-by-step verification scripts.

### Quick Smoke Test

1. Navigate to Dashboard — verify it loads without errors
2. Navigate to Contacts — verify list renders
3. Create a new contact — verify it appears in list
4. Search for the contact — verify search returns it
5. Delete the contact (soft delete) — verify it disappears

### Contact CRUD Flow

See [flows/contact-crud.md](flows/contact-crud.md)

### Relationship Flow

See [flows/relationship-flow.md](flows/relationship-flow.md)

### Search & Deduplication Flow

See [flows/search-dedup.md](flows/search-dedup.md)

## Manual Testing Snippets

Force welcome/onboarding screen (run in DevTools console):

```javascript
await window.kg.user.updateOnboarding(0, false);
location.reload();
```

Check entity count by type:

```javascript
await window.kg.invoke('kg:entity:list', {
  entity_type: 'Contact',
  page: 1,
  page_size: 1,
});
```

## Gotchas

- PersonalFlow runs on a custom Electron port — check DevTools connection
- Soft-deleted entities have `is_current = 0` but still exist in DB
- Toast notifications appear briefly — capture state before they dismiss
- IPC calls go through `window.kg.invoke()` — you can call these directly in console for debugging
- Multi-step modals: data only saves when `handleNext()` is called, not on field change
