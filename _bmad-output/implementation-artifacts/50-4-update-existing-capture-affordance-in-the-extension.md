# Story 50.4: "Update Existing" Capture Affordance in the Extension

Status: ready-for-dev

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

- [ ] **Task 1 — Switch match signal to normalized URL** (AC: 3, 8)
  - [ ] 1.1 In `popup.js` `init()`/profile-extract flow (~line 100–114), replace the name-based `lookupContact(first_name, last_name)` gate with a URL-based lookup when `result.data.linkedin_url` is present. Use `checkDuplicate(linkedinUrl)` (already in `api-client.js`, hits `/check?linkedin_url=`) OR a lookup endpoint that returns the matched contact id + current field values (AC8).
  - [ ] 1.2 Keep name lookup as a fallback ONLY when the captured profile has no `linkedin_url`.
  - [ ] 1.3 `api-client.js`: ensure the URL-match call returns the matched contact's id AND current field values for the preview. If `/check` returns only `{ exists, contact: { id, first_name, last_name } }` today, either extend it (coordinate with 50.3's response contract) or add fields to the lookup response. Prefer reusing Story 50.3's richer match payload over adding a new endpoint.

- [ ] **Task 2 — Field-level change preview** (AC: 2, 8)
  - [ ] 2.1 Add a preview container to `popup.html` inside the profile form (near `existing-contact-banner`). A `<ul id="update-preview">` populated by JS.
  - [ ] 2.2 In `popup.js`, add `renderUpdatePreview(captured, matchedContact)` that diffs the captured form values against the matched contact's stored values and renders `field: stored → incoming` rows for changed fields only. Skip fields where captured is null/empty (never-delete — do NOT render a "→ (empty)" deletion row).
  - [ ] 2.3 Reuse the app's diff semantics conceptually (case-insensitive, trimmed compare — mirror `computeProfileDiff`'s "populated stored + empty incoming = not a change" rule) so the preview matches what Story 50.5's engine will actually apply.
  - [ ] 2.4 Escape all interpolated values with the existing `escapeHtml` helper (XSS guard — the popup already does this for duplicate info).

- [ ] **Task 3 — Rework the primary/secondary actions** (AC: 1, 4, 5, 6)
  - [ ] 3.1 `setUpdateMode(true)`: primary `btn-save` label → `Update ${matchedName}`; show the banner + `#update-preview`; show secondary `btn-save-new` ("Save as new contact"). `setUpdateMode(false)`: primary label → "Save to PersonalFLOW"; hide banner, preview, and save-as-new.
  - [ ] 3.2 `handleSaveContact`: in update mode, PUT via `updateContact(existingContactId, contactData)` (already implemented) and show "updated!"; in create mode, POST via `sendContact` as today. (Existing code already branches on `isUpdate` — refine labels/preview, keep the branch.)
  - [ ] 3.3 REMOVE `btn-merge` from `popup.html` (line ~128) and its click handler from `popup.js` (lines ~464–475). Remove the `state-duplicate` "Merge" affordance. Decide the fate of `state-duplicate` + `btn-save-anyway`: since lookup-first now happens BEFORE save, the post-save "duplicate decision" state is largely dead — either remove `showDuplicateState`/`state-duplicate` entirely or keep only a truthful "already exists — update instead?" prompt that routes to update, never to a silent `create_anyway` copy. Do not leave a button whose comment says "merge = create_anyway".

- [ ] **Task 4 — Rebuild bundle + verify sync** (AC: 7)
  - [ ] 4.1 Determine whether any edited file feeds `src/shared/linkedin/profileExtractor.ts`. Popup/api-client/html edits do NOT — the extractor bundle is derived from the TS extractor, not the popup. So the bundle SHA should be unchanged.
  - [ ] 4.2 Regardless, run `npm run build:extension-bundle` and `npx vitest run tests/unit/architecture/extension-bundle-sync.test.ts` to confirm green. If the extractor source was touched (it shouldn't be), commit the regenerated bundle. NEVER hand-edit `_shared-extractor.bundle.js`.

- [ ] **Task 5 — Tests** (AC: 1–6, 10)
  - [ ] 5.1 The extension is plain JS. Follow the repo's existing extension-test pattern (check `tests/` for any popup/api-client tests; if the popup is currently untested, add DOM-level tests with the project's happy-dom/vitest setup, or at minimum test `renderUpdatePreview` and the match-decision logic as pure functions by extracting them). MEMORY: "happy-dom has no innerText; use innerText || textContent".
  - [ ] 5.2 Test: URL match → primary button reads "Update Jane Doe", preview lists only changed fields, null-captured field not shown as deletion. No match → primary reads "Save to PersonalFLOW", update UI hidden. `btn-merge` no longer exists in the DOM.
  - [ ] 5.3 `extension-bundle-sync.test.ts` green.

- [ ] **Task 6 — Verify gate** (AC: all)
  - [ ] 6.1 `npm run typecheck && npm run lint` (lint covers the extension JS if included in the ESLint config — verify).
  - [ ] 6.2 Manual smoke: load the unpacked extension, open a known profile → "Update `<name>`" + preview; open a new profile → "Save".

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

- Epic: `_bmad-output/planning-artifacts/epics.md` § "Story 50.4" (line ~336), UX-DR2.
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

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
