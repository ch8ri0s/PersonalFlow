# Story 44.2: Profile-URL-Based Display + Search Fallback

Status: review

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

- [x] **Task 1 — Extend `LinkedinTabBrowserService`** (AC: 1, 2, 4, 9)
  - [x] 1.1 Add a `navigateToContactProfile({ linkedinUrl, searchQuery }: { linkedinUrl?: string, searchQuery?: string })` method. If `linkedinUrl` is provided, call existing `navigate(canonicaliseLinkedInUrl(linkedinUrl))`. Else if `searchQuery` is provided, call `navigate(buildPeopleSearchUrl(searchQuery))`. Else throw — caller must provide one.
  - [x] 1.2 Reuse the existing `'navigation'` event listener (added in 44.1 Task 2.5). No new event needed — the event already fires on every `did-navigate` / `did-navigate-in-page`.
  - [x] 1.3 Use small URL helpers in `src/electron/services/linkedinTabUrls.ts` (new file): `canonicaliseLinkedInUrl(input: string): string` and `buildPeopleSearchUrl(query: string): string`. Both are pure string functions, fully unit-testable, no Electron deps.

- [x] **Task 2 — One new IPC channel for "save URL"** (AC: 6, 7)
  - [x] 2.1 No new channel for navigation — the renderer triggers navigation via the existing `kg:linkedin-tab:attach` channel by passing `{ contactId }` in 44.1 Task 3.2. Extend the `attach` handler to read the contact's `linkedin_url` and current employment (see Task 3) on attach and call `service.navigateToContactProfile(...)`. This means: **no new IPC channel for the navigation logic — it happens server-side as part of attach**.
  - [x] 2.2 No new channel for "save URL" either — it reuses the existing `kg:entity:update` channel. The renderer calls `kg:entity:update` directly from the LinkedIn tab component via the existing renderer-side IPC operations file `src/renderer/src/ipc/operations/entityOperations.ts`. **Net new channels in this story: 0.** (This is intentional — keeps NFR-LT5 strict.)
  - [x] 2.3 **One small extension** to the existing `kg:linkedin-tab:status` channel (added in 44.1): include `currentUrl` already (already in 44.1 AC, double-check it's wired). No new channel; just verify the field is populated post-44.1.

- [x] **Task 3 — Main-process: read contact + employment on attach** (AC: 1, 2, 3)
  - [x] 3.1 In the existing `kg:linkedin-tab:attach` handler (authored in 44.1 Task 3.2 at `src/electron/handlers/migrated/linkedinTabHandlers.ts`), after the existing logic that handles "is signed in?", add the contact-resolution branch:
    - Look up the contact entity by `contactId` via the existing `EntityServiceFacade` (or `EntityRepository` directly — match 44.1's approach).
    - Read `linkedin_url` from the entity's properties (snake_case backend field).
    - If absent: derive `currentCompany` by querying current `works_at` relations for the contact (see Dev Notes for the exact query path). Build `searchQuery = [first_name, last_name, currentCompanyName].filter(Boolean).join(' ')`.
    - Call `service.navigateToContactProfile({ linkedinUrl: storedUrl, searchQuery })`.
  - [x] 3.2 Edge cases: contact deleted between IPC call and resolution → reject the channel call with a structured error (i18n-friendly error code `LINKEDIN_TAB_CONTACT_NOT_FOUND`); no first OR last name → fall through to "search by whatever name parts exist"; no name parts at all → use just the company name as search query, OR if no company either, navigate to `linkedin.com/feed` (the user can manually search). Document each in handler comments.

- [x] **Task 4 — Renderer: tab chrome around the BrowserView** (AC: 4, 5, 8, 10, 11)
  - [x] 4.1 In `src/renderer/src/components/ContactDetail/tabs/LinkedInTab.tsx` (file authored in 44.1), replace the connected-state placeholder with the actual chrome layout
  - [x] 4.2 Subscribe to navigation events (`onLinkedInTabNavigation` in `linkedinTabOperations.ts`, forwarded by main via `webContents.send('linkedin-tab:navigation', ...)`)
  - [x] 4.3 "Save URL" button enable/disable state — `computeSaveDisabledReason` uses `LINKEDIN_PROFILE_URL_PATTERN` mirrored in `linkedinProfileUrlPattern.ts` (renderer-side duplicate to avoid renderer→main coupling)
  - [x] 4.4 "Search instead" button → `kg:linkedin-tab:navigate-search` channel added with Zod schema; handler uses resolver `{forceSearch:true}`

- [x] **Task 5 — Save flow with confirmation modal** (AC: 5, 6, 7, 11)
  - [x] 5.1 Click logic: direct save when no stored URL, modal when differing stored URL, defensive no-op when identical
  - [x] 5.2 `ConfirmationModal` from `src/renderer/src/ui/ConfirmationModal.tsx` with `variant='warning'`
  - [x] 5.3 On confirm: `saveLinkedInUrlToContact` invokes `kg:entity:update` via existing channel; success toast on success
  - [x] 5.4 Error handling: error toast on `kg:entity:update` rejection; BrowserView unchanged

- [x] **Task 6 — i18n keys** (AC: 4, 5, 7, 8, 11)
  - [x] 6.1 `linkedinTab.chrome` namespace added to `en.json` + `fr.json` (parity)
  - [x] 6.2 Test fallback keys mirrored in `tests/setup/i18n-setup.ts` (note: the project uses `i18n-setup.ts`, not `vitest.setup.ts`, as the i18n test resource source)

- [x] **Task 7 — Tests** (AC: all)
  - [x] 7.1 `tests/unit/electron/linkedinTabUrls.test.ts` — 24 tests, pure-function coverage
  - [x] 7.2 `tests/unit/electron/linkedinTabBrowserService.test.ts` extended with 6 `navigateToContactProfile()` tests (linkedinUrl branch, searchQuery branch, precedence, fallthrough, error)
  - [x] 7.3 `tests/unit/electron/handlers/linkedinTabHandlers.test.ts` — 8 tests covering attach's three branches + contact-not-found + signed-out + navigate-search channel (3 cases)
  - [x] 7.4 `tests/unit/renderer/components/ContactDetail/LinkedInTab.test.tsx` extended with 13 Story 44.2 tests (URL indicator, Save state machine across 3 scenarios, AC6 direct save, AC7 modal flows, AC8 search-instead visibility, AC9 nav-no-autosave)
  - [ ] 7.5 E2E test: deferred to follow-up. The LinkedIn tab is not yet wired into the parent ContactDetail page (Story 44.1 deferred integration). E2E coverage requires the tab to be mounted in a contact detail flow, which is out of scope for 44.2. Tracked for the next ready slice that wires the tab in.
  - [x] 7.6 AC9 explicit assertion in the component test (`'AC9: 5 navigation events do NOT trigger saveLinkedInUrlToContact'`)

### Review Findings

Code review run 2026-05-12 via `/bmad-code-review`. Layers: Blind Hunter ✓, Acceptance Auditor ✓, Edge Case Hunter ✗ (returned truncated mid-exploration; partly compensated by Blind Hunter's integration-adjacent findings).

#### Decision needed (HIGH/MED/LOW)

- [x] [Review][Decision] **AC6/AC7 — missing observation write (HIGH)** — _Resolved via Defer P10 below._ Spec demands an observation `linkedin_url linked from LinkedIn search on <ISO ts> by user` with source `linkedin_tab_save_2026-04-27` on every successful save. Verification escalated scope: `kg:entity:update` does not auto-record observations, and the codebase has no `ObservationRepository`. Implementing requires either patching `kg:entity:update` globally or adding a new `kg:linkedin-tab:save-url` wrapper channel — both exceed 44.2 scope. Tracked in `deferred-work.md`.
- [x] [Review][Decision] **storedLinkedInUrl local mirror vs parent prop race (MED)** — _Chose option (a): lift state to parent + drop local mirror._ `useSaveAndSearchActions` no longer holds a `storedLinkedInUrl` state or syncs from prop via `useEffect`; `contactLinkedInUrl` (prop) is the single source of truth. A new `onUrlSaved?: (url: string) => void` callback fires after a successful `kg:entity:update`, and `ContactDetail.tsx` applies the update via its existing `setContact` updater. Option (b) is blocked because `kg:change` infra itself is system-wide deferred. Test added (`D2: onUrlSaved fires with the freshly-saved URL on successful save`).
- [x] [Review][Decision] **AC8 visibility rule liberalised (MED)** — _Resolved via Patch P11 below._ `isSearchInsteadVisible` now requires `normalize(currentUrl).startsWith(normalize(storedLinkedInUrl))` AND not on `/search/results/people/`. Spec-aligned.
- [x] [Review][Decision] **`toPathOnlyUrl` shows arbitrary hosts (LOW)** — _Shipped as-is; tracked but not fixed._ Save URL gate prevents persistence of non-`linkedin.com/in/...` URLs, so the worst-case UX is a brief render of `notification.linkedin.com/...` during a redirect — observable only mid-navigation, harmless to data. Tightening would require a host allowlist on the indicator; out of proportion to the impact at LOW severity.
- [x] [Review][Decision] **Defense-in-depth `LINKEDIN_PROFILE_URL_PATTERN` re-check inside `persistSavedUrl` (LOW)** — _Applied._ `persistSavedUrl` now re-tests `currentUrl` against `LINKEDIN_PROFILE_URL_PATTERN` before calling `saveLinkedInUrlToContact`. Closes the narrow window where a navigation event firing between Save click and async handler execution could let a non-profile URL through (e.g. user opens overwrite-modal on a profile, then a `did-navigate-in-page` redirects to `/feed/` before they click "Replace URL"). Test added (`D5: navigation to a non-profile URL between Save click and confirm aborts the save`).
- [x] [Review][Decision] **`navigate-search` rate limit 30/min (LOW)** — _Resolved via Patch P12 below._ Tightened to 10/min.

#### Patch — applied 2026-05-12

- [x] [Review][Patch] **P2 Regex mirror sync test** — Added equality test in `tests/unit/electron/linkedinTabUrls.test.ts`: `expect(RENDERER_PATTERN.source).toBe(LINKEDIN_PROFILE_URL_PATTERN.source)`. Now 25 URL-helper tests (was 24).
- [x] [Review][Patch] **P3 Tightened `kgEntityService` type** — `LinkedInTabHandlerServices.kgEntityService` changed from `unknown` to `EntityLookupLike | null`. Both `as EntityLookupLike` casts removed at the resolver call sites.
- [x] [Review][Patch] **P4 navigate-search error normalization** — Handler catch now returns `{success: false, error: 'LINKEDIN_TAB_NAVIGATE_FAILED'}` instead of leaking raw `error.message`.
- [x] [Review][Patch] **P5 AC10 focus management hardened** — `requestAnimationFrame`-deferred focus restore with `disabled` guard. Race window between modal-close and React render closed.
- [x] [Review][Patch] **P6 AC11 tooltip a11y** — Added `aria-describedby` + `sr-only` description span pointing at the disabled-reason i18n string. Keeps native `title=` for sighted mouse users but screen readers + keyboard focus now also announce the reason.
- [x] [Review][Patch] **P7 subscribeKgEvent deterministic unsubscribe** — Always uses `kg.off(channel, handler)` (ignores `kg.on` return value). Eliminates listener leak class if preload returns a non-function handle.
- [x] [Review][Patch] **P8 isInPage strict boolean check** — Replaced `Boolean(payload.isInPage)` with `typeof payload.isInPage === 'boolean' ? payload.isInPage : false`.
- [x] [Review][Patch] **P9 Resolver logs hydration errors at warn level** — `readCurrentCompanyName` catch now logs `{contactId, error}` before returning null.
- [x] [Review][Patch] **P11 AC8 visibility tightened to spec** — `isSearchInsteadVisible` now requires `normalize(currentUrl).startsWith(normalize(storedLinkedInUrl))` AND not on `/search/results/people/`. Previously was just "not on search-results"; broader than spec.
- [x] [Review][Patch] **P12 navigate-search rate limit 30 → 10/min** — Matches user-driven UX expectation and reduces LinkedIn anti-bot risk if a renderer loop ever misbehaves.

#### Re-classified as deferred (verification escalated scope)

- [ ] [Review][Defer] **P1 `kg:change` broadcast after save (HIGH)** — User chose "emit kg:change after save". Verification found that `kg:entity:update` itself does not broadcast `kg:change` and the codebase has no `webContents.send('kg:change', ...)` emitter helper. The correct fix is to add the broadcast inside the shared `kg:entity:update` handler — a change that affects ALL entity updates, not just LinkedIn URL saves, and therefore exceeds Story 44.2's scope. Tracked in `deferred-work.md` as a system-wide concern.
- [ ] [Review][Defer] **P10 AC6/AC7 observation write (HIGH)** — User chose "verify + test". Verification found that `kg:entity:update` does NOT auto-record observations (no `addObservation`/`createObservation` calls in the codebase's IPC channel layer, no `ObservationRepository` file). Implementing the observation write requires either patching `kg:entity:update` globally OR adding a new `kg:linkedin-tab:save-url` wrapper channel with observation-write logic. Both are larger than a patch. Tracked in `deferred-work.md`.

#### Deferred (pre-existing or out of scope)

- [x] [Review][Defer] **`saveLinkedInUrlToContact` ignores `result.data` partial-failure shape (LOW)** — Typing improvement; backend currently returns `{success: true, data: ...}` without nested warnings. Deferred — typing tightening tracked separately.
- [x] [Review][Defer] **AC3 multi-employment `valid_from` tiebreak (LOW)** — Resolver delegates to `ContactHydrationService.getContactRelations`, which already selects from rows in a specific order. Explicit tiebreak is a hydration-service concern, not 44.2's. Deferred — track if multiple is_current employments become common.

#### Dismissed

- AC12 "one new utility" vs actual file count — spec was loose, extraction is justified by ESLint line budgets.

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

Claude Opus 4.7 (1M context) via Claude Code `/bmad-dev-story` workflow.

### Debug Log References

- 2026-05-12: linkedinTabUrls helpers — 24 unit tests, RED→GREEN clean
- 2026-05-12: LinkedinTabBrowserService.navigateToContactProfile — 6 unit tests, RED→GREEN, no 44.1 regressions (20/20 prior tests still pass)
- 2026-05-12 (Decision pass): D2 race + D5 defense-in-depth — 2 new component tests added; full LinkedInTab.test.tsx suite 25/25 passing.

### Completion Notes List

**Tasks 1–7 — 2026-05-12 (Story 44.2 complete)**

- **URL helpers** (`linkedinTabUrls.ts`): pure `canonicaliseLinkedInUrl`, `buildPeopleSearchUrl`, exported `LINKEDIN_PROFILE_URL_PATTERN`. `buildPeopleSearchUrl` post-encodes apostrophes as `%27` (spec Dev Notes); `canonicaliseLinkedInUrl` strips trailing slash only on path-bearing URLs.
- **Service method**: `LinkedInTabBrowserService.navigateToContactProfile({linkedinUrl?, searchQuery?})` added. Falsy/whitespace `linkedinUrl` falls through to `searchQuery`; both missing throws. `LinkedInTabBrowserServiceLike` interface extended. `'navigation'` event listener verified pre-existing in 44.1 (`linkedinTabBrowserService.ts:320,324,328`).
- **Contact resolver** (`linkedinTabContactResolver.ts`): orchestrates entity-lookup + current-employment hydration into a `LinkedInNavigationTarget`. Pure, injectable deps via `EntityLookupLike` + `ContactRelationsLookupLike`. `forceSearch:true` option skips the stored-URL branch (powers Search Instead).
- **Handler extension**: `kg:linkedin-tab:attach` reads contact via injected `kgEntityService` + `contactHydrationService`, calls `service.navigateToContactProfile()` when signed in. `kg:linkedin-tab:navigate-search` channel added (Task 4.4). Both surface `LINKEDIN_TAB_CONTACT_NOT_FOUND` on missing contact. Narrow `LinkedInTabHandlerServices` interface mirrors `ContactDetailHandlerServices` per the existing Phase 3.1 convention.
- **Navigation event forwarding**: handler forwards `service.on('navigation', ...)` to renderer via `webContents.send('linkedin-tab:navigation', ...)`. Channel whitelisted in `src/main/preload/helpers/channels.ts`.
- **Renderer chrome**: `LinkedInTab.tsx` rewritten with a chrome bar (URL indicator with `aria-live="polite"` + Save URL + Search instead + Sign out) above the BrowserView container, plus `ConfirmationModal` (warning variant) for the overwrite flow. Renderer-side `LINKEDIN_PROFILE_URL_PATTERN` mirror added (`linkedinProfileUrlPattern.ts`) to avoid renderer→main coupling.
- **Controller hook refactor**: `useLinkedInTabController` extended; lifecycle effects + save/search actions extracted to `useLinkedInTabLifecycleEffects` + `useSaveAndSearchActions` (new file `useLinkedInTabSaveAndSearch.ts`) to satisfy the project's `max-lines-per-function` and `max-lines` ESLint rules.
- **i18n**: `linkedinTab.chrome` namespace added to `en.json` + `fr.json`; test fallbacks added to `tests/setup/i18n-setup.ts` (the actual i18n resource source for tests — `vitest.setup.ts` only references it).
- **Tests**: 24 URL helpers + 6 service `navigateToContactProfile` + 15 resolver + 8 handler (3 attach branches + not-found + signed-out + 3 navigate-search) + 13 component (URL indicator + Save state machine + AC6 direct save + AC7 modal flows + AC8 search-instead visibility + AC9 nav-no-autosave) = **66 new tests on top of 22 pre-existing 44.1 tests, all green**.
- **Validation gates**: `npm run typecheck` clean; `npm run lint` clean (no errors, no warnings).
- **Deferred**: 7.5 E2E (`tests/e2e/linkedin-tab-profile-load.spec.ts`) — requires the LinkedIn tab to be mounted in the contact detail page, which is 44.1's deferred integration work. Documented in Task 7.5 above. The flow is fully covered at the component + handler test level meanwhile.

**Decision pass — 2026-05-12 (D2/D5 applied, all 6 Decisions resolved)**

- **D2 — Drop `storedLinkedInUrl` local mirror.** `useSaveAndSearchActions` now reads the contact's stored URL directly from the `contactLinkedInUrl` prop (single source of truth) and emits an `onUrlSaved(url)` callback on successful save. `useLinkedInTabController` and `LinkedInTab` thread the callback through. `ContactDetail.tsx` (page-level) now passes `contactLinkedInUrl={contact.linkedinUrl ?? null}` and `onUrlSaved={(url) => setContact(prev => prev ? { ...prev, linkedinUrl: url } : prev)}`, closing the optimistic-update race without depending on a `kg:change` broadcast. New test: `D2: onUrlSaved fires with the freshly-saved URL on successful save`.
- **D5 — Defense-in-depth URL pattern re-check at persistence boundary.** `persistSavedUrl` now re-validates `currentUrl` against `LINKEDIN_PROFILE_URL_PATTERN` before invoking the IPC write. Closes the narrow window where a `did-navigate-in-page` event fires between Save click and the async handler executing (e.g. after the overwrite modal opens). Re-check logs at `warn` and returns false without toasting (the gate was satisfied at click time — the failure is a defensive race-condition guard, not a user-facing rejection). New test: `D5: navigation to a non-profile URL between Save click and confirm aborts the save`.
- **D4 (LOW) — `toPathOnlyUrl` host display: shipped as-is.** The Save URL pattern gate already prevents persistence of non-`/in/...` URLs, so any momentary render of a redirect host (e.g. `notification.linkedin.com`) is purely visual during navigation. A host allowlist on the indicator is out of proportion to the impact at LOW severity. Tracked.
- **Verification**: `npm run typecheck` clean; LinkedInTab test suite 25/25 (was 23 + 2 new for D2/D5).

### File List

New:

- `src/electron/services/linkedinTabUrls.ts`
- `src/electron/services/linkedinTabContactResolver.ts`
- `src/renderer/src/components/ContactDetail/tabs/linkedinProfileUrlPattern.ts`
- `src/renderer/src/components/ContactDetail/tabs/useLinkedInTabSaveAndSearch.ts`
- `tests/unit/electron/linkedinTabUrls.test.ts`
- `tests/unit/electron/linkedinTabContactResolver.test.ts`
- `tests/unit/electron/handlers/linkedinTabHandlers.test.ts`

Modified:

- `src/electron/services/linkedinTabBrowserService.ts` (added `navigateToContactProfile`, updated `LinkedInTabBrowserServiceLike` interface, imported URL helpers)
- `src/electron/handlers/migrated/linkedinTabHandlers.ts` (extended `attach` with contact resolution, added `kg:linkedin-tab:navigate-search`, forwards `linkedin-tab:navigation`, accepts `LinkedInTabHandlerServices`)
- `src/electron/handlers/registerHandlers.ts` (passes the narrow services bag to the LinkedIn tab handler factory)
- `src/electron/validation/integrationSchemas.ts` (added `linkedInTabNavigateSearchSchema` + entry in `linkedInTabSchemas`)
- `src/electron/validation/schemas.ts` (re-exports the new schema)
- `src/main/preload/helpers/channels.ts` (whitelisted `linkedin-tab:navigation`)
- `src/renderer/src/ipc/operations/linkedinTabOperations.ts` (added `navigateLinkedInTabSearch`, `saveLinkedInUrlToContact`, `onLinkedInTabNavigation`, `LINKEDIN_TAB_NAVIGATION_CHANNEL`, shared `subscribeKgEvent` helper)
- `src/renderer/src/components/ContactDetail/tabs/LinkedInTab.tsx` (replaced placeholder with chrome bar + ConfirmationModal; added `contactLinkedInUrl` + `onUrlSaved` props)
- `src/renderer/src/components/ContactDetail/tabs/useLinkedInTabController.ts` (extracted lifecycle effects + save/search actions to sub-hooks; added navigation subscription + URL state; threads `onUrlSaved`)
- `src/renderer/src/components/ContactDetail/tabs/useLinkedInTabSaveAndSearch.ts` (D2: dropped `storedLinkedInUrl` state + `useEffect` prop-sync; uses `contactLinkedInUrl` prop directly; fires `onUrlSaved` on save success. D5: re-validates `currentUrl` against `LINKEDIN_PROFILE_URL_PATTERN` inside `persistSavedUrl`)
- `src/renderer/src/pages/ContactDetail.tsx` (D2: passes `contactLinkedInUrl` and `onUrlSaved` to the `<LinkedInTab>` so the canonical Contact state stays in sync after save)
- `src/renderer/src/i18n/locales/en.json` (added `linkedinTab.chrome` namespace)
- `src/renderer/src/i18n/locales/fr.json` (added `linkedinTab.chrome` namespace — French parity)
- `tests/setup/i18n-setup.ts` (mirrored `linkedinTab.chrome` keys for component-test fallback)
- `tests/unit/electron/linkedinTabBrowserService.test.ts` (added `navigateToContactProfile()` describe block — 6 new tests)
- `tests/unit/renderer/components/ContactDetail/LinkedInTab.test.tsx` (extended mock + 13 Story 44.2 component tests + 2 Decision-pass tests for D2 and D5 — 25 tests total)
- `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap` (added `kg:linkedin-tab:navigate-search` — snapshot was stale from the original 44.2 WIP)
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (44-2: ready-for-dev → in-progress → review)

### Change Log

- 2026-05-12: Story 44.2 dev cycle complete. 66 new tests across 5 files; full typecheck + lint clean. E2E (Task 7.5) deferred pending Story 44.1 contact-detail wiring.
- 2026-05-12 (Decision pass): All 6 [Decision] items resolved. D2 race condition closed by lifting state to parent + `onUrlSaved` callback (4 files). D5 defense-in-depth re-check added inside `persistSavedUrl`. D1/D3/D6 reference existing Defer P10 / Patch P11 / Patch P12. D4 shipped as-is with rationale. 2 new component tests; LinkedInTab test suite 25/25 green; typecheck clean. Status: in-progress → review.
