# Story 44.3: Opt-In Diff & Update Contact from Profile

Status: ready-for-dev

## Story

As a PersonalFLOW user,
I want to click "Check for updates" while viewing a contact's LinkedIn profile and see a side-by-side diff of company and job title between LinkedIn and my contact record,
so that I can keep my contact's career fields current with one explicit confirmation.

**Epic context:** Epic 44 adds an in-app LinkedIn profile-tab feature with three stories. Stories 44.1 (tab shell + auth) and 44.2 (profile URL + search fallback) are **done** — they deliver the embedded `WebContentsView`, the sandboxed `persist:linkedin-tab` partition, the `LinkedinTabBrowserService` with `attach/detach/navigate/navigateToContactProfile/getCurrentUrl`, the `kg:linkedin-tab:*` IPC namespace, the `linkedin-tab:navigation` push event, the `Save URL to contact` flow, and the `Search instead` action. **Story 44.3 closes the epic** by adding the only feature that _reads_ the BrowserView's DOM — a narrow, opt-in, two-field (company + job_title) diff against the contact's stored employment, with an explicit "Apply selected updates" confirmation that honours the existing career-history pattern (`is_current` flip + new relation, never destructive overwrite).

**Hard dependency:** Stories 44.1 + 44.2 must be on `dev`. 44.3 calls `service.getCurrentUrl()` (44.1) to gate the action button and `webContents.executeJavaScript` on the same `WebContentsView` instance (44.1).

**Audience:** End user. Visible in the LinkedIn tab on every contact whose detail page is opened with a connected LinkedIn session and a loaded profile URL.

**Privacy boundary (the one explicit deviation from 44.1/44.2's display-only stance):** Story 44.3 is the _only_ code path in Epic 44 that reads LinkedIn DOM. It reads **two fields** (`company`, `job_title`) via a single `webContents.executeJavaScript` call in the isolated world, gated by an explicit user click. **No other DOM read paths are added.** No background polling, no scraping, no continuous extraction. Diff results are user-confirmed before any write happens.

## Acceptance Criteria

1. **AC1 — "Check for updates" button visibility + gating.** The LinkedIn tab chrome (the React component surrounding the BrowserView from 44.2) renders a primary "Check for updates" button when the current URL matches the profile pattern `^https:\/\/(?:www\.)?linkedin\.com\/in\/[^/?#]+\/?$`. Disabled (with explanatory tooltip via the existing `aria-describedby` + `sr-only` pattern from 44.2's P6 patch) when the BrowserView is on a non-profile URL (feed, search results, mynetwork, etc.). i18n key: `linkedinTab.checkUpdates.cta`. (FR-LT7, NFR-LT3, NFR-LT4)

2. **AC2 — Diff read uses a single, narrow `executeJavaScript` call.** Clicking "Check for updates" invokes a NEW main-process method `LinkedInTabBrowserService.readProfileFields(): Promise<{ company: string | null; jobTitle: string | null }>` which calls `view.webContents.executeJavaScript(script, true /* userGesture */)` exactly once. The injected script lives at a stable file location (see AC9) and uses the isolated-world default (no `worldId` argument; Electron's default is the isolated world per its docs). The script reads ONLY the two fields and returns a JSON-serialisable object — no broader page scraping, no activity feeds, no connections list, no DOM walking. (FR-LT8, NFR-LT1, NFR-LT7)

3. **AC3 — Selector failure surfaces a clear error.** If the injected script returns `{ company: null, jobTitle: null }` (both fields unreadable), the user sees a non-toast inline error in the tab chrome: i18n key `linkedinTab.checkUpdates.errors.selectorFailure` with message "Couldn't read profile fields — LinkedIn may have updated their layout. Update manually instead." The error has `role="alert"` for screen-reader announcement. **No silent failure.** No retry loop, no fallback selectors that broaden the read surface. (FR-LT8 negative case)

4. **AC4 — Diff computation against stored employment.** When at least one field is successfully read, PersonalFLOW computes the diff against the contact's most-recent active employment: the `works_at` relation with `is_current = 1` (most-recent `valid_from` if more than one — reuse the resolver pattern from 44.2's `linkedinTabContactResolver.ts`). Field-by-field comparison: `company` (LinkedIn company name vs the stored `Company` entity's `name` property) and `job_title` (LinkedIn job title vs the stored `works_at.properties.job_title`). Comparison is **case-insensitive, whitespace-trimmed**, and treats `null`/empty as "no value" (an empty stored field with a populated LinkedIn field IS a difference; a populated stored field with an empty LinkedIn field is NOT — defensive against transient selector failures on one field).

5. **AC5 — Diff preview card (changes present).** When `diff.length > 0`, a preview card renders inside the tab chrome (below the existing URL indicator + Save URL row) showing each changed field row-by-row: contact's current value labelled "Currently saved", LinkedIn value labelled "From LinkedIn profile loaded just now", and a per-field toggle (`<input type="checkbox">` defaulted to `checked`). A primary "Apply selected updates" button activates the apply flow (AC7); a secondary "Dismiss" button closes the card without writes. Provenance labels use i18n keys `linkedinTab.checkUpdates.preview.currentLabel` / `linkedinTab.checkUpdates.preview.linkedinLabel`. (FR-LT10, NFR-LT3, NFR-LT4)

6. **AC6 — Diff preview card (no changes).** When `diff.length === 0`, the preview card shows "Contact is up to date with LinkedIn" (i18n key `linkedinTab.checkUpdates.preview.upToDate`) with a single "Dismiss" action. On dismiss, **the timestamp of the successful "no diff" check is written as an observation** on the contact entity: `text: 'linkedin_diff_checked_at = <ISO timestamp>'`, `source: 'linkedin_tab_diff_<ISO timestamp>'`. (Future runs can find this observation to show "last checked X minutes ago" — not in scope here.)

7. **AC7 — Apply selected updates.** When the user clicks "Apply selected updates" with at least one toggle ON, the renderer dispatches `kg:linkedin-tab:apply-diff` with `{ contactId, applyCompany?: string, applyJobTitle?: string }`. The main-process handler orchestrates the write atomically (single `try` block, log + return error if any sub-step fails — no partial apply):
   - **If `applyCompany` differs from the contact's current `works_at` target company name:** call the existing `RelationshipServiceFacade.endRelation(currentEmploymentRelationId, asOfDate = now, userId)` to set `is_current = 0` and `valid_to = now` on the prior relation. Then create a new `works_at` relation via `kgRelationshipService.createRelation({ from: contactId, to: newCompanyEntityId, type: 'works_at', properties: { is_current: true, job_title: applyJobTitle ?? <existing title>, valid_from: now } })`. **If a `Company` entity with the LinkedIn-extracted name does NOT exist, create it first** via `kgEntityService.createEntity({ type: 'Company', name: applyCompany, ... })` — reuse the existing entity-create path. (FR-LT11)
   - **If `applyJobTitle` is present and `applyCompany` is NOT** (title changed on same company): update the existing `works_at` relation's `properties.job_title` via the existing `kg:relation:update` IPC channel (or `RelationshipServiceFacade.updateRelation(...)`).
   - **Every applied change emits TWO observations** via `ObservationRepository.create({ ... })` — one on the contact entity, one on the relation. Observation body format: `'linkedin_diff applied: <field>: "<prior_value>" -> "<new_value>"'`. Observation `source` field: `'linkedin_diff_<ISO timestamp>'`. The original (pre-change) value MUST be captured in the observation text for audit. (FR-LT12)

8. **AC8 — No partial apply.** The `kg:linkedin-tab:apply-diff` handler is **all-or-nothing** within a single SQLite transaction (wrap via `transactionManager.withTransaction(...)` or the existing `EntityServiceFacade` transaction helper used by `ContactCreationWorkflow`). If company-relation rotation succeeds but the title write fails, the relation rotation is rolled back. If observation writes fail, the diff is rolled back. Handler returns `{ success: true, data: { observationsCreated: number, relationsChanged: number } }` on success, `{ success: false, error: 'LINKEDIN_TAB_APPLY_DIFF_FAILED' }` on any failure with full error context in main-process logs.

9. **AC9 — DOM selectors live in one file.** All LinkedIn DOM selectors used by AC2's injected script live in a NEW file `src/electron/services/linkedinDomSelectors.ts`. The file exports:
   - A typed constant set: `LINKEDIN_PROFILE_SELECTORS = { company: string[], jobTitle: string[] }` where each array is an ordered list of candidate selectors (prefer `[data-test-id]` attributes if LinkedIn exposes them; fall back to semantic HTML — `h1`, `[aria-label="..."]`, etc.). The script tries selectors in order; first hit wins.
   - A single function `buildProfileExtractionScript(): string` that emits the JavaScript source (as a template literal) to be passed to `executeJavaScript`. The emitted script must be **self-contained** (no closures from the main-process side leak in via interpolation — only the selector lists, encoded as JSON literals).
   - A header comment documenting the LinkedIn DOM contract being relied on, the date last verified, and a pointer to this story's AC3 error-handling expectation when selectors break.

10. **AC10 — IPC additive surface.** Net new IPC channels: **one** (`kg:linkedin-tab:apply-diff`). Net new main→renderer push events: **zero** (the renderer drives the apply flow synchronously via the channel response — no async push needed). The diff-read step (`readProfileFields`) is invoked through a **new method on `LinkedinTabBrowserServiceLike`** but does NOT need a dedicated IPC channel — the renderer-facing call is `kg:linkedin-tab:apply-diff` itself, which orchestrates read + diff + apply server-side. **Or** the renderer can fetch the diff via a separate `kg:linkedin-tab:check-updates` channel that returns the diff payload (renderer renders preview). Implementation choice: **add both channels** — `kg:linkedin-tab:check-updates` (returns `{ diff: [...] }`, no writes) and `kg:linkedin-tab:apply-diff` (performs writes). Two channels because the renderer needs to render the preview card BEFORE the user confirms. Net new channels: **2**. (NFR-LT5: still additive — no existing channel modified.)

11. **AC11 — Re-running after apply shows no changes for applied fields.** After a successful apply, a subsequent "Check for updates" click on the same profile loads fresh values from the BrowserView (which is still pointed at the same URL) and finds no differences for the fields just applied. The contact detail re-renders to reflect the new values via the existing reactive subscription (set by 44.2's `onUrlSaved` callback pattern — the contact-detail page receives the update through `setContact` and the LinkedIn tab uses the new `contactLinkedInUrl` automatically). Verify with a unit test that simulates two consecutive `kg:linkedin-tab:check-updates` calls around an `apply-diff` and asserts the second returns an empty diff.

12. **AC12 — Privacy + i18n + a11y.** All user-facing strings use `useTranslation()` under a new `linkedinTab.checkUpdates.*` namespace in both `en.json` and `fr.json` (parity required). The preview card has `aria-labelledby` pointing at its title heading; each per-field row uses semantic markup (description list `<dl><dt><dd>`) so screen readers announce the field name + provenance clearly. Toggle inputs have `<label>` associations. The "Apply selected updates" button is disabled (with tooltip explaining "Toggle at least one field on") when all per-field toggles are OFF — the user cannot accidentally trigger a no-op apply. Focus after dismiss returns to the "Check for updates" button (existing `requestAnimationFrame` + `disabled` guard pattern from 44.2 P5).

## Tasks / Subtasks

- [ ] **Task 1 — DOM selector module + script builder** (AC: 2, 9)
  - [ ] 1.1 Create `src/electron/services/linkedinDomSelectors.ts` (new file). Export `LINKEDIN_PROFILE_SELECTORS` (typed `Readonly<{ company: readonly string[]; jobTitle: readonly string[] }>`) — the company list MUST target the contact's current company (the top-card "Current position" area on a public profile), not the experience history. Start with the public-profile DOM contract observed on 2026-05-13: company = `h2.top-card__subline-item-text`, `[aria-label*="Current position"]`, fallback `.experience-section__company-name`; jobTitle = `h1.top-card-layout__title`, `[data-test-id*="current-job-title"]`, fallback `.top-card__headline`. (These are starting points — validate against a real profile before committing.)
  - [ ] 1.2 Export `buildProfileExtractionScript(): string` that emits the JS source. The emitted script must: declare a self-invoking arrow function returning an object; use `document.querySelector` against each candidate selector in order; trim whitespace from the matched element's `textContent`; return `{ company: <string|null>, jobTitle: <string|null> }`. **Encode the selector lists as `JSON.stringify(...)` interpolations** so no main-process closure variables leak into the page.
  - [ ] 1.3 Top-of-file JSDoc explaining: the LinkedIn DOM contract being relied on, the verification date, and the AC3 error-handling expectation when selectors break.

- [ ] **Task 2 — Extend `LinkedinTabBrowserService` with `readProfileFields`** (AC: 2, 3)
  - [ ] 2.1 Add to `LinkedInTabBrowserServiceLike` interface: `readProfileFields(): Promise<{ company: string | null; jobTitle: string | null }>`. Update the existing service class to implement it.
  - [ ] 2.2 Implementation: guard on `this.view && !this.view.webContents.isDestroyed()` (throw with `LINKEDIN_TAB_NOT_ATTACHED` if not). Call `view.webContents.executeJavaScript(buildProfileExtractionScript(), true /* userGesture */)`. Wrap in try/catch — on script error, log at warn level and return `{ company: null, jobTitle: null }` (AC3 treats both-null as the selector-failure signal).
  - [ ] 2.3 NOT to do: do NOT subscribe to navigation events to auto-trigger reads. The user click is the only trigger.

- [ ] **Task 3 — Main-process orchestrator: `kg:linkedin-tab:check-updates`** (AC: 4, 5, 6, 10)
  - [ ] 3.1 Add channel + handler to `src/electron/handlers/migrated/linkedinTabHandlers.ts`. Params: `{ contactId: string }`. Add Zod schema to `src/electron/validation/integrationSchemas.ts` under `linkedInTabSchemas`.
  - [ ] 3.2 Handler flow: (a) call `service.readProfileFields()`. (b) If both fields are null → return `{ success: false, error: 'LINKEDIN_TAB_SELECTOR_FAILURE' }` (renderer maps to AC3 inline error). (c) Resolve the contact's current employment via the existing `LinkedInTabContactResolver` (44.2) — extend it with a `readCurrentEmployment(contactId)` method that returns `{ relationId, company: { id, name }, jobTitle } | null` (this is a small addition; resolver currently only reads name for search-query building). (d) Compute the diff: trim + case-insensitive compare per AC4 semantics. (e) Return `{ success: true, data: { diff: Array<{ field: 'company' | 'job_title', stored: string | null, linkedin: string | null }> } }`. Empty diff is `{ diff: [] }` — the renderer renders the "no changes" preview (AC6) and ALSO triggers the `linkedin_diff_checked_at` observation write at dismiss-time (renderer does this via a separate call to existing observation infra OR via a third channel — see Task 3.4).
  - [ ] 3.3 Add narrow handler-services interface field if needed: `kgRelationshipService: RelationshipServiceLike | null`. Pattern matches 44.2's `LinkedInTabHandlerServices` shape (narrow `Like` interfaces — avoid casting the full `Services` aggregate).
  - [ ] 3.4 No-changes-observation channel: rather than adding a third channel, **piggy-back on `apply-diff`** (Task 4) by allowing it to accept `{ contactId, applyCompany?, applyJobTitle? }` where both apply fields are omitted to mean "no changes — record the check timestamp only". The handler detects this case (no field changes) and writes only the `linkedin_diff_checked_at` observation.

- [ ] **Task 4 — Main-process orchestrator: `kg:linkedin-tab:apply-diff`** (AC: 7, 8, 10, 12)
  - [ ] 4.1 Add channel + handler to `linkedinTabHandlers.ts`. Params: `{ contactId: string, applyCompany?: string, applyJobTitle?: string }`. Add Zod schema. Rate limit: 10/min (matches 44.2's `navigate-search`).
  - [ ] 4.2 **Transactional orchestration** via the existing transaction helper used by `ContactCreationWorkflow` (`transactionManager.withTransaction(async (_tx) => { ... })`). All sub-steps inside the transaction; rollback on any throw.
  - [ ] 4.3 Sub-step A — **resolve current employment** (re-use `LinkedInTabContactResolver.readCurrentEmployment`).
  - [ ] 4.4 Sub-step B — **company change branch** (only if `applyCompany` differs from current): (i) look up or create the `Company` entity with `name = applyCompany` via existing `kgEntityService.createEntity` / `queryEntities`. (ii) end the current `works_at` relation via `kgRelationshipService.endRelation(currentRelationId, now, userId)`. (iii) create new `works_at` relation: `kgRelationshipService.createRelation({ from: contactId, to: newCompanyId, type: 'works_at', properties: { is_current: true, valid_from: now, job_title: applyJobTitle ?? currentEmployment.jobTitle } })`. Set local `appliedRelationId = newRelationId`.
  - [ ] 4.5 Sub-step C — **title-only change branch** (only if `applyJobTitle` is present and company didn't change): update the existing relation's `properties.job_title` via `kgRelationshipService.updateRelation(currentRelationId, { properties: { job_title: applyJobTitle } })`. Set `appliedRelationId = currentRelationId`.
  - [ ] 4.6 Sub-step D — **observations** via `ObservationRepository.create(...)` — TWO per applied field (one on contact, one on `appliedRelationId`). Format: `'linkedin_diff applied: <field>: "<prior>" -> "<new>"'`. `source: 'linkedin_diff_<ISO timestamp>'`. **Capture prior value pre-change** (snapshot before sub-steps B/C run).
  - [ ] 4.7 Sub-step E — **no-changes path** (both apply fields omitted): write a single observation on contact only: `'linkedin_diff_checked_at = <ISO timestamp>'`. Source same as above. No relation modifications.
  - [ ] 4.8 Broadcast `kg:change` to refresh live views (per `feedback_kg-change-broadcast-required` memory) — call `getMainWindow()?.webContents.send('kg:change', { entityType: 'contact', entityId: contactId, action: 'updated' })` after the transaction commits. If the `kg:change` infra is still missing on dev at implementation time, log the broadcast intent and proceed (the AC is "the renderer's reactive subscription handles it" via the existing `setContact` callback — `kg:change` is a defense-in-depth nicety).

- [ ] **Task 5 — Renderer: tab chrome diff UI** (AC: 1, 5, 6, 11, 12)
  - [ ] 5.1 Extend `src/renderer/src/components/ContactDetail/tabs/LinkedInTab.tsx` (Story 44.2 file) — add the "Check for updates" button to the chrome bar, after the "Save this URL to contact" / "Search instead" row. Disabled state gated on `currentUrl matching LINKEDIN_PROFILE_URL_PATTERN` (re-use `linkedinProfileUrlPattern.ts` from 44.2).
  - [ ] 5.2 Add NEW renderer sub-hook `src/renderer/src/components/ContactDetail/tabs/useLinkedInTabCheckUpdates.ts` (mirrors the `useLinkedInTabSaveAndSearch.ts` extraction pattern from 44.2). State: `diffState: 'idle' | 'checking' | 'preview' | 'applying' | 'selector-failure'`, `diff: Array<...>`, `selectedFields: Set<'company' | 'job_title'>`. Actions: `handleCheckUpdates()` calls `kg:linkedin-tab:check-updates` IPC; `handleApplyDiff()` calls `kg:linkedin-tab:apply-diff` with selected toggles; `handleDismiss()` writes the no-changes observation (only if diff was empty) and resets to `'idle'`.
  - [ ] 5.3 Preview card UI: descriptive list (`<dl>`) per AC12 (a11y). Provenance labels via i18n. Toggle inputs with `<label>` associations. Selector-failure state shows the inline error per AC3 with `role="alert"`.
  - [ ] 5.4 Wire `useLinkedInTabCheckUpdates` into `useLinkedInTabController.ts` and expose state + actions through the controller's return shape. Forward `onContactRefreshed?: () => void` callback prop (passed by `ContactDetail.tsx`) so the parent's `setContact` re-fetches after a successful apply — same pattern as 44.2's `onUrlSaved`.

- [ ] **Task 6 — Renderer IPC client extensions** (AC: 10)
  - [ ] 6.1 Add typed wrappers in `src/renderer/src/ipc/operations/linkedinTabOperations.ts`: `checkLinkedInUpdates({ contactId })` and `applyLinkedInDiff({ contactId, applyCompany?, applyJobTitle? })`. Return types match the handler's success/error shape.

- [ ] **Task 7 — i18n keys** (AC: 1, 3, 5, 6, 12)
  - [ ] 7.1 Add `linkedinTab.checkUpdates.*` namespace to `src/renderer/src/i18n/locales/en.json` AND `fr.json`. Required keys (minimum):
    - `linkedinTab.checkUpdates.cta` ("Check for updates")
    - `linkedinTab.checkUpdates.disabled.notProfile` ("Open a LinkedIn profile to enable updates check")
    - `linkedinTab.checkUpdates.preview.currentLabel` ("Currently saved")
    - `linkedinTab.checkUpdates.preview.linkedinLabel` ("From LinkedIn profile loaded just now")
    - `linkedinTab.checkUpdates.preview.upToDate` ("Contact is up to date with LinkedIn")
    - `linkedinTab.checkUpdates.preview.applyCta` ("Apply selected updates")
    - `linkedinTab.checkUpdates.preview.applyDisabled` ("Toggle at least one field to apply")
    - `linkedinTab.checkUpdates.preview.dismissCta` ("Dismiss")
    - `linkedinTab.checkUpdates.errors.selectorFailure` ("Couldn't read profile fields — LinkedIn may have updated their layout. Update manually instead.")
    - `linkedinTab.checkUpdates.errors.applyFailed` ("Couldn't apply the update. Please try again.")
    - `linkedinTab.checkUpdates.toast.success` ("Contact updated from LinkedIn profile")
  - [ ] 7.2 Mirror the new keys in `tests/setup/i18n-setup.ts` for component-test fallback resolution (per `feedback_jest-mocks-survive-vitest-migration` memory and 44.2's pattern).

- [ ] **Task 8 — Tests** (AC: all)
  - [ ] 8.1 `tests/unit/electron/linkedinDomSelectors.test.ts` (new). Verify `buildProfileExtractionScript()` returns a string containing JSON-encoded selector lists, includes both `company` and `jobTitle` selectors, and does NOT contain any unexpected interpolated values (closure-leak guard).
  - [ ] 8.2 Extend `tests/unit/electron/linkedinTabBrowserService.test.ts` with a `readProfileFields()` describe block — at least 3 cases: happy path returning both fields, partial (one null), full failure (both null) propagated from a thrown executeJavaScript.
  - [ ] 8.3 `tests/unit/electron/linkedinTabContactResolver.test.ts` extended: `readCurrentEmployment` returns expected shape for (a) contact with one active employment, (b) contact with multiple `is_current=1` (most-recent `valid_from` wins), (c) contact with no employment (returns `null`).
  - [ ] 8.4 Extend `tests/unit/electron/handlers/linkedinTabHandlers.test.ts` with: `check-updates` (3 cases: changes / no changes / selector failure), `apply-diff` (4 cases: company change, title change, no-change observation, transactional rollback on simulated mid-apply failure).
  - [ ] 8.5 Extend `tests/unit/renderer/components/ContactDetail/LinkedInTab.test.tsx` with: button visibility on profile vs non-profile URL, preview card rendering with toggles, AC12 a11y (`dl`/`dt`/`dd` markup, `role="alert"` on selector failure), AC11 (two consecutive check-updates around an apply returns empty diff on second).
  - [ ] 8.6 Regenerate the IPC contract snapshot at `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap` for the two new channels (`kg:linkedin-tab:check-updates`, `kg:linkedin-tab:apply-diff`).

- [ ] **Task 9 — Documentation** (AC: all)
  - [ ] 9.1 Top-of-file JSDoc on `linkedinDomSelectors.ts` documenting the LinkedIn DOM contract and last-verified date (per AC9).
  - [ ] 9.2 No further docs changes — Epic 44 documentation lives in the epic file + per-story files. Do not create proactive `/docs/` entries.

## Dev Notes

### Why this story closes Epic 44

Stories 44.1 + 44.2 are display-only. 44.3 is the _only_ code path in Epic 44 that _reads_ LinkedIn DOM, and it does so under three strict constraints (FR-LT8, NFR-LT1):

1. **User-initiated**: a click on "Check for updates" is the only trigger. No background polling, no navigation-event-triggered auto-reads.
2. **Narrow**: exactly two fields (`company`, `jobTitle`). No broader extraction.
3. **One-shot**: a single `executeJavaScript` call per click. No retry loops, no continuous observation.

These three constraints together are the privacy boundary the epic was designed around. **Do not relax them.** If during implementation you find yourself reaching for `webContents.on('did-navigate', ...)` to auto-trigger a diff, or for `setInterval(...)` to poll selectors, STOP — that's a future-epic feature ("continuous LinkedIn change detection") explicitly out of scope per epic-44's "Out of scope" section.

### Reuse map — do not reinvent

| Need                        | Reuse                                                                                                                                                                                                                                                                                       |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Profile URL pattern         | `src/renderer/src/components/ContactDetail/tabs/linkedinProfileUrlPattern.ts` (renderer) + `src/electron/services/linkedinTabUrls.ts` `LINKEDIN_PROFILE_URL_PATTERN` (main) — both already exist from 44.2 and are kept in sync by `tests/unit/electron/linkedinTabUrls.test.ts:173-174`    |
| Current employment lookup   | `src/electron/services/linkedinTabContactResolver.ts` (44.2) — extend with `readCurrentEmployment` method, do not duplicate the `works_at` filter logic                                                                                                                                     |
| Career history pattern      | `src/services/kg/RelationshipServiceFacade.endRelation()` + `createRelation()` — Epic 1's established pattern (`is_current` flip + new relation), do NOT introduce a destructive overwrite                                                                                                  |
| Transaction wrapping        | `transactionManager.withTransaction(async (_tx) => { ... })` — same helper `ContactCreationWorkflow` uses, available through the service layer                                                                                                                                              |
| Observation writes          | `src/repositories/ObservationRepository.create({ ... })` — exists; not exposed via any IPC channel today. 44.3's handler is the first caller from a `kg:linkedin-tab:*` namespace. Inject via the narrow `LinkedInTabHandlerServices` interface — do NOT cast the full `Services` aggregate |
| Renderer hook decomposition | `src/renderer/src/components/ContactDetail/tabs/useLinkedInTabSaveAndSearch.ts` (44.2) — mirror the extraction pattern for the new `useLinkedInTabCheckUpdates.ts` to keep `useLinkedInTabController.ts` inside `max-lines-per-function` budget                                             |
| Parent contact-state sync   | The `onUrlSaved` callback pattern from 44.2 (D2 fix) — extend with a parallel `onContactRefreshed` callback so `ContactDetail.tsx` re-fetches the contact after a successful apply. This avoids depending on the still-deferred system-wide `kg:change` broadcast                           |
| Tooltip a11y                | The `aria-describedby` + `sr-only` description span pattern from 44.2 patch P6                                                                                                                                                                                                              |
| Focus management            | The `requestAnimationFrame` + `disabled` guard pattern from 44.2 patch P5                                                                                                                                                                                                                   |

### Architecture decision: two channels, not one

The renderer needs to render the preview card **before** the user confirms. That means the diff must round-trip to the renderer first. Two-channel split:

- `kg:linkedin-tab:check-updates` — read-only; returns diff payload
- `kg:linkedin-tab:apply-diff` — writes only; idempotent across "no-changes" and "field-changes" paths

A single combined channel (`kg:linkedin-tab:check-and-apply` with a `dryRun` flag) would force the renderer to send the full diff back unmodified on the apply step — extra round-trip noise and a wider attack surface for tampering. Two channels is cleaner.

### Selector verification before commit

The selector lists in `LINKEDIN_PROFILE_SELECTORS` MUST be verified against a real LinkedIn profile during implementation. LinkedIn's public-profile DOM changes frequently. Pattern:

1. Sign in to LinkedIn in a regular browser, open any public profile.
2. DevTools → console → paste a candidate selector list and assert each finds the expected element.
3. Test specifically the **current position** company — not the experience history (the diff is against `works_at` with `is_current = 1`, which is the present role).

Document the verification date in the file header. The AC3 selector-failure error path is the safety net — when LinkedIn changes their DOM next, the user gets a clear "update manually" message, not a silent no-op.

### Required new i18n keys

See Task 7.1. Mirror in both `en.json` and `fr.json` for French parity (Story 44.2 added `linkedinTab.chrome.*`; 44.3 adds `linkedinTab.checkUpdates.*` — sibling namespace, not nested under `chrome`).

### Files NOT to touch

- `src/plugins/linkedin/**` — Epic 35 plugin. Don't modify.
- `extensions/linkedin/**` — Chrome extension. Don't modify.
- `src/renderer/src/utils/linkedinEnrichment.ts` — Epic 12. Don't modify.
- `src/electron/oauth/OAuthRedirectHandler.ts` — separate flow.
- `src/services/kg/workflows/contactWorkflow/creation/ContactCreationWorkflow.ts` — recently refactored on dev (see merge that landed before this story); reuse via `RelationshipServiceFacade` and `EntityServiceFacade`, do not edit the workflow itself.

### Project Structure Notes

New files:

- `src/electron/services/linkedinDomSelectors.ts`
- `src/renderer/src/components/ContactDetail/tabs/useLinkedInTabCheckUpdates.ts`
- `tests/unit/electron/linkedinDomSelectors.test.ts`

Modified files:

- `src/electron/services/linkedinTabBrowserService.ts` (add `readProfileFields`, extend `LinkedInTabBrowserServiceLike`)
- `src/electron/services/linkedinTabContactResolver.ts` (add `readCurrentEmployment` method)
- `src/electron/handlers/migrated/linkedinTabHandlers.ts` (two new channels + extend `LinkedInTabHandlerServices` with `kgRelationshipService` if not present)
- `src/electron/validation/integrationSchemas.ts` (two new Zod schemas under `linkedInTabSchemas`)
- `src/electron/validation/schemas.ts` (re-export new schemas — same barrel as 44.2)
- `src/electron/handlers/registerHandlers.ts` (extend the services-bag passed to `registerLinkedInTabHandlers` if `kgRelationshipService` was not already wired)
- `src/renderer/src/ipc/operations/linkedinTabOperations.ts` (two new typed wrappers)
- `src/renderer/src/components/ContactDetail/tabs/LinkedInTab.tsx` (add "Check for updates" button + preview card; extend `LinkedInTabProps` with `onContactRefreshed`)
- `src/renderer/src/components/ContactDetail/tabs/useLinkedInTabController.ts` (forward `onContactRefreshed` + plug in `useLinkedInTabCheckUpdates`)
- `src/renderer/src/pages/ContactDetail.tsx` (pass `onContactRefreshed={() => /* re-fetch contact via existing hook */}` to `<LinkedInTab>`)
- `src/renderer/src/i18n/locales/en.json` + `fr.json` (new `linkedinTab.checkUpdates.*` namespace)
- `tests/setup/i18n-setup.ts` (mirror new keys)
- `tests/unit/electron/linkedinTabBrowserService.test.ts` (add `readProfileFields` describe)
- `tests/unit/electron/linkedinTabContactResolver.test.ts` (add `readCurrentEmployment` describe)
- `tests/unit/electron/handlers/linkedinTabHandlers.test.ts` (add `check-updates` + `apply-diff` describes)
- `tests/unit/renderer/components/ContactDetail/LinkedInTab.test.tsx` (add Story 44.3 describe block)
- `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap` (regenerate for two new channels)

### Testing Standards Summary

- Vitest unit tests for all new code. Selector module tests are pure-function (no Electron mocking needed).
- `BrowserWindow`/`WebContentsView`/`session.fromPartition` mocks already exist in `tests/unit/electron/linkedinTabBrowserService.test.ts` from 44.1 — reuse the harness.
- Mock `webContents.executeJavaScript` to return staged DOM-read results in the service tests.
- Mock `ObservationRepository.create` and the transaction helper for handler tests. Verify call counts and arg shapes per AC7/AC8.
- For the renderer component tests: pass `contactLinkedInUrl` + `currentUrl` props directly to drive state, same pattern as 44.2's `renderConnected` helper.
- E2E test for Task 8 is intentionally NOT in this story's scope — same rationale as 44.2's deferred E2E (the LinkedIn tab is not yet wired into a real contact-detail e2e harness). Component + handler unit coverage is the gating criterion here.

### Privacy / security checklist for review

Before requesting code-review:

- [ ] Diff read is the ONLY new DOM-read code path added. No `webContents.on('did-navigate', ...)` auto-reads. No polling.
- [ ] Selector lists are limited to `company` and `jobTitle` only. No `email`, `phone`, `headline`, `connections`, `activity`, etc.
- [ ] Injected JS source contains NO PersonalFLOW closures, no preload-bridge references — assert this in the selector module unit test.
- [ ] `executeJavaScript` invoked with `userGesture = true` (per epic architecture notes).
- [ ] All write paths go through existing `RelationshipServiceFacade` / `EntityServiceFacade` / `ObservationRepository`. No bespoke SQL.
- [ ] All observations include the prior value in their body for audit trail (FR-LT12).

### References

- Epic spec: [Source: _bmad-output/planning-artifacts/epics/epic-44-linkedin-profile-tab.md#Story 44.3]
- FR coverage: FR-LT7, FR-LT8, FR-LT10, FR-LT11, FR-LT12 [Source: epic-44-linkedin-profile-tab.md#Functional Requirements (FR-LT)]
- NFR compliance: NFR-LT1, NFR-LT3, NFR-LT4, NFR-LT5, NFR-LT6, NFR-LT7 [Source: epic-44-linkedin-profile-tab.md#Non-Functional Requirements (NFR-LT)]
- 44.1 dev record (BrowserView + partition + handler factory): [Source: _bmad-output/implementation-artifacts/44-1-linkedin-tab-shell-and-connect-flow.md#Dev Agent Record]
- 44.2 dev record (chrome bar + contact resolver + Decision-pass patterns): [Source: _bmad-output/implementation-artifacts/44-2-profile-url-display-and-search-fallback.md#Dev Agent Record]
- 44.2 deferred-work (observation-write + kg:change deferrals — both partially unlocked here since 44.3 owns the orchestration boundary): [Source: _bmad-output/implementation-artifacts/deferred-work.md]
- `LinkedinTabBrowserService` surface: [Source: src/electron/services/linkedinTabBrowserService.ts L65-76 (interface)]
- `LinkedInTabContactResolver`: [Source: src/electron/services/linkedinTabContactResolver.ts]
- `RelationshipServiceFacade.endRelation`: [Source: src/services/kg/RelationshipServiceFacade.ts L196-204]
- Career-history pattern reference: [Source: src/services/kg/workflows/contactRelation/company/CompanyRelationManager.ts L200-420]
- `ObservationRepository`: [Source: src/repositories/ObservationRepository.ts L28-36]
- IPC handler factory pattern: [Source: src/electron/handlers/ipcHandlerFactory.ts L51, L78]
- Validation schemas: [Source: src/electron/validation/integrationSchemas.ts (`linkedInTabSchemas` namespace)]
- i18n locales: [Source: src/renderer/src/i18n/locales/en.json, fr.json]
- Electron `executeJavaScript` (isolated world default): https://www.electronjs.org/docs/latest/api/web-contents#contentsexecutejavascriptcode-usergesture
- Project naming + i18n + a11y conventions: [Source: CLAUDE.md "Critical Rules"]
- Project memories applicable here:
  - `feedback_kg-change-broadcast-required` — emit `kg:change` after entity-update broadcasts
  - `feedback_ipc-renderer-dual-type-decls` — exposing a new IPC method requires preload + `<Area>DirectOperations` interface + `window.d.ts` ambient
  - `feedback_thin-ipc-handlers` — multi-step orchestration moves to a service method; pass auxiliary deps per-call via narrow `Like` interfaces
  - `feedback_e2e-needs-rebuild-for-renderer-changes` — if running e2e locally, `npx electron-vite build` first (not `npm run build`)

## Dev Agent Record

### Agent Model Used

(to be filled by dev agent)

### Debug Log References

(to be filled by dev agent)

### Completion Notes List

(to be filled by dev agent)

### File List

(to be filled by dev agent)
