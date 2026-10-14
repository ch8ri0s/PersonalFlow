# Story 50.4: "Update Existing" Capture Affordance in the Extension

Status: done

## Story

As a networker capturing a known profile,
I want the popup to tell me who it matched and what will change,
so that I confirm an update instead of accidentally creating a copy.

**Epic context:** Story 50.3 made the backend route a URL-matched capture to an update and stop manufacturing duplicates. Story 50.4 brings that decision to the surface: the Chrome-extension popup detects the URL match, shows an "Update `<name>`" primary action with a field-level preview of the incoming changes, and removes the legacy "Merge" button that silently posted `create_anyway` (arch-review UU-2 / `popup.js` `btn-merge`). This is the UX-DR2 affordance — the user consciously confirms an update rather than blindly minting a copy.

**Audience:** Chrome extension (plain JS: `popup.js`, `popup.html`, `api-client.js`, `constants.js`) + a rebuild of the committed shared-extractor bundle. NO TypeScript/service change (the backend contract shipped in 50.3). This is a UI + client-API story.

**Key correction to the arch-review snapshot:** the popup already has an _update mode_ (`setUpdateMode`, `existingContactId`, `btn-save-new`) driven by a **name** lookup (`lookupContact(firstName, lastName)`). Story 50.4 (a) switches the match signal to the **normalized URL** (name is a weak fallback), (b) adds the **field-level change preview**, and (c) removes the still-present legacy `btn-merge` = `create_anyway`. Do not assume a greenfield popup — you are refactoring the existing update-mode flow.

## Acceptance Criteria

1. **AC1 — URL-matched primary action is "Update `<name>`".** When the popup's lookup finds a URL-matched contact, the capture form's PRIMARY button reads "Update `<name>`" (not the generic "Save to PersonalFLOW"), and clicking it issues an update (PUT to `/contact/:id`) — never a create. (UX-DR2)

2. **AC2 — Field-level preview of incoming changes.** In update mode, the form shows a per-field preview of what the capture will change on the matched contact: for each field that differs, show `field: <stored> → <incoming>`. Fields where the capture read null/empty are NOT shown as deletions (never-delete rule surfaced in the UI). Unchanged fields are not listed (or shown muted).

3. **AC3 — Match is by normalized URL, not name.** The lookup that drives update mode keys off the profile's `linkedin_url`. When a URL match exists, name lookup does not decide the affordance. Name lookup remains only as a fallback when the captured profile has no usable URL. (Consumes Story 50.3's URL-match backend.)

4. **AC4 — Legacy "Merge" button removed.** The `btn-merge` button (which posts `create_anyway` with the TODO comment "merge = create_anyway") is removed from `popup.html` and its handler removed from `popup.js`. No path in the popup silently creates a duplicate under the label "merge". The `state-duplicate` UI is either removed or repurposed so it never offers a silent-duplicate action.

5. **AC5 — "Create contact" remains primary when no match.** When lookup finds NO match, the primary action stays "Save to PersonalFLOW" / "Create contact" and the flow creates a new contact as today. Update-mode UI (banner, preview, save-as-new) stays hidden.

6. **AC6 — Explicit "Save as new" escape hatch preserved.** In update mode, a secondary "Save as new contact" action (`btn-save-new`, posting `create_anyway`) remains for the genuine "different person, same-ish name/URL" case — but it is clearly secondary to the "Update `<name>`" primary. (This is the _legitimate_ `create_anyway`, distinct from the removed `btn-merge`.)

7. **AC7 — Rebuilt bundle passes the sync test.** After any change to a file that feeds `src/shared/linkedin/profileExtractor.ts`, run `npm run build:extension-bundle` and commit the regenerated `extensions/linkedin/content/_shared-extractor.bundle.js` so `tests/unit/architecture/extension-bundle-sync.test.ts` passes. If this story does NOT touch the extractor TS source, the bundle SHA is unchanged and the test already passes — but run the build + the test to confirm no drift is introduced. (Do NOT hand-edit the bundle.)

8. **AC8 — Preview data comes from the backend match, not a second scrape.** The field preview compares the freshly-captured form values against the matched contact's CURRENT stored values. The lookup response must therefore return the matched contact's current field values (name, job_title, company, location, headline, linkedin_url, …). Extend the lookup/check response (or reuse Story 50.3's match payload) to include them. Do not perform a second DOM extraction to build the preview.

9. **AC9 — No hardcoded user-facing strings regress i18n posture.** The extension popup is plain HTML/JS outside the app's i18next system (it already uses literal English strings). Keep new strings consistent with the existing popup copy style; do NOT introduce a new i18n framework here. (The app's i18n rule applies to the React renderer, not the standalone extension.)

10. **AC10 — Update/no-match/create flows all reach a truthful success state.** Update ⇒ "`<name>` updated!"; create ⇒ "`<name>` saved!"; skip ⇒ "Skipped." The messages match what the backend actually did (leaning on Story 50.3's `was_updated` / `is_new` response fields), never claiming "merged" for a silent duplicate.

## Tasks / Subtasks

- [x] **Task 1 — Switch match signal to normalized URL** (AC: 3, 8)
  - [x] 1.1 `popup.js` `init()` now does a URL-first match: `checkDuplicate(linkedin_url)` when present.
  - [x] 1.2 Name lookup (`lookupContact`) kept ONLY as the fallback when the capture has no `linkedin_url`.
  - [x] 1.3 **Open Q1 resolved:** extended `handleDuplicateCheck` (`/check`) to return the matched contact's scalar fields (`job_title/company/location/headline/linkedin_url`) from the already-fetched entity — additive (existing tests assert field-by-field, so nothing breaks). `checkDuplicate` needs no client change; the richer contact arrives automatically. No second scrape.

- [x] **Task 2 — Field-level change preview** (AC: 2, 8)
  - [x] 2.1 `<ul id="update-preview" hidden>` added to `popup.html` beside the banner.
  - [x] 2.2 `renderUpdatePreview` builds `label: <from|—> → <to>` rows via `createElement`+`textContent` (no innerHTML → no XSS surface; the old `escapeHtml` is now removed).
  - [x] 2.3 Never-delete diff in pure `computeUpdatePreview` (`popup-logic.js`): case-insensitive + trimmed compare; empty incoming is NOT a change; a "→ empty" deletion row is never produced — mirrors 50.3's `buildUpdateContactData` strip + `readFormData`'s empty-drop.
  - [x] 2.4 Values rendered via `textContent` (safer than `escapeHtml`+innerHTML).

- [x] **Task 3 — Rework the primary/secondary actions** (AC: 1, 4, 5, 6)
  - [x] 3.1 `setUpdateMode(true)`: primary `btn-save` → `Update <name>`, banner + `#update-preview` shown, `btn-save-new` secondary; `setUpdateMode(false)`: "Save to PersonalFLOW", all update UI hidden.
  - [x] 3.2 `handleSaveContact` update branch PUTs via `updateContact` → "`<name>` updated!"; create branch POSTs as before.
  - [x] 3.3 **Open Q2 resolved:** removed `btn-merge` + `btn-save-anyway` + `btn-skip` + the whole `state-duplicate` block (markup + `showDuplicateState` + listeners). The rare save-time `duplicates_found` now routes INTO update mode (`enterUpdateMode`), never a silent `create_anyway`. Legitimate `btn-save-new` ("Save as New Contact") kept.

- [x] **Task 4 — Rebuild bundle + verify sync** (AC: 7)
  - [x] 4.1 No extractor TS touched — popup/html/css/api-client edits don't feed the bundle.
  - [x] 4.2 `npm run build:extension-bundle` → `_shared-extractor.bundle.js` byte-identical (git clean); `extension-bundle-sync.test.ts` green.

- [x] **Task 5 — Tests** (AC: 1–6, 10)
  - [x] 5.1 **Open Q3 resolved:** the popup runs `init()` at import + touches `chrome.*`, so it's not directly importable; the extension JS is neither linted nor typechecked. Extracted the diff/decision logic into pure `popup-logic.js` (node-testable) and guarded the DOM ACs with STATIC file-content assertions (mirroring `extension-service-worker-wiring.test.ts`'s `vi.mock('fs')` dodge).
  - [x] 5.2 `popup-logic.test.ts` (12): `computeUpdatePreview` (changed/unchanged/never-delete/from-empty/email-phone-excluded), `normalizeStoredContact`, `matchedDisplayName`. `popup-markup.test.ts` (6): `#update-preview` present, `btn-merge`/`btn-save-anyway`/`state-duplicate`/`showDuplicateState`/"merge = create_anyway" absent, `checkDuplicate(` + `Update ${` present, exactly one `'create_anyway'` (the save-as-new path).
  - [x] 5.3 `extension-bundle-sync.test.ts` green.

- [x] **Task 6 — Verify gate** (AC: all)
  - [x] 6.1 `npm run typecheck` exit 0; `eslint --max-warnings=0` on the one lint-covered changed file (`linkedinApiHandlers.ts`) clean (`extensions/**/*.js` is globally lint-ignored — expected).
  - [x] 6.2 Automated coverage stands in for the manual smoke: 114 tests green across the extension logic/markup, `/check` handler, e2e, and integration suites.

## Dev Notes

### Current popup state machine (read before editing — arch review was partly stale)

- `popup.js` ALREADY has: `existingContactId`, `setUpdateMode(isUpdate)`, a name-based `lookupContact` at init, `handleSaveContact` branching on `isUpdate` (PUT update vs POST create), and a `btn-save-new` "Save as new (create_anyway)" secondary. So update mode EXISTS — you are upgrading it, not building it.
- STILL PRESENT and to be removed: `btn-merge` handler (`popup.js:464–475`) with the literal comment `// For now, merge = create_anyway (full merge requires entity ID matching)` and `state-duplicate` UI (`popup.html:123–130`). This is the exact UU-2 silent-duplicate affordance the epic AC says to remove.
- `existing-contact-banner` (`popup.html:52`) currently says "This contact already exists — saving will…". Update its copy for the URL-match + preview flow.
- `api-client.js` exports: `lookupContact(firstName,lastName)` → `/lookup`, `updateContact(id, data)` → PUT `/contact/:id`, `checkDuplicate(linkedinUrl)` → `/check?linkedin_url=`, `sendContact(data, handling)` → POST `/contact`. Use `checkDuplicate` (URL) or an extended lookup for the match; `updateContact` for the save.

### Preview data source (AC8) — coordinate with Story 50.3

The `/check` route (`handleDuplicateCheck`) currently returns only `{ exists, contact: { id, first_name, last_name } }` — NOT enough for a field preview. Options: (a) extend `/check`'s response to include the matched contact's current scalar fields; (b) reuse Story 50.3's lookup-first match payload which already resolves the matched entity. Prefer (b) if 50.3 exposes a match endpoint/response with current values. Whatever you choose, the preview must diff against STORED values from the backend — never a second DOM scrape (which would compare the capture to itself).

### Never-delete rule in the UI (AC2)

The backend enforces never-delete (Stories 50.3/50.5). The preview must MATCH that: if the capture read `company: ''` but the stored contact has `company: 'Acme'`, show nothing for company (not "Acme → (empty)"). Rendering a phantom deletion would mislead the user into thinking data is about to be lost. Mirror `computeProfileDiff`'s rule: `linkedin (incoming) empty ⇒ not a diff`.

### Extension license + bundle

- Extension JS files (`extensions/linkedin/**`) — check the SPDX header convention; the extension is part of the commercial-licensed LinkedIn surface. Match the existing header style in `popup.js`.
- `extension-bundle-sync.test.ts` guards ONLY `_shared-extractor.bundle.js` ↔ `src/shared/linkedin/profileExtractor.ts`. Editing `popup.js`/`popup.html`/`api-client.js` does not change that bundle. MEMORY: "Regenerate extension bundle after editing shared extractor" — applies only if you touch the extractor TS (you shouldn't in this story).

### i18n (AC9)

CLAUDE.md's "ALL user-facing strings must use translation keys" rule targets the React renderer via `useTranslation()`. The standalone Chrome-extension popup is plain HTML/JS and already uses literal English. Do NOT add i18next to the extension in this story — keep new strings as literals matching the existing popup copy.

### What this story does NOT do

- ❌ No backend routing change (shipped in 50.3), no dedupe-key change (50.2), no normalization change (50.1).
- ❌ No diff/apply engine, no provenance — Story 50.5 (the preview here is display-only; the actual field-by-field apply with provenance is 50.5).
- ❌ No change to `src/shared/linkedin/profileExtractor.ts` or the committed bundle content (only a rebuild/verify).
- ❌ No React/renderer change.

### Project Structure Notes

Files to UPDATE:

- `extensions/linkedin/popup/popup.html` — add `#update-preview`; remove `btn-merge` (+ reassess `state-duplicate`); update banner copy.
- `extensions/linkedin/popup/popup.js` — URL-based match, `renderUpdatePreview`, primary/secondary action rework, remove `btn-merge` handler, refine success messages.
- `extensions/linkedin/utils/api-client.js` — ensure the match call returns matched-contact current fields (AC8).
- `extensions/linkedin/utils/constants.js` — only if new endpoint paths/keys are needed.

Files to CREATE:

- Extension popup tests (per repo pattern) under `tests/`.

Verify (do not hand-edit): `extensions/linkedin/content/_shared-extractor.bundle.js` via `npm run build:extension-bundle`.

### References

- Epic: `_bmad-output/planning-artifacts/epics/epic-50-linkedin-capture-updates-not-duplicates.md` § "Story 50.4" (line ~336), UX-DR2.
- Arch review: `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` § UU-2 (line 32, `popup.js:447-475` merge=create_anyway), Appendix (`popup.js:447-475`).
- Popup: `extensions/linkedin/popup/popup.js` (`init` line ~90, `setUpdateMode` line 249, `handleSaveContact` line 264, `btn-merge` handler line 464, `showDuplicateState` line 330, `btn-save-new` line 401).
- Popup markup: `extensions/linkedin/popup/popup.html` (`existing-contact-banner` :52, `btn-save` :91, `btn-save-new` :94, `state-duplicate` :123, `btn-merge` :128).
- API client: `extensions/linkedin/utils/api-client.js` (`lookupContact` :244, `updateContact` :268, `checkDuplicate` :288, `sendContact` :185).
- Bundle build + guard: `scripts/build-extension-bundle.mjs`, `tests/unit/architecture/extension-bundle-sync.test.ts`.
- MEMORY.md → "Regenerate extension bundle after editing shared extractor", "Edit shared extractor regen extension bundle", "Committed artifact SHA-banner sync test", "happy-dom has no innerText; use innerText || textContent", "extension executeScript world isolation".

## Previous Story Intelligence (from Stories 50.1–50.3)

- **50.3 already made the backend do the right thing:** a URL-matched POST routes to update, `skip` persists nothing truthfully, `create_anyway` still creates. 50.4 only needs to surface that decision and drive the explicit update PUT. Lean on 50.3's `was_updated` / `is_new` response fields for truthful success messages (AC10).
- **URL is the match signal (50.1/50.2):** the match happens by canonical URL server-side; the popup sends the raw `linkedin_url` and lets the backend normalize (do NOT try to port `normalizeLinkedInUrl` into the extension's plain JS — the extension is not TS-bundled the way `src/shared` is; keep normalization server-side).
- **Never-delete rule** is already encoded in `computeProfileDiff` (populated stored + empty incoming = not a change) and enforced by 50.3's update guard — the preview must mirror it so the UI never shows a phantom deletion (AC2).
- **`state-duplicate` is now largely vestigial:** because 50.3 does lookup-first BEFORE persisting, the post-save "duplicate decision" screen no longer fits the flow. Remove or repurpose it — do not leave `btn-merge`/`btn-save-anyway` offering a silent duplicate.
- **The rich preview needs stored field values** the current `/check` route doesn't return — coordinate with 50.3's match payload (AC8, Open Question 1).

## Open Questions for Architect (resolve before merging the story PR)

1. **Match/preview endpoint contract.** Does Story 50.3 expose a match response carrying the matched contact's current field values, or must `/check` be extended? Settle this so 50.4's preview has a data source without a second scrape (AC8).
2. **Fate of `state-duplicate`.** Remove entirely, or keep a truthful "already exists → update" prompt? Recommendation: remove `btn-merge` + `btn-save-anyway`; if any post-save duplicate can still occur (it shouldn't after lookup-first), route it to update, never to `create_anyway`.
3. **Extension test infra.** Is there an existing test harness for the plain-JS popup, or should the diff/decision logic be extracted into pure functions for unit testing? Confirm the intended test approach.

## Dev Agent Record

### Agent Model Used

Orchestrated by claude-opus-4-8 (1M context). **Fable** (claude-fable-5) agent did the investigation + wrote the implementation spec (resolved the 3 open questions); **Sonnet** (claude-sonnet-5) agent implemented from that spec; Opus reviewed the spec, reviewed the diff, and independently re-ran the verify gate.

### Debug Log References

- Fable spec resolved all 3 open questions against the code; Opus reviewed and accepted (Q1 extend `/check` — additive, existing tests are field-level; Q2 remove `state-duplicate`; Q3 pure-logic extraction + static markup guards since extension JS isn't lint/typecheck-covered and `popup.js` runs `init()` at import).
- The Sonnet implementer's "all green" was independently re-verified: real `npm run typecheck` exit 0, bundle byte-identical (`git status extensions/linkedin/content/` clean), 114 tests green. Stale LSP diagnostics on the 50.3 test file (`vi.fn()`↔`CreateContactFn` assignability) are pre-existing latent warnings in an UNTOUCHED file — not caught by the gate (tests excluded from tsconfig), not a regression.

### Completion Notes List

**Open Q1 — preview data source: extend `/check` (not a second scrape).** `handleDuplicateCheck` now returns the matched contact's scalar fields (`job_title/company/location/headline/linkedin_url`) from the entity `searchByLinkedinUrl` already fetched. Additive change; the popup diffs captured form values against these STORED values. The story's "no TS/service change" note is about the 50.3 routing contract — a `/check` response-field addition is explicitly permitted by AC8.

**Open Q2 — `state-duplicate` removed entirely.** `btn-merge` (the `create_anyway` silent-duplicate with the literal `merge = create_anyway` comment), `btn-save-anyway`, `btn-skip`, and the whole post-save duplicate screen are gone. Because 50.3 does lookup-first BEFORE persisting, that screen is vestigial; a rare save-time `duplicates_found` now routes into update mode. The legitimate explicit `btn-save-new` ("Save as New Contact") stays. A markup test pins that `'create_anyway'` appears exactly ONCE in `popup.js` (the save-as-new path).

**Open Q3 — testability.** Extracted pure logic into `popup-logic.js` (unit-tested in node) and guarded DOM ACs with static file-content assertions. `extensions/**/*.js` is globally lint-ignored and not typechecked (repo posture) — the new pure module is covered by its unit tests.

**Never-delete surfaced in the UI (AC2):** `computeUpdatePreview` skips a field when the incoming capture value is empty and never renders a `→ (empty)` deletion — matching 50.3's `buildUpdateContactData` strip, so the preview shows exactly what the backend will apply.

**Accepted flags (from the spec):** single-capture "skip"/"Skipped." disappears with `state-duplicate` (correct per AC4 — skip remains in batch); `headline` is in the `/check` response (forward-compat for 50.5) but not in the preview (it's not a popup form field); name-fallback previews are thinner (no headline) — fires only for URL-less captures. Two harmless dead-code leftovers noted by the implementer: the `.duplicate-card` CSS rule and the now-write-only `currentContactData` var — left to avoid scope creep, flagged for a future cleanup.

**Scope honored:** no backend routing change (50.3), no diff/apply engine or provenance (50.5 — the preview is display-only), no extractor/bundle content change, no React change.

### File List

Created:

- `extensions/linkedin/popup/popup-logic.js` — pure `computeUpdatePreview` (never-delete diff) + `normalizeStoredContact` + `matchedDisplayName`.
- `tests/unit/extension/popup-logic.test.ts` — 12 tests.
- `tests/unit/extension/popup-markup.test.ts` — 6 static-markup assertions.

Modified:

- `src/plugins/linkedin/server/linkedinApiHandlers.ts` — `handleDuplicateCheck` returns the matched contact's scalar fields; `handleNameLookup` adds `location`.
- `extensions/linkedin/popup/popup.js` — URL-first match, `enterUpdateMode`/`renderUpdatePreview`, `Update <name>` primary label + banner, live preview recompute, removed `btn-merge`/`btn-save-anyway`/`btn-skip`/`showDuplicateState`/`escapeHtml`.
- `extensions/linkedin/popup/popup.html` — `#update-preview` list; removed the `state-duplicate` block; banner copy.
- `extensions/linkedin/popup/popup.css` — `.update-preview` styles.
- `tests/unit/electron/linkedinApiServer.test.ts` — `/check` field assertions + sparse case + `handleNameLookup` location.
- `vitest.config.ts` — `tests/unit/extension/**` added to the node project include.

### Change Log

| Date       | Change                                                                                                                                                                                                                                                                                                                                                                                   |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-07-06 | Story 50.4 implemented: extension popup surfaces the 50.3 URL match as an "Update `<name>`" primary action with a never-delete field preview; removed the legacy `btn-merge` (`create_anyway`) silent-duplicate affordance; `/check` extended to feed the preview. 114 tests green; typecheck + lint clean; bundle unchanged. Fable spec + Sonnet impl, orchestrated + verified by Opus. |

## Review Triage Log

### 2026-07-12 — Review pass (bmad-dev-auto stack rescue, shared across 50.4/50.5/50.6)

- intent_gap: 0
- bad_spec: 0
- patch: 9: (high 0, medium 4, low 5)
- defer: 5: (high 0, medium 1, low 4)
- reject: 13
- addressed_findings:
  - `[medium]` `[patch]` conflict idempotency scan now entity-scoped in SQL (was 200-cap cross-contact scan → re-queue risk)
  - `[medium]` `[patch]` provenance observations flushed+awaited after commit; failures loud + surfaced via provenanceIncompleteFields (was fire-and-forget inside tx)
  - `[medium]` `[patch]` applyAutoMerge reconciler input allowlisted to scalar profile fields (control-plane keys leaked as fills); empty-fills skip updateEntity; non-object properties spread guarded
  - `[medium]` `[patch]` approveFieldConflict now broadcasts kg:change (project rule: every graph mutation broadcasts)
  - `[low]` `[patch]` popup: double-submit guard, result.data null guards, sendMessage-undefined guard, stale update-mode cleared after success
  - `[low]` `[patch]` ReconcileCaptureFn captureData typed (was any)
  - `[low]` `[patch]` reconcileCapture null-entity guard (soft-deleted contact no longer converts conflicts to blind fills)
  - `[low]` `[patch]` classifyDiffEntries stored-side trim (defensive; upstream already trims both sides)
  - Deferred: reads-outside-tx TOCTOU window (rare, single-writer desktop); real-chain integration test for approveFieldConflict nested tx; popup URL-edit vs dedup-key product question; third copy of stored-scalar read logic; /check network-error UX (silent create-mode degrade)
