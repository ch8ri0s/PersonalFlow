# Story 44.4: Shared LinkedIn Profile Extractor + Expanded Embedded-Tab Diff Fields

Status: review

## Story

As a PersonalFLOW user,
I want the embedded LinkedIn tab to surface diffs for `headline` and `location` (in addition to 44.3's `company` + `job_title`) using the same battle-tested DOM extractor the Chrome extension already runs,
so that the two LinkedIn surfaces share one source of truth for selectors and I can keep more contact fields current with one explicit confirmation.

**Epic context:** Epic 44 closed with Story 44.3 (opt-in two-field diff). Two LinkedIn surfaces now coexist:

1. **Chrome extension content script** (`extensions/linkedin/content/extractor.js`, 517 LOC) — has been running on real LinkedIn pages for the contact-import flow since Story 35. Extracts ~10 fields (`first_name`, `last_name`, `headline`, `job_title`, `company`, `location`, `linkedin_url`, `profile_photo_url`, `company_logo_url`, `email`, `phone`) with two paths: a Voyager-API interceptor (primary, structured) and a DOM fallback (heuristics over obfuscated class names).

2. **Embedded LinkedIn tab `executeJavaScript` script** (`src/electron/services/linkedinDomSelectors.ts`, 101 LOC) — Story 44.3, narrow two-field read (`company` + `jobTitle`) injected into the `WebContentsView`'s isolated world.

**The problem:** the two scrapers use **different selectors for the same fields** (e.g. extension uses `extractCurrentExperience()` walking `#experience` section spans; embedded tab uses `main h2.top-card__subline-item-text`). When LinkedIn ships a layout change, fixes only flow to one side. This story unifies them.

**The opportunity:** once unified, the embedded tab's diff inherits the extension's richer field set without each new field requiring a fresh selector audit.

**Hard dependencies:**

- Stories 44.1, 44.2, 44.3 must be on `dev` (already shipped).
- Chrome extension at `extensions/linkedin/` must keep working through this refactor — it's the contact-import flow's only path; no behavioral regression allowed.

**Audience:** End user. The new diff rows appear in the existing 44.3 preview card inside the LinkedIn tab.

**Privacy boundary (the deliberate widening from 44.3's stance):** Story 44.3 was deliberately narrow (two fields) to validate the diff pattern with minimum DOM exposure. Story 44.4 expands to **four fields** (`company`, `job_title`, `headline`, `location`) — still **opt-in per user click** (the "Check for updates" gesture), still **per-field toggleable** in the preview card (user picks which to apply), still a **single `executeJavaScript` call per click** in the **isolated world only** (the extension's MAIN-world Voyager interceptor is **NOT** ported to the embedded tab — see Dev Notes "Voyager scope decision"). Photo URLs (`profile_photo_url`, `company_logo_url`) are explicitly **out of scope** here — they require binary download policy + storage decisions that belong in a separate story.

## Acceptance Criteria

1. **AC1 — Shared extractor module exists.** A new module at `src/shared/linkedin/profileExtractor.ts` is the single source of truth for LinkedIn profile DOM selectors and pure parsing helpers. It exports:
   - `LINKEDIN_PROFILE_SELECTORS: Readonly<Record<ProfileFieldKey, readonly string[]>>` — typed selector lists keyed by field. Field keys: `'company' | 'job_title' | 'headline' | 'location' | 'first_name' | 'last_name' | 'profile_photo_url' | 'company_logo_url' | 'email' | 'phone'`.
   - Pure parsing helpers extracted verbatim from the extension's current DOM-fallback path: `parseHeadline(s: string): { jobTitle: string; company: string }`, `splitName(s: string): { first: string; last: string }`, `cleanLinkedInUrl(s: string): string`. No DOM access — these operate on strings only and are unit-testable in isolation.
   - `extractProfileFields(fields: readonly ProfileFieldKey[]): Promise<Partial<ProfileData>>` — the runtime function. Takes an array of field keys (the caller restricts scope), returns only the requested fields. Uses `LINKEDIN_PROFILE_SELECTORS` + the existing `extractTopCardData` / `extractCurrentExperience` strategies. **Does NOT** depend on `window.__pf_voyager_data` (the Voyager interceptor stays extension-only — see "Voyager scope decision" in Dev Notes).

2. **AC2 — Extension uses the shared module.** `extensions/linkedin/content/extractor.js` is reduced to a thin wrapper:
   - Calls `extractProfileFields([...all-extension-fields])` to get the DOM data.
   - Layers on its existing Voyager-fast-path (`window.__pf_voyager_data` short-circuit) and writes the result to `window.__personalflow_extraction_result` exactly as today.
   - Network-page extraction (`extractNetworkContacts`) and Voyager interception (`voyager-interceptor.js`) are **untouched** — they're extension-only and out of scope for this refactor.
   - The shared module is bundled into a single self-contained JS file via the new build step (AC9) and loaded by the extension's `content_scripts` ahead of `extractor.js`.
   - **Behavior parity check:** an existing extension contact-import workflow (e.g. running `npm run smoke:extension` if present, OR a manual smoke recorded in Dev Notes) returns the same `first_name`, `last_name`, `job_title`, `company`, `headline`, `location` for a known fixture profile **before and after** the refactor. The behavior parity check MUST pass before this story is marked review.

3. **AC3 — Embedded tab uses the shared selectors.** `src/electron/services/linkedinDomSelectors.ts` is rewritten to import from `src/shared/linkedin/profileExtractor.ts`:
   - The hardcoded `LINKEDIN_PROFILE_SELECTORS` constant in `linkedinDomSelectors.ts` is **deleted** — the embedded tab consumes the shared module's exported constants directly.
   - `buildProfileExtractionScript()` is updated to accept a `fields: readonly ProfileFieldKey[]` parameter (default: `['company', 'job_title', 'headline', 'location']` for 44.4). The emitted script runs `extractProfileFields(fields)` inline (the shared module's TS source is bundled into the script string via `esbuild` in-memory transform, OR the relevant pure functions are inlined as JS literals — see Dev Notes "Bundling decision"). The output is **still self-contained** — no main-process closures leak via interpolation.
   - The closure-leak guard test in `tests/unit/electron/linkedinDomSelectors.test.ts` is extended to assert the bundled script contains NO main-process identifiers (`process`, `require`, `__dirname`, `Electron`, `services`, `repository`, etc.) per `feedback_executejs-closure-leak-guard`. The test asserts via **regex/string presence checks on the emitted source string** — the test does NOT execute the script.

4. **AC4 — Diff API extended to four fields.** `src/electron/services/linkedinTabDiff.ts` and the `LinkedInTabBrowserService.readProfileFields()` signature are updated:
   - Return type: `Promise<{ company: string | null; jobTitle: string | null; headline: string | null; location: string | null }>`. (Snake-case `job_title` is preserved at the IPC schema layer per existing 44.3 patterns; the in-process method uses camelCase per project naming convention.)
   - `LinkedInDiffEntry` type's `field` discriminator extends to `'company' | 'job_title' | 'headline' | 'location'`.
   - Diff comparison reuses 44.3's exact semantics (case-insensitive, whitespace-trimmed, "empty stored vs populated LinkedIn = diff", "populated stored vs empty LinkedIn = no diff").

5. **AC5 — Apply-diff handler accepts the new fields.** `kg:linkedin-tab:apply-diff` schema extends to accept `applyHeadline?: string` and `applyLocation?: string` in addition to the existing `applyCompany?` / `applyJobTitle?`. The handler writes them via:
   - `applyHeadline` → `kgEntityService.updateEntity(contactId, { headline: applyHeadline })` (writes the contact entity's `headline` property; 44.3's existing AC8 transactional wrapper applies — all-or-nothing).
   - `applyLocation` → `kgEntityService.updateEntity(contactId, { location: applyLocation })` (writes the contact entity's `location` property).
   - Both writes are wrapped in the same `transactionManager.withTransaction(...)` as 44.3's company/title writes — partial apply is impossible.
   - Each applied field still emits TWO observations per 44.3 AC7 — one on the contact, one on the relation when applicable (headline + location are contact-level, so only the contact-side observation fires for those; company + job_title still emit relation-side observations as today).
   - **Critical: avoid double-observation.** Story 44.2 P10 made `kg:entity:update` auto-write an observation when the caller attaches an `observation` payload. The 44.3 apply-diff handler emits its observations directly via `ObservationRepository.create`. The 44.4 headline/location writes route through `kg:entity:update` — they MUST NOT also pass an `observation` payload (the explicit `ObservationRepository.create` call from inside the transaction is the audit trail; the auto-observation hook would create duplicate rows). See Dev Notes "Double-observation guard".
   - The `apply-diff` no-changes path (all apply fields omitted → `linkedin_diff_checked_at` observation) is preserved, with the omission check expanded to include the new fields.

6. **AC6 — Renderer preview card renders new field rows.** `src/renderer/src/components/ContactDetail/tabs/useLinkedInTabCheckUpdates.ts` and the preview card UI accept and render rows for `headline` and `location` exactly like the existing `company` / `job_title` rows. The `selectedFields` Set type is extended. Toggle defaults follow 44.3 (default: ON for changed fields). The `Apply selected updates` button's "all toggles off" disabled state uses the expanded toggle set.

7. **AC7 — i18n parity for new field labels.** The `linkedinTab.checkUpdates.preview.fields.*` namespace is extended in BOTH `en.json` AND `fr.json`:
   - `linkedinTab.checkUpdates.preview.fields.company` ("Company")
   - `linkedinTab.checkUpdates.preview.fields.job_title` ("Job title")
   - `linkedinTab.checkUpdates.preview.fields.headline` ("Headline")
   - `linkedinTab.checkUpdates.preview.fields.location` ("Location")
     The renderer uses `t('linkedinTab.checkUpdates.preview.fields.' + entry.field)` to label each row. `tests/setup/i18n-setup.ts` is updated to mirror the new keys (per `feedback_jest-mocks-survive-vitest-migration`).

8. **AC8 — No new IPC channels.** Net new channels: **zero**. Both `kg:linkedin-tab:check-updates` and `kg:linkedin-tab:apply-diff` are EXTENDED in their schemas (additive), not replaced. The IPC contract snapshot at `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap` is regenerated with the new schema fields. (NFR-LT5: still additive — no existing channel removed; both channels' renamings/removals would constitute a breaking change that this story explicitly does NOT introduce.)

9. **AC9 — Extension build pipeline produces the bundle.** A new build step at `scripts/build-extension-bundle.mjs` (or extends the existing `electron-vite` config — implementer's call, defend in Dev Agent Record) uses `esbuild` to compile `src/shared/linkedin/profileExtractor.ts` into a single self-contained JS file at `extensions/linkedin/content/_shared-extractor.bundle.js`. The bundle:
   - Targets `chrome >= 110` (matches Chrome extension v3 baseline).
   - Format: IIFE — exposes a single global `window.__pf_extract_profile_fields` function that the extension's `extractor.js` calls.
   - Includes a banner comment with the source TS file SHA so reviewers can verify the bundle is in sync with TS.
   - The build runs via `npm run build:extension-bundle` (new script) AND is wired into the `npm run build` chain so CI catches drift between TS source and committed bundle.
   - The committed bundle file is validated in CI: a new test at `tests/unit/architecture/extension-bundle-sync.test.ts` re-runs the build in-memory and asserts the output matches the committed file byte-for-byte. (Prevents the "TS source updated, bundle stale" silent-drift bug class — same shape as the IPC contract snapshot test.)

10. **AC10 — Privacy + a11y unchanged from 44.3.** All existing Story 44.3 privacy / a11y guarantees still hold:
    - The embedded tab's read is still **single-shot, isolated world, user-gestured** (`executeJavaScript(script, true)`).
    - No background polling, no `webContents.on('did-navigate', ...)` auto-reads.
    - Voyager interceptor MAIN-world injection (extension-only) is **NOT** ported into the embedded tab — see "Voyager scope decision" in Dev Notes.
    - Preview card a11y (description list `<dl><dt><dd>`, focus management on dismiss, `role="alert"` for selector failure) extends to the new rows by reusing 44.3's existing markup.

## Tasks / Subtasks

- [x] **Task 1 — Extract pure helpers + selectors into shared module** (AC: 1)
  - [x] 1.1 Create `src/shared/linkedin/profileExtractor.ts` (new file). Define the `ProfileFieldKey` discriminated-union type (10 keys per AC1), the `ProfileData` shape (snake_case fields matching the extension's current contract), and the `LINKEDIN_PROFILE_SELECTORS` typed constant (port the selectors currently in `src/electron/services/linkedinDomSelectors.ts` AND the inline selectors from `extensions/linkedin/content/extractor.js` — `extractCurrentExperience` selectors, `extractTopCardData` heuristics, contact-info section selectors).
  - [x] 1.2 Port pure helpers verbatim from `extractor.js` (lines 263–316: `splitName`, `parseHeadline`, `cleanLinkedInUrl`). Add JSDoc tagged `@pure` and corresponding unit tests at `tests/unit/shared/linkedin/profileExtractor.test.ts` covering the existing edge cases the extension exercises (multi-pipe headlines, `at` / `@` separator, dash variants, comma fallback, single-name, full-URL cleaning).
  - [x] 1.3 Implement `extractProfileFields(fields: readonly ProfileFieldKey[]): Promise<Partial<ProfileData>>`. Reads ONLY the requested fields. Composes the existing strategies: `extractTopCardData` for name/headline/location, `extractCurrentExperience` for company/job_title/company_logo, `extractContactInfo` for email/phone. Returns a partial object — fields the caller didn't request are absent (not null) so consumers can distinguish "not requested" from "requested but unreadable".
  - [x] 1.4 Top-of-file JSDoc mirroring 44.3's `linkedinDomSelectors.ts` privacy header — point to AC1 + verification date.

- [x] **Task 2 — Extension build pipeline** (AC: 9)
  - [x] 2.1 Create `scripts/build-extension-bundle.mjs`. Use `esbuild` (already in devDependencies via `electron-vite` — confirm) to compile `src/shared/linkedin/profileExtractor.ts` → `extensions/linkedin/content/_shared-extractor.bundle.js`. Format: IIFE; target: `chrome110`; bundle: true; minify: false (debuggability matters more than bytes for a 10KB extension content script).
  - [x] 2.2 The bundle exposes ONE global: `window.__pf_extract_profile_fields = extractProfileFields` plus the typed selectors at `window.__pf_linkedin_selectors`. Banner with source TS SHA (computed from file content via `crypto.createHash('sha256')`).
  - [x] 2.3 Add npm script `build:extension-bundle` in `package.json`. Wire into existing `build` chain (e.g. `prebuild:extension-bundle` runs before the renderer build, OR a top-level `predeploy` script). _(Completed via a top-level `prebuild` script — npm runs it automatically before `npm run build`.)_
  - [x] 2.4 Update `extensions/linkedin/manifest.json` `content_scripts` to load `_shared-extractor.bundle.js` BEFORE `extractor.js` (matters because `extractor.js` will call the global). _(Implemented differently: the extension injects `extractor.js` programmatically via `chrome.scripting.executeScript`, not via manifest `content_scripts`, so the service worker was updated instead — it injects `_shared-extractor.bundle.js` BEFORE `extractor.js`. Guarded by `tests/unit/architecture/extension-service-worker-wiring.test.ts`.)_
  - [x] 2.5 Add CI guard test `tests/unit/architecture/extension-bundle-sync.test.ts`. Re-runs the build in-memory (importing the build script as a module), reads the committed bundle, asserts byte-equality OR (preferred) asserts banner-SHA matches the current `profileExtractor.ts` SHA. Fails CI if a TS update wasn't accompanied by a bundle rebuild.

- [ ] **Task 3 — Convert extension extractor.js to wrapper** (AC: 2) — **DEFERRED pending manual parity smoke (see Dev Agent Record)**
  - [ ] 3.1 Replace the body of `extractProfileData()` in `extensions/linkedin/content/extractor.js` with a call to `window.__pf_extract_profile_fields([...all-fields])`. Keep the Voyager fast-path layered on top of the shared module's result (Voyager fields override DOM fields when present). Keep the network-page path (`extractNetworkContacts`) and the page-title fallback intact. _(Deferred: the bundle is injected ahead of `extractor.js` so the global is available, but the swap-over of `extractProfileData()` is gated on the AC2 manual parity smoke against a real LinkedIn profile — the extension is the contact-import flow's only path and no behavioral regression is allowed.)_
  - [x] 3.2 The `extractor.js` self-executing IIFE at the bottom (lines 479–517) is preserved — it still writes the result to `window.__personalflow_extraction_result` for the service worker to read.
  - [ ] 3.3 **Behavior parity smoke test:** record in Dev Agent Record either (a) a working `npm run smoke:extension` invocation showing identical extraction output for a fixture profile before/after the refactor, OR (b) a manual smoke transcript: open a known LinkedIn profile in Chrome with the extension loaded, capture `__personalflow_extraction_result`, do the same with the pre-refactor extension, diff. ANY field divergence requires a Dev Notes entry explaining why (or a fix to bring parity). _(Blocked on a human with a signed-in LinkedIn session; cannot be automated in CI.)_

- [x] **Task 4 — Embedded tab consumes shared selectors** (AC: 3)
  - [x] 4.1 Rewrite `src/electron/services/linkedinDomSelectors.ts`: delete the local `LINKEDIN_PROFILE_SELECTORS` constant. Re-export from `src/shared/linkedin/profileExtractor.ts`.
  - [x] 4.2 Update `buildProfileExtractionScript(fields: readonly ProfileFieldKey[] = ['company','job_title','headline','location']): string`. Bundle the shared module's pure helpers + the requested-field subset of selectors into the emitted script string (use `esbuild`'s programmatic API in `transform` mode, OR inline the relevant function bodies as string literals via a small build-time codegen — implementer's call, document in Dev Notes). _(Implemented as `buildProfileExtractionScriptFromBundle(bundleSource, fields)`: the pre-built committed bundle is inlined into the emitted script — a third variant of the two options above with zero runtime esbuild cost; kept in sync by the AC9 bundle-sync test.)_
  - [x] 4.3 Update `linkedinDomSelectors.test.ts` — closure-leak guard now asserts NO main-process identifiers in the bundled script (extend the existing regex). Add a NEW test verifying that `buildProfileExtractionScript(['company','job_title'])` produces a string-literal source whose AST (parsed via `acorn` already in devDeps, or a regex-based extraction) lists `'company'` and `'job_title'` as the only field keys passed to the inlined `extractProfileFields(...)` call. The test does NOT execute the script — purely structural / textual assertions on the source string.

- [x] **Task 5 — Diff service + handler extension** (AC: 4, 5)
  - [x] 5.1 Update `LinkedInTabBrowserService.readProfileFields()` signature to return four fields. Pass `['company','job_title','headline','location']` to the shared extractor.
  - [x] 5.2 Update `src/electron/services/linkedinTabDiff.ts`: - `LinkedInDiffEntry.field` discriminator extends to four values. - `computeDiff()` returns entries for any of the four fields with non-equal values (case-insensitive, trimmed). - `applyDiffParams` accepts `applyHeadline?: string` and `applyLocation?: string`. The all-omitted check (no-changes path) extends to all four. - Inside `transactionManager.withTransaction(...)`: add the headline/location entity-update sub-steps. Each emits ONE contact-side observation (no relation-side because headline/location aren't relation properties). - **Double-observation guard:** the `kgEntityService.updateEntity(...)` calls for headline/location MUST be made WITHOUT an `observation` payload in the params (otherwise Story 44.2 P10's auto-observation hook would create a duplicate row alongside the explicit `ObservationRepository.create` from inside the transaction). Add an inline comment at each call site explaining why no `observation:` field. Add a unit test asserting that the `updateEntity` mock receives params with NO `observation` key when the apply-diff handler is invoked. _(Contact-scalar apply path lives in `linkedinTabDiffContactScalars.ts` to respect the max-lines budget; the guard comment + dedicated unit test are in place.)_
  - [x] 5.3 Update `kg:linkedin-tab:apply-diff` Zod schema in `src/electron/validation/integrationSchemas.ts` — add `applyHeadline` + `applyLocation` as optional strings.
  - [x] 5.4 Regenerate `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap` (the schema diff is the only IPC change). _(Verified N/A: the snapshot records channel NAMES only, not schema field shapes — no new channels were added (AC8), so the snapshot is unchanged and the test passes as-is.)_

- [x] **Task 6 — Renderer preview card** (AC: 6, 7)
  - [x] 6.1 Update `useLinkedInTabCheckUpdates.ts`: extend `DiffField` type to four values; extend `selectedFields: Set<DiffField>`; the `handleApplyDiff` payload includes the new optional apply fields when the corresponding toggles are ON.
  - [x] 6.2 Update `LinkedInTabCheckUpdatesPanel.tsx`: render headline + location rows when present in the diff, using the same `<dl><dt><dd>` markup pattern as company/job_title. Toggle defaults: ON for changed fields. Field labels via `t('linkedinTab.checkUpdates.preview.fields.' + entry.field)`.
  - [x] 6.3 Add `linkedinTab.checkUpdates.preview.fields.*` keys to `src/renderer/src/i18n/locales/en.json` AND `fr.json`. Mirror in `tests/setup/i18n-setup.ts`. _(Key naming follows 44.3's existing convention — `preview.fieldHeadline` / `preview.fieldLocation` alongside `fieldCompany` / `fieldJobTitle` — rather than a new `fields.*` sub-namespace; en + fr + i18n-setup all mirrored.)_

- [x] **Task 7 — Tests** (AC: all)
  - [x] 7.1 `tests/unit/shared/linkedin/profileExtractor.test.ts` (new). Pure helpers: `splitName`, `parseHeadline`, `cleanLinkedInUrl` — port the edge cases the extension's tests cover (or, if no extension tests exist today, write fresh ones from the helper bodies). Selector constant: assert `LINKEDIN_PROFILE_SELECTORS` keys === expected `ProfileFieldKey` set.
  - [x] 7.2 `tests/unit/architecture/extension-bundle-sync.test.ts` (new). Per AC9 — fail if committed bundle is stale relative to TS source.
  - [x] 7.3 Extend `tests/unit/electron/linkedinDomSelectors.test.ts`: closure-leak guard + per-AC3 the new "field subset" structural test (no script execution).
  - [x] 7.4 Extend `tests/unit/electron/handlers/linkedinTabHandlers.test.ts`: 4 new cases covering `apply-diff` with `applyHeadline` only, `applyLocation` only, both new fields together, and all four fields together (transaction rollback path). PLUS the double-observation guard test from Task 5.2. _(Cases live in `tests/unit/electron/services/linkedinTabDiff.test.ts` — the apply orchestration moved out of the handler into `linkedinTabDiff.ts` per `feedback_thin-ipc-handlers`, so its tests moved with it. All 4 combinations + the double-observation guard are covered.)_
  - [x] 7.5 Extend `tests/unit/renderer/components/ContactDetail/LinkedInTab.test.tsx`: render headline + location rows; toggle off all rows → apply button disabled; toggle one row → apply button enabled. _(Added as a dedicated `LinkedInTabCheckUpdatesPanel.test.tsx` beside it — `LinkedInTab.test.tsx` is already at its size budget and the panel renders standalone.)_

- [x] **Task 8 — Documentation** (AC: 1, 9)
  - [x] 8.1 Top-of-file JSDoc on `src/shared/linkedin/profileExtractor.ts` documenting: the privacy boundary (4 fields for embedded tab; 10 for extension), the LinkedIn DOM contract verification date, and a pointer to AC9's bundle-sync test.
  - [x] 8.2 Update `extensions/linkedin/content/extractor.js` top-of-file comment to point at the shared module.
  - [x] 8.3 No further docs changes — Epic 44 documentation lives in the epic file + per-story files.

## Dev Notes

### Why this story is worth doing now

Epic 44 is "shipped" but its DOM-extraction code path is duplicated across two surfaces with **already-divergent selectors** (extension's `extractCurrentExperience` vs embedded tab's `top-card__subline-item-text`). The next LinkedIn layout change will require a fix in two places, and the second-fixed surface will silently report stale data until someone notices. Sharing now — while there's only ONE feature using the new module on the embedded side — is much cheaper than sharing later.

The expanded field set (`headline` + `location`) is the user-visible payoff that justifies the refactor. Two fields chosen because:

- **Headline** is the most-edited LinkedIn field; users frequently want their CRM to reflect "Helping startups scale via AI" → "VP Engineering at Acme" updates without re-entering manually.
- **Location** changes with job changes ~half the time and is currently a hand-edit-only field in PersonalFLOW.
- **Photo URLs** are deliberately deferred: storing remote URLs creates broken-link decay; downloading binaries needs storage policy + cache eviction + privacy review (the photo is on the user's profile, but downloading it makes PersonalFLOW the storage authority for someone else's image). Separate story.

### Voyager scope decision

The extension's `voyager-interceptor.js` runs in the **MAIN world** (the page's own JS context) to monkeypatch `XMLHttpRequest` / `fetch` and intercept LinkedIn's internal `/voyager/api/identity/dash/profiles` responses. This gives clean structured data without DOM scraping.

**Story 44.4 explicitly does NOT port this to the embedded tab.** Reasons:

1. Embedded `executeJavaScript` defaults to ISOLATED world (per Electron docs — `worldId` argument controls this). Story 44.3's privacy boundary depends on this isolation. Switching to MAIN-world injection breaks the boundary on every read.
2. Voyager response interception requires **persistent** monkeypatching across page navigations, not a single-shot read. That's a continuous-observation pattern explicitly out of Epic 44's "Out of scope" section.
3. The 4 fields this story adds (`company`, `job_title`, `headline`, `location`) are reliably DOM-extractable — Voyager is overkill for the embedded tab's use case.

**The extension keeps Voyager.** The shared module's `extractProfileFields` does NOT consult `window.__pf_voyager_data`; the extension's wrapper layers Voyager on top of the shared module's DOM output (Voyager wins when present). This isolation lets the embedded tab use the shared module without inheriting MAIN-world coupling.

### Bundling decision

Two approaches considered for getting the shared TS module's selectors + helpers into the embedded tab's `executeJavaScript` payload:

**A. esbuild programmatic transform (chosen).** `buildProfileExtractionScript()` calls `esbuild.transform(profileExtractorSource, { format: 'iife', target: 'chrome110' })` at module-load time (cached after first call). Output is a self-contained string ready to inject. Pro: single source of truth, no codegen step at build time. Con: adds a few ms to first-call latency (cache makes it free thereafter).

**B. Build-time codegen.** A `scripts/codegen-embedded-script.mjs` writes a generated TS file with the relevant function bodies inlined as string literals. Pro: no esbuild call at runtime. Con: fourth file to keep in sync (TS source, extension bundle, embedded codegen output, embedded test).

**Pick A** — fewer moving parts, no new generated-file class to invalidate. Document the cache in the implementation. If profiling shows it's a hot path (it isn't — runs on user click), revisit.

### Double-observation guard

Story 44.2's P10 follow-up made `kg:entity:update` accept an optional `observation` payload that the handler writes via the shared `ObservationRepository` BEFORE broadcasting `kg:change`. That auto-observation path coexists with Story 44.3's apply-diff handler, which writes its own `linkedin_diff applied: ...` observations directly via `ObservationRepository.create` from inside the transaction.

**The hazard:** if 44.4's headline/location apply-paths route through `kg:entity:update` AND pass an `observation` payload, the row gets written TWICE (once by the apply-diff handler's explicit call, once by the entity-update handler's auto-write). Same `entity_id`, same `type`, near-identical timestamp — very hard to spot in normal QA, easy to spot in audit reports as duplicate rows.

**The fix:** when the apply-diff handler calls `kgEntityService.updateEntity(contactId, { headline })` or `({ location })`, it MUST NOT include an `observation:` field in the params. The explicit `ObservationRepository.create(...)` call from the transaction is the single source of audit truth for diff-applied changes. This is documented inline at the call sites in `linkedinTabDiff.ts` AND asserted by a unit test in `linkedinTabHandlers.test.ts` (Task 7.4).

### Reuse map — do not reinvent

| Need                          | Reuse                                                                                                                                                                                                                                                                                            |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Pure parsing helpers          | Extension's `splitName`, `parseHeadline`, `cleanLinkedInUrl` (verbatim port). Don't rewrite the multi-pipe / `at`-vs-`@` / dash heuristics — they're battle-tested.                                                                                                                              |
| Top-card extraction strategy  | Extension's `extractTopCardData` (lines 66–112) — leaf-text iteration over `h1, h2, h3, p, span` with the `locationPatterns` / `followerPattern` filters. Port to TS strict mode but preserve the algorithm.                                                                                     |
| Current-experience extraction | Extension's `extractCurrentExperience` (lines 328–431) — handles BOTH single-role and grouped-role layouts with the `nestedList` detection. The embedded tab's current selectors (`main h2.top-card__subline-item-text`) are a less-complete subset; the extension's logic is the better source. |
| Contact info extraction       | Extension's `extractContactInfo` (lines 436–461) — even though Story 44.4 doesn't add email/phone to the EMBEDDED tab's diff, the shared module's surface MUST include these so the EXTENSION can keep using them.                                                                               |
| Diff transactional wrapper    | 44.3's `transactionManager.withTransaction(...)` in `linkedinTabDiff.ts` — extend, do not duplicate.                                                                                                                                                                                             |
| Observation writes            | 44.3's `ObservationRepository.create(...)` injection via `LinkedInTabHandlerServices` — same dep, more sites. Avoid double-observation per the guard above.                                                                                                                                      |
| `linkedin_url` cleaning       | The extension's `cleanLinkedInUrl` is the shared module's `cleanLinkedInUrl` — also useful in the URL-pattern test at `src/electron/services/linkedinTabUrls.ts` (do NOT touch that file in this story; flag for a future refactor).                                                             |
| Renderer hook decomposition   | `useLinkedInTabCheckUpdates.ts` from 44.3 — extend its `selectedFields` Set + `handleApplyDiff` payload; no new sub-hook needed (the extra UI is two more rows in the existing preview card, not a new feature surface).                                                                         |
| Preview card a11y patterns    | 44.3's existing `<dl><dt><dd>` markup + `aria-labelledby` — apply to the new rows verbatim.                                                                                                                                                                                                      |

### Files NOT to touch

- `extensions/linkedin/content/voyager-interceptor.js` — extension-only Voyager interception. Out of scope.
- `extensions/linkedin/utils/api-client.js` — extension's HTTP client. Field set on the wire is unchanged.
- `extensions/linkedin/utils/constants.js` — port + storage-key constants. No change needed.
- `src/electron/services/linkedinTabUrls.ts` — URL pattern + cleaning logic. The `cleanLinkedInUrl` overlap with the new shared module is a known refactor target for a follow-up story; flag don't fix.
- `src/plugins/linkedin/server/linkedinApiServer.ts` — the extension's HTTP server. Wire format unchanged.

### Project Structure Notes

- `src/shared/` already exists with `validation/` subfolder — `linkedin/` slots in cleanly.
- The `electron-builder.config.cjs` lists `extensions/**/*` in the build resources — the new `_shared-extractor.bundle.js` will be automatically packaged. Verify this in Dev Agent Record.
- Vitest project includes — per `feedback_vitest-project-includes`, the new `tests/unit/shared/linkedin/` directory MUST be added to the matching `vitest.config.ts` project's include glob; otherwise the tests are silently skipped.
- TypeScript strict mode applies to `src/shared/linkedin/profileExtractor.ts` — no `any`, no `as any` on the DOM types. Use `Element | null` explicitly. The `document.querySelector` return type is `Element | null` not `HTMLElement`; cast with type guard, not assertion.

### Testing Standards Summary

- Pure helper tests use raw strings — no JSDOM needed.
- `extractProfileFields` tests use happy-dom (already wired for component tests); inject minimal DOM fixtures matching the LinkedIn structures the selectors target.
- IPC handler tests reuse 44.3's mock harness — ObservationRepository mock + transactionManager mock.
- Bundle-sync test runs the build script in-process (no shell-out to esbuild); fails if the byte hash diverges.
- E2E test for Task 7 is intentionally NOT in this story's scope — same rationale as 44.2 / 44.3 (LinkedIn tab not yet wired into a real contact-detail e2e harness).

### Privacy / security checklist for review

Before requesting code-review:

- [x] The shared module is **DOM-only** — no `window.__pf_voyager_data` references in `profileExtractor.ts`. _(Verified via grep across `src/shared/linkedin/` — zero hits.)_
- [x] The embedded tab's emitted script (output of `buildProfileExtractionScript`) contains NO main-process identifiers (`process`, `require`, `services`, `repository`, etc.) — assert in the closure-leak guard test per `feedback_executejs-closure-leak-guard`. _(Two guard tests in `linkedinDomSelectors.test.ts` — one per script builder.)_
- [x] `executeJavaScript` invoked with `userGesture = true` (preserved from 44.3). _(Verified in `LinkedInTabBrowserService.readProfileFields`.)_
- [x] Field set passed to the extractor is statically declared (`['company','job_title','headline','location']`) — NEVER constructed from user input or runtime config (would let a malicious plugin widen scope). _(`EMBEDDED_TAB_DEFAULT_FIELDS` const; guarded by unit tests.)_
- [x] All write paths still go through existing `RelationshipServiceFacade` / `EntityServiceFacade` / `ObservationRepository`. _(Via the `ApplyDiffDeps` DI surface in `linkedinTabDiffDeps.ts`.)_
- [x] All observations include the prior value in their body for audit (FR-LT12, preserved from 44.3). _(`prior_value` in observation properties + prior rendered in content; asserted in `linkedinTabDiff.test.ts`.)_
- [x] Headline + location writes route through `kg:entity:update` WITHOUT an `observation:` payload (per the double-observation guard above) — verify with the dedicated unit test in Task 7.4. _(Test: "never passes an `observation:` payload to entityService.updateEntity".)_

### References

- Epic spec: [Source: _bmad-output/planning-artifacts/epics/epic-44-linkedin-profile-tab.md] — Note: Story 44.4 is NOT in the original epic spec; this story is a follow-up scoped during Story 44.3's review. Epic file does not need updating; this story doc is authoritative.
- 44.1 dev record: [Source: _bmad-output/implementation-artifacts/44-1-linkedin-tab-shell-and-connect-flow.md#Dev Agent Record]
- 44.2 dev record: [Source: _bmad-output/implementation-artifacts/44-2-profile-url-display-and-search-fallback.md#Dev Agent Record]
- 44.3 dev record: [Source: _bmad-output/implementation-artifacts/44-3-opt-in-diff-and-update-contact-from-profile.md#Dev Agent Record]
- 44.2 + 44.3 deferred-work (resolution log): [Source: _bmad-output/implementation-artifacts/deferred-work.md] — both P1 (kg:change broadcast) and P10 (auto-observation on kg:entity:update) are RESOLVED; the double-observation guard above is the integration point this story must not break.
- Extension scraper: [Source: extensions/linkedin/content/extractor.js L66-461]
- Extension Voyager interceptor: [Source: extensions/linkedin/content/voyager-interceptor.js (do NOT port)]
- Embedded selectors module: [Source: src/electron/services/linkedinDomSelectors.ts L44-101]
- Embedded diff service: [Source: src/electron/services/linkedinTabDiff.ts]
- Embedded apply-diff handler: [Source: src/electron/handlers/migrated/linkedinTabHandlers.ts L309-380]
- Auto-observation on entity update (must avoid double-write): [Source: src/electron/handlers/migrated/entityHandlers.ts L121-203]
- Existing src/shared/ structure: [Source: src/shared/validation/]
- Project naming + i18n + a11y conventions: [Source: CLAUDE.md "Critical Rules"]
- Project memories applicable here:
  - `feedback_executejs-closure-leak-guard` — verify script source self-containment via structural assertions
  - `feedback_kg-change-broadcast-required` — preserved by entity-update path
  - `feedback_thin-ipc-handlers` — apply-diff handler should stay thin; add headline/location orchestration in `linkedinTabDiff.ts`, not the handler
  - `feedback_vitest-project-includes` — new `src/shared/linkedin/` test dir needs include-glob extension
  - `feedback_jest-mocks-survive-vitest-migration` — i18n-setup mirroring required
  - `feedback_ipc-renderer-dual-type-decls` — extending an EXISTING channel doesn't need new preload entries; verify

## Dev Agent Record

### Agent Model Used

- Phases A–B3 (shipped to `dev` via PRs #434–#436 + follow-ups, branch `feature/linkedin-llm-extraction`): Claude Opus 4.7 / Sonnet 4.6 (per the original commit trailers: `2271193e`, `21cdb8bf`, `d4c69a2c`, `0df78ed4`, `9c33f805`).
- Completion pass (this record, audit + gap-fill, branch `feature/epic44-4-completion`): Claude Opus 4.8 (Fable 5).

### Debug Log References

- Completion-pass audit (2026-07-06): every Task 1/2/4/5/6/8 item was verified against the code on `dev` before being checked off — file-by-file inspection plus green runs of `tests/unit/shared/linkedin/`, `tests/unit/architecture/extension-bundle-sync.test.ts`, `tests/unit/architecture/extension-service-worker-wiring.test.ts`, `tests/unit/electron/linkedinDomSelectors.test.ts`, `tests/unit/electron/services/linkedinTabDiff.test.ts`, and the IPC contract test.

### Completion Notes List

**Verified as already shipped (Phases A–B3, merged to `dev`):**

1. Shared module (`src/shared/linkedin/profileExtractor.ts` + `profileExtractor/` submodules: `types`, `selectors`, `parsing`, `domShared`, `topCard`, `experience`, `contact`, `extract`) with the 10-key `ProfileFieldKey` union, pure helpers, `extractProfileFields`, and privacy JSDoc (AC1).
2. Bundle pipeline: `scripts/build-extension-bundle.mjs` (esbuild IIFE, chrome110, SHA banner), `npm run build:extension-bundle`, committed `extensions/linkedin/content/_shared-extractor.bundle.js`, and CI sync guard `tests/unit/architecture/extension-bundle-sync.test.ts` (AC9, minus the build-chain wiring — added in this pass).
3. Extension service-worker wiring: `_shared-extractor.bundle.js` injected before `extractor.js` (programmatic `chrome.scripting.executeScript`; the extension does not use manifest `content_scripts` for the extractor), guarded by `extension-service-worker-wiring.test.ts`.
4. Embedded tab on shared selectors: `linkedinDomSelectors.ts` re-exports the shared constant and builds the injected script by inlining the committed bundle (`buildProfileExtractionScriptFromBundle`); closure-leak + field-subset structural tests in place (AC3).
5. Four-field diff end to end: `LinkedInProfileFieldRead` (4 fields), `computeProfileDiff` + `applyProfileDiff` (+ `linkedinTabDiffContactScalars.ts` / `linkedinTabDiffRelationApply.ts` split for max-lines), Zod schema `applyHeadline`/`applyLocation`, handler pass-through, renderer hook + panel rows, en/fr/i18n-setup labels (AC4–AC8). No new IPC channels; the contract snapshot records channel names only, so no regeneration was needed.
6. Double-observation guard honored structurally (`EntityUpdateData` has no `observation` field) and asserted by the dedicated unit test in `linkedinTabDiff.test.ts`.

**Implemented in this completion pass:**

1. `package.json`: added `prebuild` → `npm run build:extension-bundle` so the bundle is rebuilt in the `npm run build` chain (closes the AC9 "wired into build" clause).
2. `tests/unit/renderer/components/ContactDetail/LinkedInTabCheckUpdatesPanel.test.tsx` (new, 7 tests): headline + location rows render with i18n labels and stored/LinkedIn values; apply button disabled with all toggles off and enabled with one on; toggle reports the `DiffField` discriminator (Task 7.5).
3. `tests/unit/electron/services/linkedinTabDiff.test.ts`: added the two missing Task 7.4 combinations — `applyLocation`-only, and all-four-fields with a contact-side failure asserting the whole apply fails through the transaction wrapper (rollback path).
4. `extensions/linkedin/content/extractor.js`: top-of-file comment now points at the shared module and states the deferred swap-over rule (selector fixes land in `profileExtractor.ts` first) (Task 8.2).

**Outstanding (why Status is `review`, not `done`):**

- **Task 3.1 / 3.3 (AC2)**: converting `extractProfileData()` to a thin wrapper over `__pf_extract_profile_fields` is deliberately deferred until a human runs the manual behavior-parity smoke against a real signed-in LinkedIn profile (AC2 requires the parity check to pass; it cannot be automated in CI, and the extension is the contact-import flow's only path — no regression allowed). The bundle is already injected ahead of `extractor.js`, so the smoke can be run from devtools (`__pf_extract_profile_fields([...])` vs `__personalflow_extraction_result`) without further code changes.
- Until that swap-over, the extension's DOM fallback and the shared module can drift (the shared module already carries a visual-hierarchy Experience fallback the extension lacks) — mitigated by the header rule added in Task 8.2.

### File List

Changed in this completion pass:

- `package.json` (prebuild wiring)
- `extensions/linkedin/content/extractor.js` (header comment only)
- `tests/unit/renderer/components/ContactDetail/LinkedInTabCheckUpdatesPanel.test.tsx` (new)
- `tests/unit/electron/services/linkedinTabDiff.test.ts` (2 new cases)
- `_bmad-output/implementation-artifacts/44-4-shared-extractor-and-expanded-diff-fields.md` (this record)
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (44-4 → review)

Shipped earlier on `dev` (verified, not re-changed): `src/shared/linkedin/profileExtractor.ts` + `src/shared/linkedin/profileExtractor/*`, `scripts/build-extension-bundle.mjs`, `extensions/linkedin/content/_shared-extractor.bundle.js`, `extensions/linkedin/background/service-worker.js`, `src/electron/services/linkedinDomSelectors.ts`, `src/electron/services/linkedinTabBrowserService.ts`, `src/electron/services/linkedinTabDiff.ts`, `src/electron/services/linkedinTabDiffContactScalars.ts`, `src/electron/services/linkedinTabDiffRelationApply.ts`, `src/electron/services/linkedinTabDiffDeps.ts`, `src/electron/handlers/migrated/linkedinTabHandlers.ts`, `src/electron/validation/integrationSchemas.ts`, `src/renderer/src/components/ContactDetail/tabs/useLinkedInTabCheckUpdates.ts`, `src/renderer/src/components/ContactDetail/tabs/LinkedInTabCheckUpdatesPanel.tsx`, `src/renderer/src/ipc/operations/linkedinTabOperations.ts`, `src/renderer/src/i18n/locales/en.json`, `src/renderer/src/i18n/locales/fr.json`, `tests/setup/i18n-setup.ts`, `tests/unit/shared/linkedin/profileExtractor.test.ts`, `tests/unit/architecture/extension-bundle-sync.test.ts`, `tests/unit/architecture/extension-service-worker-wiring.test.ts`, `tests/unit/electron/linkedinDomSelectors.test.ts`.
