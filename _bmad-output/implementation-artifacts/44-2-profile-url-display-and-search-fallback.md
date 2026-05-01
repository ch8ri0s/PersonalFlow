# Story 44.2: Profile-URL-Based Display + Search Fallback

Status: ready-for-dev

## Story

As a PersonalFLOW user,
I want the LinkedIn tab to load the contact's stored LinkedIn URL if one exists, and otherwise open a LinkedIn search pre-filled with the contact's name and company,
so that I can find and view the right LinkedIn profile in one or two clicks without typing anything.

**Epic context:** Epic 44 adds an in-app LinkedIn profile-tab feature with three stories. Story 44.1 (`ready-for-dev`) lays the foundation: the tab shell, the `LinkedinTabBrowserService` main-process service, the `kg:linkedin-tab:*` IPC channels, the persistent partition `persist:linkedin-tab`, the connect-flow empty state, and a connected-state placeholder. **Story 44.2 fills in that connected-state placeholder** with actual profile loading + search fallback + a "Save URL to contact" action.

**Hard dependency:** Story 44.1 must be complete. 44.2 calls `service.navigate(url)` and reads `service.getCurrentUrl()` from the API authored in 44.1's Task 2.

**Audience:** End user. Visible in the LinkedIn tab on every contact whose detail page is opened with a connected LinkedIn session.

**Privacy boundary (still display-only):** This story only navigates the BrowserView and reads `webContents.getURL()` for the "Save URL" action. **No DOM extraction.** That's reserved for Story 44.3's opt-in diff.

## Acceptance Criteria

1. **AC1 — Direct profile load when URL is stored.** When the user opens a contact whose entity has a populated `linkedin_url` field (snake_case backend / `linkedinUrl` camelCase frontend), and the LinkedIn tab activates with a connected session, the BrowserView loads the stored URL directly — no intermediate state, no search step. URL is canonicalised before loading: ensure `https://` prefix, strip trailing slash differences only (do not rewrite path segments).

2. **AC2 — People-search fallback when URL is missing.** When the user opens a contact whose entity has NO `linkedin_url`, and the LinkedIn tab activates with a connected session, the BrowserView loads `https://www.linkedin.com/search/results/people/?keywords=<query>` where `<query>` is `<first_name> <last_name> <current_company>` URL-encoded (`encodeURIComponent` semantics: spaces → `%20` or `+`, accents/apostrophes preserved correctly, etc.). If the contact has no current company (no active `works_at` relation), the company token is omitted from the query and the URL is built from name only. If the contact has no last name, only first name is sent.

3. **AC3 — "Current company" derivation.** "Current company" is derived from the contact's most recent active employment: a `works_at` relation where `is_current = true`. Use the existing query path documented in Dev Notes (don't reinvent). If multiple active employments exist (rare but valid), use the one with the most recent `valid_from` timestamp. The chosen company entity's `name` property is used as the search keyword.

4. **AC4 — Tab chrome reflects current URL.** The tab chrome (the React component surrounding the BrowserView, NOT the BrowserView itself) shows a small "current URL" indicator that updates as the user navigates inside LinkedIn (via the `'navigation'` event already exposed by `LinkedinTabBrowserService.on(...)` per 44.1 Task 2.5). Render only the path portion (e.g. `linkedin.com/in/jane-doe`) rather than the full URL, for compactness. Use i18n key `linkedinTab.chrome.currentUrlLabel`.

5. **AC5 — "Save this URL to contact" action.** The tab chrome shows a "Save this URL to contact" button (i18n key `linkedinTab.chrome.saveUrl.cta`). It is **enabled only** when `service.getCurrentUrl()` matches the LinkedIn profile URL pattern `^https:\/\/(?:www\.)?linkedin\.com\/in\/[^/?#]+\/?$` AND the URL differs from the contact's currently-stored `linkedin_url` (no-op if identical). Disabled state has a tooltip explaining why (i18n keys `linkedinTab.chrome.saveUrl.disabled.notProfile` / `linkedinTab.chrome.saveUrl.disabled.alreadySaved`).

6. **AC6 — Save with no prior URL: direct write.** When the user clicks "Save this URL to contact" and the contact has NO existing `linkedin_url`, the URL is persisted via the existing `kg:entity:update` IPC channel (target field `linkedin_url`) — no confirmation modal, no destructive-action protection. A toast confirms success (i18n key `linkedinTab.chrome.saveUrl.toast.success`). An observation is recorded on the contact: `linkedin_url linked from LinkedIn search on <ISO timestamp> by user`. Observation source: `linkedin_tab_save_2026-04-27`.

7. **AC7 — Save with existing URL: confirmation modal.** When the user clicks "Save this URL to contact" and the contact already has a `linkedin_url` that differs from the current BrowserView URL, show a `ConfirmationModal` (`variant='warning'`, NOT `'danger'` — overwriting a URL is reversible by re-saving) with:
   - Title (i18n key `linkedinTab.chrome.saveUrl.confirmOverwrite.title`)
   - Body showing **both** URLs side-by-side: existing stored URL labelled "Currently saved" and new URL labelled "About to save"
   - Confirm action (i18n key `linkedinTab.chrome.saveUrl.confirmOverwrite.confirm`)
   - Cancel action

   Only on explicit confirm does the `kg:entity:update` write happen and the success toast + observation fire (same as AC6). Cancel = no-op, modal closes, BrowserView unchanged.

8. **AC8 — "Search instead" action.** The tab chrome shows a secondary "Search instead" button (i18n key `linkedinTab.chrome.searchInstead.cta`) that re-navigates the BrowserView to the people-search URL from AC2 — useful when the stored URL is wrong or LinkedIn moved the profile. Visible only when the contact has a stored `linkedin_url` AND the BrowserView is currently displaying it (or any descendent navigation from it). Hidden when already on the search results page.

9. **AC9 — Navigation does NOT auto-save.** When the user clicks links inside the BrowserView and the URL changes, the new URL does NOT automatically save to the contact. The "Save URL" button transitions from disabled to enabled (per AC5 conditions), but the actual write requires the explicit user click. Verify with a test that simulates 5 in-page navigations — `kg:entity:update` is called 0 times.

10. **AC10 — Focus management when navigating.** When the user clicks "Search instead" or "Save URL", focus returns to the action button (or, in the modal case, focus moves into the modal per existing `ConfirmationModal` accessibility pattern). After modal close, focus returns to the "Save URL" button. (NFR-LT4)

11. **AC11 — i18n + a11y.** All chrome strings use `useTranslation()` (NFR-LT3). All buttons have accessible names (NFR-LT4). The current-URL indicator has `aria-live="polite"` so screen readers announce navigation. The tooltip on disabled buttons is accessible via keyboard (focus → wait → tooltip appears, follows existing project tooltip convention).

12. **AC12 — Additive architecture (NFR-LT5).** No modifications to existing services in `src/services/`. All new logic lives in: the existing 44.1-authored `LinkedinTabBrowserService` (extended with at most one new method — see Tasks), the existing 44.1-authored `LinkedInTab.tsx` component (extended), the existing `kg:linkedin-tab:*` channel namespace (extended with at most one new channel — see Tasks), and one new utility for query building. The existing `kg:entity:update` channel is reused as-is.

## Tasks / Subtasks

- [ ] **Task 1 — Extend `LinkedinTabBrowserService`** (AC: 1, 2, 4, 9)
  - [ ] 1.1 Add a `navigateToContactProfile({ linkedinUrl, searchQuery }: { linkedinUrl?: string, searchQuery?: string })` method. If `linkedinUrl` is provided, call existing `navigate(canonicaliseLinkedInUrl(linkedinUrl))`. Else if `searchQuery` is provided, call `navigate(buildPeopleSearchUrl(searchQuery))`. Else throw — caller must provide one.
  - [ ] 1.2 Reuse the existing `'navigation'` event listener (added in 44.1 Task 2.5). No new event needed — the event already fires on every `did-navigate` / `did-navigate-in-page`.
  - [ ] 1.3 Use small URL helpers in `src/electron/services/linkedinTabUrls.ts` (new file): `canonicaliseLinkedInUrl(input: string): string` and `buildPeopleSearchUrl(query: string): string`. Both are pure string functions, fully unit-testable, no Electron deps.

- [ ] **Task 2 — One new IPC channel for "save URL"** (AC: 6, 7)
  - [ ] 2.1 No new channel for navigation — the renderer triggers navigation via the existing `kg:linkedin-tab:attach` channel by passing `{ contactId }` in 44.1 Task 3.2. Extend the `attach` handler to read the contact's `linkedin_url` and current employment (see Task 3) on attach and call `service.navigateToContactProfile(...)`. This means: **no new IPC channel for the navigation logic — it happens server-side as part of attach**.
  - [ ] 2.2 No new channel for "save URL" either — it reuses the existing `kg:entity:update` channel. The renderer calls `kg:entity:update` directly from the LinkedIn tab component via the existing renderer-side IPC operations file `src/renderer/src/ipc/operations/entityOperations.ts`. **Net new channels in this story: 0.** (This is intentional — keeps NFR-LT5 strict.)
  - [ ] 2.3 **One small extension** to the existing `kg:linkedin-tab:status` channel (added in 44.1): include `currentUrl` already (already in 44.1 AC, double-check it's wired). No new channel; just verify the field is populated post-44.1.

- [ ] **Task 3 — Main-process: read contact + employment on attach** (AC: 1, 2, 3)
  - [ ] 3.1 In the existing `kg:linkedin-tab:attach` handler (authored in 44.1 Task 3.2 at `src/electron/handlers/migrated/linkedinTabHandlers.ts`), after the existing logic that handles "is signed in?", add the contact-resolution branch:
    - Look up the contact entity by `contactId` via the existing `EntityServiceFacade` (or `EntityRepository` directly — match 44.1's approach).
    - Read `linkedin_url` from the entity's properties (snake_case backend field).
    - If absent: derive `currentCompany` by querying current `works_at` relations for the contact (see Dev Notes for the exact query path). Build `searchQuery = [first_name, last_name, currentCompanyName].filter(Boolean).join(' ')`.
    - Call `service.navigateToContactProfile({ linkedinUrl: storedUrl, searchQuery })`.
  - [ ] 3.2 Edge cases: contact deleted between IPC call and resolution → reject the channel call with a structured error (i18n-friendly error code `LINKEDIN_TAB_CONTACT_NOT_FOUND`); no first OR last name → fall through to "search by whatever name parts exist"; no name parts at all → use just the company name as search query, OR if no company either, navigate to `linkedin.com/feed` (the user can manually search). Document each in handler comments.

- [ ] **Task 4 — Renderer: tab chrome around the BrowserView** (AC: 4, 5, 8, 10, 11)
  - [ ] 4.1 In `src/renderer/src/components/ContactDetail/tabs/LinkedInTab.tsx` (file authored in 44.1), replace the connected-state placeholder with the actual chrome layout:
    - Top bar: current-URL indicator (path-only, `aria-live="polite"`) + action buttons row.
    - Action buttons: "Save this URL to contact", "Search instead", "Sign out" (already exists from 44.1 AC11).
    - BrowserView container `<div ref={containerRef} />` (already exists from 44.1) fills remaining space.
  - [ ] 4.2 Subscribe to navigation events. Path: emit a renderer-side IPC event from main process when `service.on('navigation', ...)` fires (e.g. push events through `webContents.send('linkedin-tab:navigation', { url })`). The component listens to this event via the existing renderer IPC events module `src/renderer/src/ipc/events/linkedinEvents.ts` — actually, **prefer creating a sibling file** `src/renderer/src/ipc/events/linkedinTabEvents.ts` to keep Epic 44 cleanly separated from the Epic 35 plugin's `linkedinEvents.ts`.
  - [ ] 4.3 "Save URL" button enable/disable state: derive from `currentUrl` (from event subscription) + `contact.linkedinUrl` (from contact data the parent already provides). Use the same regex as in main process (consider exporting the regex from `src/electron/services/linkedinTabUrls.ts` and importing in renderer — both contexts share TypeScript via vite/electron-builder; verify by checking how 44.1's URL pattern is shared).
  - [ ] 4.4 "Search instead" button: emits an IPC call. **Decision:** add ONE new channel here, `kg:linkedin-tab:navigate-search` (params: `{ contactId }`), which on main side rebuilds the search URL from the contact's name+company and calls `service.navigateToContactProfile({ searchQuery })`. This violates "0 new channels" from Task 2 — that's fine, it's a single deliberate addition. Update the channels list and validation schemas accordingly.

- [ ] **Task 5 — Save flow with confirmation modal** (AC: 5, 6, 7, 11)
  - [ ] 5.1 On "Save URL" click: read `currentUrl` (from state) and `contact.linkedinUrl` (existing prop). If `contact.linkedinUrl` is null/undefined → call `kg:entity:update` directly (AC6 path). If present and differs → open `ConfirmationModal` (AC7 path). If present and identical → button should already be disabled per AC5; defensive no-op if reached.
  - [ ] 5.2 Use the existing `ConfirmationModal` component at `src/renderer/src/ui/ConfirmationModal.tsx` with `variant='warning'`. Pass i18n-keyed strings.
  - [ ] 5.3 On confirm: call `kg:entity:update` via the existing `entityOperations.ts` operation. Payload: `{ entityId: contactId, properties: { linkedin_url: currentUrl } }`. After success: emit toast (existing toast pattern), record an observation via existing `kg:entity:update` (the entity-update flow already emits observations — verify, don't add a parallel write).
  - [ ] 5.4 Error handling: if `kg:entity:update` rejects, show error toast (i18n key `linkedinTab.chrome.saveUrl.toast.error`) and leave BrowserView unchanged.

- [ ] **Task 6 — i18n keys** (AC: 4, 5, 7, 8, 11)
  - [ ] 6.1 Extend the `linkedinTab` namespace in `src/renderer/src/i18n/locales/en.json` AND `fr.json` (parity required) with the keys listed in Dev Notes below.
  - [ ] 6.2 Add these keys to `tests/setup/vitest.setup.ts` per project memory (component tests fall through to "key as value" otherwise).

- [ ] **Task 7 — Tests** (AC: all)
  - [ ] 7.1 Unit test: `tests/unit/electron/linkedinTabUrls.test.ts` — pure-function tests for `canonicaliseLinkedInUrl` (handles missing `https://`, trailing slash variants) and `buildPeopleSearchUrl` (encodes spaces, accents, apostrophes; handles empty company). Aim for 100% branch coverage on these two helpers — they're pure and small.
  - [ ] 7.2 Unit test: extend `tests/unit/electron/linkedinTabBrowserService.test.ts` (file from 44.1) with cases for `navigateToContactProfile({ linkedinUrl })` and `navigateToContactProfile({ searchQuery })` — assert the underlying `webContents.loadURL` is called with the correctly-built URL.
  - [ ] 7.3 Unit test: extend `tests/unit/electron/handlers/linkedinTabHandlers.test.ts` (or create) — mock `EntityServiceFacade` + `RelationRepository`. Test the `attach` handler's three branches: (a) contact has `linkedin_url` → service called with URL, (b) no URL but has current company → service called with search query including company, (c) no URL and no company → service called with name-only search query.
  - [ ] 7.4 Unit test: extend `tests/unit/renderer/components/ContactDetail/LinkedInTab.test.tsx` (file from 44.1) with: rendering the chrome with URL indicator + action buttons; "Save URL" enabled/disabled state under three scenarios; clicking "Save" with no existing URL writes via `kg:entity:update` and shows success toast; clicking "Save" with existing different URL opens `ConfirmationModal`; cancelling the modal does not call `kg:entity:update`; confirming the modal does call it.
  - [ ] 7.5 E2E test: `tests/e2e/linkedin-tab-profile-load.spec.ts` (Playwright). Two flows: (1) open a seeded contact with `linkedin_url` set → BrowserView loads that URL; (2) open a seeded contact without `linkedin_url` but with current employment → BrowserView loads search URL containing first+last+company. Use Playwright's network interception to assert the URLs without actually hitting linkedin.com.
  - [ ] 7.6 Verify AC9 explicitly: a test that fakes 5 in-page `navigation` events and asserts `kg:entity:update` is invoked 0 times.

## Dev Notes

### Why this story is mostly wiring

Story 44.1 already does the hard parts: BrowserView lifecycle, partition isolation, sandbox config, sign-in detection, IPC factory wiring, sign-out flow. **44.2 is glue code:** add one URL-derivation step on attach, render some chrome buttons, plumb a save-URL action through existing entity-update infrastructure. The new code surface is small. The tests are larger than the implementation, which is the right ratio for a UI feature.

### Critical reuse — do not reinvent

- **URL canonicalisation / LinkedIn URL regex.** A LinkedIn URL validator already exists at `src/renderer/src/utils/linkedinEnrichment.ts` (line 54, supports multiple formats — patterns at lines 66–73). **Reuse it** in the renderer. For the main-process side (in `linkedinTabUrls.ts`), if the patterns are simple enough, duplicate as a frozen string regex; if not, refactor `linkedinEnrichment.ts` to export a shared util (acceptable change — it's a utility, not an Epic 12 service).
- **Backend URL validator.** A simpler validator lives at `src/utils/contactValidation.ts:69`. Use this in the main-process path if you don't want to share `linkedinEnrichment.ts`. Pick one, don't add a third.
- **`linkedin_url` field reads.** The frontend already reads `linkedinUrl` from contact entities (e.g. `src/renderer/src/components/contact/StreamlinedContactAdvanced.tsx` lines 33–41 displays it in a form input). The transformer layer handles snake_case ↔ camelCase. From the renderer, treat the field as `contact.linkedinUrl`.
- **Entity update IPC.** Channel `kg:entity:update` is at `src/electron/handlers/migrated/entityHandlers.ts` lines 108–150. **Use as-is** — do not create a parallel write path.
- **Form-update hook.** `useStreamlinedContactForm` at `src/renderer/src/hooks/domain/useStreamlinedContactForm.ts:31` shows how the project updates a single contact field. Borrow the pattern (local state → submit → IPC call → toast).
- **`works_at` relation + `is_current` filter.** `ContactHydrationService.ts` lines 488–502 shows how to fetch a contact's current employment: query `works_at` relations for the contact, filter `is_current = true`. From the main-process attach handler, prefer calling the existing facade method on `EntityServiceFacade` or `RelationRepository.getCurrentEmployment(contactId)` if it exists. If not, replicate the filter pattern from `ContactHydrationService.ts:488–502` directly — but encapsulate it in a small helper so 44.3's diff (which also needs current employment) can reuse it.
- **`ConfirmationModal`.** `src/renderer/src/ui/ConfirmationModal.tsx` accepts `variant='warning'|'danger'|'info'`. Use `'warning'` for the overwrite case (URL replacement is reversible), NOT `'danger'`.

### URL pattern (canonical, must match across main and renderer)

```ts
// src/electron/services/linkedinTabUrls.ts
export const LINKEDIN_PROFILE_URL_PATTERN =
  /^https:\/\/(?:www\.)?linkedin\.com\/in\/[^/?#]+\/?$/;
```

This matches Story 44.1 AC5's pattern for "logged-in URL detection" only by coincidence — they're different concerns. **Keep them as separate exports** (the connected-detection pattern is broader and includes `feed`, `mynetwork`, etc.; this pattern is narrower — profile pages only).

### People-search URL construction

LinkedIn's people search format (verified 2026-04-27, may shift — keep tested):

```
https://www.linkedin.com/search/results/people/?keywords=<encoded>
```

Use `encodeURIComponent` (NOT `encodeURI`) on the query string. Spaces become `%20`. Apostrophes (e.g. "O'Brien") become `%27`. Accents survive in their UTF-8 byte form (`é` → `%C3%A9`). Test with: `Olivier`, `Schaer`, `O'Brien`, `François`, `李雷`. All five must produce a URL that, if pasted into a real browser, returns valid LinkedIn search results.

### Architecture Decision: extending vs. duplicating 44.1's service

Story 44.1's `LinkedinTabBrowserService` already has a `navigate(url: string)` method (Task 2.1). 44.2 adds **one** new method `navigateToContactProfile(...)` that wraps `navigate` with URL-building logic. **Do not** route URL building through the renderer — keep it in the main process so the IPC call is a clean `{ contactId }` rather than `{ contactId, prebuiltUrl }`. The main process owns URL construction; the renderer owns presentation.

### Channel namespacing reminder

All new channels stay under `kg:linkedin-tab:*` (e.g. the new `kg:linkedin-tab:navigate-search` from Task 4.4). **Do not** mix with `linkedin:*` (Epic 35 plugin's namespace). Add Zod schemas for the new channel in `src/electron/validation/schemas.ts` under the existing `linkedinTab` namespace from 44.1.

### Privacy boundary check

Story 44.2 introduces:

- One read of `webContents.getURL()` (top-level URL only, public information about which page is open).
- One write to `contact.linkedin_url` via existing entity-update path (with user confirmation when overwriting).

**No DOM extraction. No `webContents.executeJavaScript`. No reading of page content.** That stays reserved for Story 44.3, which will introduce explicit consent UX. If during implementation you find yourself reaching for `executeJavaScript` to "improve" the search experience (e.g. auto-pick a likely profile from search results), STOP — that's Story 44.3's territory by design.

### Required new i18n keys (en.json + fr.json)

```json
"linkedinTab": {
  "chrome": {
    "currentUrlLabel": "Current page",
    "saveUrl": {
      "cta": "Save this URL to contact",
      "disabled": {
        "notProfile": "Open a LinkedIn profile to enable saving",
        "alreadySaved": "This URL is already saved on the contact"
      },
      "confirmOverwrite": {
        "title": "Replace saved LinkedIn URL?",
        "currentLabel": "Currently saved",
        "newLabel": "About to save",
        "confirm": "Replace URL"
      },
      "toast": {
        "success": "LinkedIn URL saved to contact",
        "error": "Couldn't save the LinkedIn URL. Please try again."
      }
    },
    "searchInstead": {
      "cta": "Search instead"
    }
  }
}
```

These extend (not replace) the keys 44.1 added under `linkedinTab.{tabLabel,connect,connected,errors}`.

### Files NOT to touch

- `src/plugins/linkedin/**` — Epic 35 plugin. Don't modify.
- `extensions/linkedin/**` — Chrome extension. Don't modify.
- `src/renderer/src/utils/linkedinEnrichment.ts` — only touch if **refactoring** an existing util to be shared with `linkedinTabUrls.ts`; do not add new logic here.
- `src/electron/oauth/OAuthRedirectHandler.ts` — irrelevant to Epic 44 (rationale captured in 44.1 Dev Notes "Privacy and sandbox" section).

### Project Structure Notes

New files:

- `src/electron/services/linkedinTabUrls.ts` (URL helpers + shared regex)
- `tests/unit/electron/linkedinTabUrls.test.ts`
- `tests/unit/electron/handlers/linkedinTabHandlers.test.ts` (or extend if 44.1 created it)
- `tests/e2e/linkedin-tab-profile-load.spec.ts`
- `src/renderer/src/ipc/events/linkedinTabEvents.ts` (renderer-side event subscription, kept distinct from `linkedinEvents.ts` Epic 35 file)

Modified files (all created by 44.1):

- `src/electron/services/linkedinTabBrowserService.ts` (add `navigateToContactProfile` method)
- `src/electron/handlers/migrated/linkedinTabHandlers.ts` (extend `attach` handler with contact resolution; add `navigate-search` channel)
- `src/electron/validation/schemas.ts` (add schema for `navigate-search`)
- `src/renderer/src/components/ContactDetail/tabs/LinkedInTab.tsx` (replace placeholder with chrome)
- `src/renderer/src/i18n/locales/en.json` + `fr.json` (extend `linkedinTab` namespace)
- `tests/setup/vitest.setup.ts` (add new translation keys)
- `tests/unit/electron/linkedinTabBrowserService.test.ts` (extend with new method tests)
- `tests/unit/renderer/components/ContactDetail/LinkedInTab.test.tsx` (extend with chrome tests)

No detected conflicts with project conventions. New IPC channel naming follows kebab-case-with-colons (`kg:linkedin-tab:navigate-search`). Service file follows main-process service organization.

### Testing Standards Summary

- Vitest + happy-dom (renderer) / Vitest node project (main process) — same setup as 44.1.
- Mock IPC at the `window.kg` boundary in renderer tests.
- For E2E: Playwright with network interception (don't hit real linkedin.com — assert that the BrowserView is asked to load a specific URL).
- Per project memory (CRITICAL): vitest.setup.ts globally mocks `better-sqlite3`. Tests touching real SQLite need `vi.unmock('better-sqlite3')`. The handler-level test in 7.3 might or might not need this depending on how deeply you mock the entity facade — prefer mocking the facade rather than the DB.
- Per project memory: use `globalThis.crypto.randomUUID()` not `crypto.randomUUID()` if generating any IDs (this story may not need any).
- Per project memory: i18n keys must be added to `tests/setup/vitest.setup.ts` `resources.en.translation` so component tests don't fall through to "key as value" defaults.

### References

- Epic spec: [Source: _bmad-output/planning-artifacts/epics/epic-44-linkedin-profile-tab.md#Story 44.2]
- FR coverage: FR-LT4, FR-LT5, FR-LT6 [Source: epic-44-linkedin-profile-tab.md#Functional Requirements (FR-LT)]
- Previous story (44.1) — `LinkedinTabBrowserService` API, channel namespace, partition: [Source: _bmad-output/implementation-artifacts/44-1-linkedin-tab-shell-and-connect-flow.md]
- Auth/privacy rationale (why no OS-browser auth): [Source: epic-44-linkedin-profile-tab.md#Auth approach: rejected alternatives]
- Contact `linkedinUrl` field reads: [Source: src/renderer/src/components/contact/StreamlinedContactAdvanced.tsx:33-41]
- Entity update IPC: [Source: src/electron/handlers/migrated/entityHandlers.ts:108-150]
- LinkedIn URL validator (frontend): [Source: src/renderer/src/utils/linkedinEnrichment.ts:54-73]
- LinkedIn URL validator (backend): [Source: src/utils/contactValidation.ts:69]
- Form-update hook pattern: [Source: src/renderer/src/hooks/domain/useStreamlinedContactForm.ts:31]
- Current employment query pattern: [Source: src/services/kg/contacts/ContactHydrationService.ts:488-502]
- `closePreviousEmployment` reference for `is_current` flip: [Source: src/services/kg/workflows/ContactRelationService.ts:823-826]
- Confirmation modal: [Source: src/renderer/src/ui/ConfirmationModal.tsx]
- Project naming + i18n + a11y conventions: [Source: CLAUDE.md "Critical Rules"]

## Dev Agent Record

### Agent Model Used

(to be filled by dev agent)

### Debug Log References

(to be filled by dev agent)

### Completion Notes List

(to be filled by dev agent)

### File List

(to be filled by dev agent)
