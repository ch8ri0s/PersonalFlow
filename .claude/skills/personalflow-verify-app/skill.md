---
name: personalflow-verify-app
description: Use when you need to manually verify PersonalFlow features work in the running Electron app. Drives the app via Chrome DevTools MCP, runs through key user flows, and asserts correct state.
allowed-tools: Read, Bash, mcp__chrome-devtools__*, mcp__plugin_playwright_playwright__*
---

# PersonalFlow App Verification

Drive the running PersonalFlow Electron app through key user flows and verify correct behavior.

## Prerequisites

- PersonalFlow must be running (`npm run dev`)
- The app exposes a remote debugging port at **9222** (enabled in `src/main/index.ts` for dev builds)

## Connecting via Chrome DevTools MCP

**Step 1** — Navigate to the debug index to discover pages:

```
mcp__chrome-devtools__navigate_page(url="http://localhost:9222/json")
mcp__chrome-devtools__evaluate_script(function="() => document.body.innerText")
```

The JSON response lists all debuggable targets. Find the one with `"title": "PersonalFLOW"` — its `id` is needed for step 2.

**Step 2** — Select the PersonalFLOW renderer page by index:

```
mcp__chrome-devtools__list_pages()   // find the index of the PersonalFLOW page
mcp__chrome-devtools__select_page(pageId=<index>)
```

> Note: The `select_page` pageId is the **1-based index** from `list_pages`, NOT the hex page ID from the JSON endpoint.

**Step 3** — Verify `window.kg` is available (confirms you're in the Electron renderer, not a browser tab):

```javascript
mcp__chrome-devtools__evaluate_script(function="() => typeof window.kg")
// Should return "object", not "undefined"
```

> **Important**: `window.kg` is only available in the Electron renderer webContents (injected by the preload script). If you land on `localhost:3003` directly it will be `undefined` — use `list_pages` + `select_page` instead of `navigate_page` to reach the renderer.

## Calling IPC from DevTools Console

All KG operations are available via `window.kg.*`:

```javascript
// Create entity
await window.kg.entity.create({
  type: 'Contact',
  data: { first_name: 'Test', last_name: 'User' },
});

// Create relation
await window.kg.relation.create({
  from: '<id>',
  to: '<id>',
  type: 'tagged_with',
});

// Get entity
await window.kg.entity.get({ id: '<id>' });

// List by type
await window.kg.entity.getByType({ type: 'Tag', lightweight: true });

// Batch relations
await window.kg.relation.getBatch({ entity_ids: ['<id1>', '<id2>'] });
```

## When I Activate

- After implementing a feature, to verify it works end-to-end
- When debugging a UI bug that tests don't catch
- When user says "verify", "check the app", "does it work", or "test it manually"

## Verification Flows

See [flows/](flows/) for step-by-step verification scripts.

### Quick Smoke Test

1. Connect via Chrome DevTools MCP (see above)
2. Evaluate `typeof window.kg` — must be `"object"`
3. Navigate to Dashboard via click or URL hash — verify no console errors
4. Navigate to Contacts — verify list renders
5. Create a contact via IPC or UI — verify it appears in list
6. Delete the contact — verify it disappears

### Graph Tag Layout Verification

Connect to app, navigate to the relationship graph, then:

```javascript
// 1. Create test data
const ts = Date.now();
const tag1 = await window.kg.entity.create({
  type: 'Tag',
  data: { name: `VIP-${ts}` },
});
const tag2 = await window.kg.entity.create({
  type: 'Tag',
  data: { name: `Lead-${ts}` },
});
const c1 = await window.kg.entity.create({
  type: 'Contact',
  data: { first_name: 'Alice', last_name: 'A' },
});
const c2 = await window.kg.entity.create({
  type: 'Contact',
  data: { first_name: 'Bob', last_name: 'B' },
});
const c3 = await window.kg.entity.create({
  type: 'Contact',
  data: { first_name: 'Carol', last_name: 'C' },
});
const co1 = await window.kg.entity.create({
  type: 'Company',
  data: { name: `Acme-${ts}` },
});

// 2. Link contacts to tags (Contact → Tag via tagged_with)
await window.kg.relation.create({
  from: c1.data.id,
  to: tag1.data.id,
  type: 'tagged_with',
});
await window.kg.relation.create({
  from: c2.data.id,
  to: tag1.data.id,
  type: 'tagged_with',
});
await window.kg.relation.create({
  from: c3.data.id,
  to: tag2.data.id,
  type: 'tagged_with',
});
await window.kg.relation.create({
  from: c1.data.id,
  to: co1.data.id,
  type: 'works_at',
});

// 3. Reload graph and switch to Tag Linked mode
// Then set Min Connections to All / 1+ / 2+ and verify:
// All:  3 tags visible (VIP, Lead, any pre-existing)
// 1+:   VIP (2 contacts) + Lead (1 contact) visible; empty tags hidden
// 2+:   only VIP (2 contacts) visible; Lead + empty hidden
```

**Expected layout in tag mode:**

- Tags band at TOP (positive Y in Sigma coords)
- Contacts band in MIDDLE (Y=0)
- Companies band at BOTTOM (negative Y)
- Nodes spread horizontally with ≥30 unit gap (no overlap)
- Camera auto-fits to show all 3 bands

### Contact CRUD Flow

See [flows/contact-crud.md](flows/contact-crud.md)

### Relationship Flow

See [flows/relationship-flow.md](flows/relationship-flow.md)

### Search & Deduplication Flow

See [flows/search-dedup.md](flows/search-dedup.md)

## Console Snippets

Force welcome/onboarding screen:

```javascript
await window.kg.user.updateOnboarding(0, false);
location.reload();
```

Check entity count by type:

```javascript
await window.kg.entity
  .getByType({ type: 'Contact', lightweight: true })
  .then((r) =>
    console.log('contacts:', (r.data?.entities || r.data || []).length)
  );
```

Read graph node positions (for layout debugging):

```javascript
// Paste in DevTools console while on graph view
// Uses React DevTools fiber hack to read graphology state
const fiber = document.querySelector(
  '[data-testid="sigma-canvas-container"]'
)?._reactFiber;
// Or inspect window.__SIGMA__ if exposed
```

## Gotchas

- `window.kg` is **only available in the Electron renderer** (injected via preload). A plain browser tab at `localhost:3003` won't have it — use `select_page` to land in the correct Electron context.
- The remote debugging port **9222** is only active in dev mode (`NODE_ENV !== 'production'`).
- Soft-deleted entities have `is_current = 0` but still exist in DB.
- Toast notifications appear briefly — capture state before they dismiss.
- IPC calls go through `window.kg.*` — call them directly in DevTools for debugging.
- Multi-step modals: data only saves when `handleNext()` is called, not on field change.
- `tagged_with` relation direction: **Contact is `from`**, Tag is `to`. Reversed is also stored but the primary direction matters for filter logic.
- Graph `mirrorState.seedEdgesLoaded` resets to `false` on every graph instance change (mode switch). The filter effect guards on this flag before running.
