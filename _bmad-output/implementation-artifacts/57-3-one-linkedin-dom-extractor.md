# Story 57.3: One LinkedIn DOM Extractor

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a maintainer,
I want a single selector surface for LinkedIn parsing,
so that DOM drift has exactly one place to break and one place to fix — instead of the current 2–3 independent selector sets that each rot on their own schedule.

**Epic context:** Epic 57 makes capture health visible (57.1 telemetry, 57.2 panel) and reduces the _surface that can decay_. This story is the decay-surface reduction: collapse the duplicate LinkedIn DOM parsers so drift is detected and fixed in one module. It is independent of 57.1/57.2 and can land in any order.

**The reality is broader than the epic's two-file framing.** The epic AC names two surfaces (the shared `profileExtractor` and the Cheerio `LinkedInParser.ts`). Investigation found **three** LinkedIn-parsing surfaces — see "Current-state analysis". The story must reconcile all live-DOM parsing to one module, and make an explicit, tested keep-or-delete decision for the Cheerio HTML path.

**Audience:** Extension content script + main-process services + one architecture test. **No renderer changes.**

## Acceptance Criteria

1. **AC1 — Exactly one live-DOM LinkedIn selector surface.** After this story, the shared `src/shared/linkedin/profileExtractor.ts` (+ `src/shared/linkedin/profileExtractor/`) is the single module that parses a _live LinkedIn DOM_. The extension content script `extensions/linkedin/content/extractor.js` MUST stop carrying its own duplicate selector/heuristic functions (`extractTopCardData`, `extractCurrentExperience`, `extractContactInfo`, `splitName`, `parseHeadline`) and instead consume the shared extractor's output (via the already-injected `_shared-extractor.bundle.js` global `__pf_extract_profile_fields`, or by being generated from the same source). The embedded-tab path (`src/electron/services/linkedinDomSelectors.ts`) already consumes `profileExtractor` — leave it consuming the shared module.

2. **AC2 — Cheerio HTML path resolved by an explicit, evidence-based decision.** The Cheerio-based `src/services/kg/parsers/LinkedInParser.ts` (exports `parseLinkedInBasicInfo`, `parseLinkedInExperience`, `parseLinkedInSkills`; reached via `HTMLParserService.parseLinkedInProfile` ← `EntityExtractionService.processLinkedInProfile` ← `IntelligenceServiceFacade.processLinkedInProfile` + `HTMLExtractionHelpers`) parses HTML _strings_ (server-side), not a live DOM — so it is not a drop-in duplicate of the DOM extractor. Resolve it one of two ways, documented in the PR:
   - **(Delete)** If the `processLinkedInProfile(html)` path is not reachable from any live IPC handler / production caller (dead or vestigial), remove `LinkedInParser.ts` and its now-unused HTML-LinkedIn plumbing through `HTMLParserService`/`EntityExtractionService`, and confirm nothing breaks.
   - **(Keep with role separation)** If it IS live, keep it, give it **dedicated fixtures + tests** (it currently has none), and document its distinct role ("Cheerio/HTML-string parser for the intelligence extraction path — NOT the live-DOM capture path") in a header comment so it is never confused with `profileExtractor`.
     The decision MUST be justified with a reachability check, not a guess (FR-AR44; cross-ref issue #438).

3. **AC3 — Architecture test enforces the single live-DOM surface.** Add an architecture test (sibling of `tests/unit/architecture/extension-bundle-sync.test.ts` / `source-hygiene.test.ts`) asserting that no production code path parses a live LinkedIn DOM outside the surviving shared module — i.e. `extractor.js` no longer defines its own top-card/experience/contact DOM selectors, and any live-DOM LinkedIn selector logic resides only in `src/shared/linkedin/profileExtractor/`. If the Cheerio path is kept, the test must scope "live-DOM" precisely so the legitimately-distinct HTML-string parser does not trip it (or assert its documented-role header exists).

4. **AC4 — Capture correctness is preserved end-to-end.** After consolidation, an extension capture yields the same 10 fields with the same values it did before (name split, headline, job*title, company, location, photo/logo URLs, email, phone, linkedin_url), for both the Voyager branch and the DOM-fallback branch. The `extraction_source` tagging from Story 57.1 still distinguishes voyager vs dom (the branch decision stays in `extractor.js`; only the DOM \_parsing* moves to the shared module). No regression in `tests/e2e-extension/linkedin-capture.spec.ts`.

5. **AC5 — Bundle stays in sync (the known gotcha).** Because consolidation routes `extractor.js` through the shared extractor, and any change to `src/shared/linkedin/profileExtractor.ts` (or `profileExtractor/*`) invalidates the committed `_shared-extractor.bundle.js`, the bundle MUST be regenerated via `npm run build:extension-bundle` and committed, keeping `tests/unit/architecture/extension-bundle-sync.test.ts` (SHA-256 banner) green. (MEMORY.md "Regenerate extension bundle after editing shared extractor".)

6. **AC6 — No behavior change to the embedded-tab or Voyager paths.** `src/electron/services/linkedinDomSelectors.ts` (embedded-tab `executeJavaScript` field subset) and `extensions/linkedin/content/voyager-interceptor.js` are unchanged in behavior. The Voyager interceptor stays the primary structured path; this story only unifies the _DOM-fallback_ parsing.

7. **AC7 — Shared extractor gains any selectors it was missing.** If `extractor.js`'s duplicate functions resolved fields the shared `profileExtractor` does not (e.g. a selector variant, the contact-info/email/phone extraction, or the hardcoded-geo/location heuristic), those selectors are merged INTO the shared module (with tests) rather than lost. Consolidation must not silently drop a field the old extension path used to capture.

8. **AC8 — Tests cover the merged surface.** The shared extractor's unit tests (`tests/unit/shared/linkedin/`) are extended to cover any selectors/behaviors migrated from `extractor.js` (top-card variants, experience fallback, contact-info, name-split, headline-parse). If the Cheerio path is kept, `LinkedInParser.ts` gains its own fixtures/tests.

## Tasks / Subtasks

- [ ] **Task 1 — Reachability audit (decides AC2) — do this FIRST** (AC: 2)
  - [ ] 1.1 Trace `IntelligenceServiceFacade.processLinkedInProfile` → is it exposed on the intelligence IPC handler surface and called by any live renderer flow? Grep the handlers (`src/electron/handlers/migrated/intelligenceHandlers*`), preload, and renderer IPC clients. Also check `EntityExtractionService.processLinkedInProfile` and `HTMLExtractionHelpers.parseLinkedInProfile` callers. Record findings in the Dev Agent Record.
  - [ ] 1.2 Classify the Cheerio path as **live** or **dead/vestigial** with evidence (caller chain or its absence). This picks the AC2 branch (Delete vs Keep).

- [ ] **Task 2 — Inventory the three surfaces and diff their selectors** (AC: 1, 7)
  - [ ] 2.1 Enumerate `extractor.js`'s DOM functions (`extractTopCardData`, `extractCurrentExperience`, `extractContactInfo`, `splitName`, `parseHeadline`, plus the photo/logo/location logic in the profile-extraction fn) and map each to its `profileExtractor/` counterpart (`topCard.ts`, `experience.ts`, `contact.ts`, `parsing.ts`, `selectors.ts`, `extract.ts`).
  - [ ] 2.2 Produce a field-by-field parity list: which selectors/fields exist ONLY in `extractor.js` and would be lost by consolidation (AC7 candidates — especially contact-info email/phone and the location/geo heuristic). Anything unique gets migrated into `profileExtractor/` with a test.

- [ ] **Task 3 — Route `extractor.js` through the shared extractor** (AC: 1, 4, 6, 7)
  - [ ] 3.1 The service worker already injects `_shared-extractor.bundle.js` into the MAIN world (exposing `globalThis.__pf_extract_profile_fields` and `__pf_linkedin_selectors`) _before_ injecting `extractor.js` into the ISOLATED world (`service-worker.js` `handleExtraction`). Decide the consumption mechanism (see Dev Notes "Two worlds problem"): (a) move the shared-extractor invocation into the MAIN-world injection so it returns the parsed fields the ISOLATED `extractor.js` reads via a page global, or (b) generate the ISOLATED-world DOM code from the same `profileExtractor` source so there is one source of truth even if two injected copies. Whichever is chosen, `extractor.js` must no longer hand-roll selectors.
  - [ ] 3.2 Keep in `extractor.js` ONLY: page-type detection (`isProfilePage`/`isNetworkPage`), the SPA `waitForProfileContent` poll, the Voyager-vs-DOM branch decision (which sets Story 57.1's `extraction_source`), assembling the final `contact_data`, and writing `window.__personalflow_extraction_result`. The _DOM parsing itself_ comes from the shared module.
  - [ ] 3.3 Preserve the `extraction_source`/`selectorFailure` `meta` added by Story 57.1 — the branch decision and the failure computation stay in `extractor.js`; they observe the shared extractor's output.

- [ ] **Task 4 — Merge unique selectors into the shared module** (AC: 7, 8)
  - [ ] 4.1 For each AC7 field found unique to `extractor.js` (Task 2.2), add the selector/heuristic to the appropriate `profileExtractor/*` unit and export it through the public entry (`extract.ts`). Preserve the `profileExtractor.ts` "LinkedIn DOM contract verification date" header note — update the date and append a change note.
  - [ ] 4.2 Add/extend unit tests in `tests/unit/shared/linkedin/` for every migrated selector.

- [ ] **Task 5 — Resolve the Cheerio path per Task 1 decision** (AC: 2, 8)
  - [ ] 5.1 **If dead:** delete `src/services/kg/parsers/LinkedInParser.ts`; remove `parseLinkedInProfile` from `HTMLParserService`, `EntityExtractionService.processLinkedInProfile`, `IntelligenceServiceFacade`, the `IntelligenceService.types.ts` interface method, and `HTMLExtractionHelpers` if unused; delete the re-export in `HTMLParserService.ts`. Run typecheck + the full intelligence test suite to confirm nothing referenced it live. Grep confirms no remaining reference (mirrors Story 58.1's deletion discipline).
  - [ ] 5.2 **If live:** add a header comment to `LinkedInParser.ts` documenting its distinct role (Cheerio/HTML-string parser for the intelligence path — NOT live-DOM capture) and create `tests/unit/services/kg/parsers/LinkedInParser.test.ts` with real-ish LinkedIn HTML fixtures covering `parseLinkedInBasicInfo`/`parseLinkedInExperience`/`parseLinkedInSkills`. Note the `: any[]`/`any` return types (lines 92/112) — tests pin the actual shape.

- [ ] **Task 6 — Architecture test for the single live-DOM surface** (AC: 3)
  - [ ] 6.1 Create `tests/unit/architecture/single-linkedin-dom-extractor.test.ts`. Assert: `extensions/linkedin/content/extractor.js` does not define the duplicate selector functions (grep the file for `extractTopCardData`/`extractCurrentExperience`/`extractContactInfo` definitions → none); and live-DOM LinkedIn selector definitions exist only under `src/shared/linkedin/profileExtractor/`. Follow the `vi.unmock('fs')` + real-file-read pattern from `source-hygiene.test.ts`.
  - [ ] 6.2 Scope the assertion so a KEPT Cheerio HTML-string parser (which reads a `CheerioAPI`, not `document`) does not trip it — e.g. match on live-DOM markers (`document.querySelector`, `window.__pf_voyager_data`) rather than on the word "linkedin", or assert on the presence of `LinkedInParser.ts`'s documented-role header when kept.

- [ ] **Task 7 — Rebuild bundle + full verification** (AC: 4, 5, 8)
  - [ ] 7.1 Run `npm run build:extension-bundle`; commit the regenerated `_shared-extractor.bundle.js`. Confirm `extension-bundle-sync.test.ts` passes.
  - [ ] 7.2 Run `tests/e2e-extension/linkedin-capture.spec.ts` — capture parity (AC4). If the e2e harness can't run in this environment, cover the merged parsing deterministically in `tests/unit/shared/linkedin/` and note the gap.
  - [ ] 7.3 `npm run typecheck && npm run lint` green; intelligence + extension architecture suites green.

## Dev Notes

### Current-state analysis — the THREE LinkedIn parsing surfaces (read before editing)

The epic AC names two; there are three. Understand all three before touching anything:

1. **`src/shared/linkedin/profileExtractor.ts` (+ `profileExtractor/` dir) — the intended single source of truth (Story 44.4).** Pure live-DOM parsing, split into cohesive units (`types`, `selectors`, `parsing`, `topCard`, `experience`, `contact`, `extract`). Has real unit tests (`tests/unit/shared/linkedin/`). Consumed by: (a) the committed extension bundle `_shared-extractor.bundle.js` (built by `scripts/build-extension-bundle.mjs`, exposes `__pf_extract_profile_fields` + `__pf_linkedin_selectors`), and (b) the embedded-tab `executeJavaScript` field-subset path in `src/electron/services/linkedinDomSelectors.ts`. Header carries a "LinkedIn DOM contract verification date: 2026-05-14".

2. **`extensions/linkedin/content/extractor.js` (ISOLATED world, ~517 lines) — the extension's ACTUAL capture parser, and a full DUPLICATE.** The service worker injects the shared bundle into the MAIN world (comment says "devtools-observable / AC2 parity smoke") and _then_ injects `extractor.js` into the ISOLATED world, and `extractor.js` does its OWN DOM parsing via hand-rolled `extractTopCardData`/`extractCurrentExperience`/`extractContactInfo`/`splitName`/`parseHeadline`. So today the bundle is largely a parity harness while `extractor.js`'s duplicate is what actually produces `window.__personalflow_extraction_result`. **This is the primary duplication the story must kill** — the epic's "shared vs Cheerio" framing missed it.

3. **`src/services/kg/parsers/LinkedInParser.ts` (Cheerio, ~121 lines) — HTML-STRING parser, not live-DOM.** Exports `parseLinkedInBasicInfo`/`parseLinkedInExperience`/`parseLinkedInSkills` taking a `cheerio.CheerioAPI`. Reached via `HTMLParserService.parseLinkedInProfile(html)` ← `EntityExtractionService.processLinkedInProfile(html)` ← `IntelligenceServiceFacade.processLinkedInProfile(html)` (public facade method, in `IntelligenceService.types.ts`) and `HTMLExtractionHelpers`. This is the "older Cheerio-based LinkedInParser.ts with no dedicated test" the epic AC names — but note it parses a _string of HTML server-side_, a genuinely different input from a live browser DOM, so it is NOT a drop-in duplicate. Its fate is a reachability call (AC2 / Task 1).

**Path discrepancy to note:** the epic AC says "the older Cheerio-based `LinkedInParser.ts`" without a path; the real path is `src/services/kg/parsers/LinkedInParser.ts` (a `HTMLParserService.ts` in `src/services/kg/` re-exports its types for backward compat).

### The "two worlds" problem (why consolidation needs a design choice)

`extractor.js` runs in the ISOLATED world; the shared bundle is injected into the MAIN world. Isolated and main worlds share the page DOM but NOT JS globals. So `extractor.js` cannot simply call the MAIN-world `__pf_extract_profile_fields`. Two clean options (Task 3.1):

- **(a) Do the parse in MAIN world:** have the MAIN-world injection actually invoke `__pf_extract_profile_fields(document, fieldKeys)` and stash the result on a page-visible location the ISOLATED `extractor.js` reads (or return it directly from the `executeScript` that runs the bundle, and have the service worker pass it to `extractor.js`). Fewer copies of the logic.
- **(b) One source, two emitted copies:** generate the ISOLATED-world DOM code from `profileExtractor` too (extend `build-extension-bundle.mjs` to emit an isolated-world entry), so there is a single source even if two injected artifacts. The architecture test (AC3) still passes because no hand-written selectors live in `extractor.js`.
  Pick one with the architect; (a) is less machinery, (b) keeps world-injection semantics identical to today. Either satisfies AC1.

### Why this is the decay-surface reduction (leverage)

O-8 in the architecture review pairs the telemetry counter (57.1) with "deleting/merging the second (Cheerio) extractor". UU-12 flags "two independent DOM extractors coexist … double the selector-rot surface." With three surfaces in reality, unifying live-DOM parsing to one module means: when LinkedIn ships a DOM change, the 57.2 diagnostics panel flags the DOM-fallback spike, and there is exactly one file (`profileExtractor/`) to fix — closing the loop the epic promises.

### Conventions / guardrails

- **Do not lose fields (AC7).** The most likely unique-to-`extractor.js` logic is contact-info (email/phone) extraction and the location/geo heuristic. Diff carefully; migrate, don't drop.
- **Deletion discipline (if AC2=Delete).** Follow Story 58.1's pattern: delete + grep-confirm no references + typecheck/lint/tests green. Do not leave orphaned re-exports (`HTMLParserService.ts` re-exports `LinkedInProfileData`/`CompanyData` types — if `LinkedInParser` is deleted, move or delete those type re-exports too).
- **Bundle rebuild is mandatory** whenever `profileExtractor*` changes (AC5) — the SHA-banner test enforces it.
- **snake_case on the wire / camelCase in JS** unchanged; `extractor.js` keeps emitting snake_case `contact_data`.
- **Extension is plain ESM JS**, not TS; the shared `profileExtractor` is TS compiled into the bundle.

### Testing standards

- Shared-extractor unit tests: `tests/unit/shared/linkedin/` (extend for migrated selectors).
- Architecture tests: `tests/unit/architecture/` — real-file reads with `vi.unmock('fs')` (see `source-hygiene.test.ts`).
- If Cheerio kept: `tests/unit/services/kg/parsers/LinkedInParser.test.ts` with HTML fixtures.
- Extension e2e: `tests/e2e-extension/linkedin-capture.spec.ts` for capture parity.
- Do NOT edit shared extractor without rebuilding the bundle (bundle-sync test will fail loudly).

### What this story does NOT do

- ❌ No telemetry/counters (57.1) or diagnostics UI (57.2).
- ❌ No change to the Voyager interceptor or the primary structured path.
- ❌ No new selectors "while we're in here" beyond what AC7 requires to preserve parity.
- ❌ No renderer/IPC changes if AC2=Keep; if AC2=Delete, only removal of the now-dead HTML-LinkedIn plumbing.

### Project Structure Notes

Files to CREATE:

- `tests/unit/architecture/single-linkedin-dom-extractor.test.ts`
- (if AC2=Keep) `tests/unit/services/kg/parsers/LinkedInParser.test.ts`
- Possibly an isolated-world bundle entry if Task 3.1 option (b) is chosen (extend `scripts/build-extension-bundle.mjs`).

Files to UPDATE:

- `extensions/linkedin/content/extractor.js` — remove duplicate selector functions; consume shared extractor; keep branch/assembly/meta.
- `extensions/linkedin/background/service-worker.js` — adjust injection if Task 3.1(a).
- `src/shared/linkedin/profileExtractor/*` + `profileExtractor.ts` — absorb any unique selectors (AC7); update the DOM-contract date note.
- `extensions/linkedin/content/_shared-extractor.bundle.js` — regenerated (do not hand-edit).
- `tests/unit/shared/linkedin/*` — cover migrated selectors.
- (if AC2=Delete) `src/services/kg/parsers/LinkedInParser.ts` (removed), `HTMLParserService.ts`, `EntityExtractionService.ts`, `IntelligenceServiceFacade.ts`, `IntelligenceService.types.ts`, `HTMLExtractionHelpers.ts` — remove the HTML-LinkedIn path.
- (if AC2=Keep) `src/services/kg/parsers/LinkedInParser.ts` — documented-role header.

### References

- Epic: `_bmad-output/planning-artifacts/epics/epic-57-capture-health-diagnostics.md` § "Story 57.3: One LinkedIn DOM Extractor" (lines 941–952); FR-AR44; cross-ref issue #438.
- Architecture review: `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` § UU-12 (line 72, "two independent DOM extractors"), § O-8 (line 103, "deleting/merging the second (Cheerio) extractor"), and the capture-fragility line (line 256).
- Shared extractor (the survivor): `src/shared/linkedin/profileExtractor.ts` + `src/shared/linkedin/profileExtractor/`.
- Duplicate to remove: `extensions/linkedin/content/extractor.js` (`extractTopCardData` etc.).
- Cheerio path (fate TBD): `src/services/kg/parsers/LinkedInParser.ts` → `src/services/kg/HTMLParserService.ts` → `src/services/kg/intelligence/EntityExtractionService.ts` (`processLinkedInProfile`) → `src/services/kg/IntelligenceServiceFacade.ts` + `src/services/kg/intelligence/helpers/HTMLExtractionHelpers.ts`.
- Bundle build + guard: `scripts/build-extension-bundle.mjs`, `tests/unit/architecture/extension-bundle-sync.test.ts`, `tests/unit/architecture/extension-service-worker-wiring.test.ts`.
- Injection flow: `extensions/linkedin/background/service-worker.js` `handleExtraction`.
- Embedded-tab consumer (already unified, leave alone): `src/electron/services/linkedinDomSelectors.ts`.
- Deletion-discipline precedent: `_bmad-output/implementation-artifacts/../planning-artifacts/epics/epic-58-repo-truth-context-hygiene.md` Story 58.1.
- MEMORY.md → "Regenerate extension bundle after editing shared extractor"; "Grep on `from.*types/X` misses sibling `./X`" (matters when removing the Cheerio path); "as-any + try/catch creates zombie features" (relevant if the Cheerio path turns out dead).

## Previous Story Intelligence (Stories 57.1 & 57.2)

- **Story 57.1 added `extraction_source` tagging and `selectorFailure` computation inside `extractor.js`** (the voyager-vs-dom branch decision, plus a `meta` object on the extraction result). This story must PRESERVE that branch decision and meta emission — only the _DOM parsing_ moves to the shared module; the "which path ran" logic stays in `extractor.js`. Coordinate: after consolidation, `dom`-source captures should still compute `selectorFailure` from the shared extractor's (possibly empty) output.
- **Story 57.1 established that editing `extractor.js` alone did NOT require a bundle rebuild** — but THIS story changes that: routing `extractor.js` through the shared extractor and/or editing `profileExtractor*` DOES require `npm run build:extension-bundle` (AC5). The bundle-sync SHA test is the enforcement.
- **Story 57.2's diagnostics panel surfaces the DOM-fallback share as the drift signal.** Consolidation makes that signal actionable: one module to fix when the panel flags a spike. Keep the `voyager | dom | manual-edit` semantics intact so 57.2's numbers stay meaningful.
- **The embedded-tab path already consumes `profileExtractor`** (`linkedinDomSelectors.ts`) — it is the model for what "consuming the shared module" looks like; do not disturb it.

## Open Questions for Architect (resolve before/at implementation)

1. **Cheerio path: live or dead?** Task 1's reachability audit decides AC2. If `IntelligenceServiceFacade.processLinkedInProfile(html)` has no live caller, prefer Delete (simplest single surface). If it feeds a real flow (e.g. an HTML-paste or scrape-import path), Keep + document + test. Confirm the finding before removing anything.
2. **Consolidation mechanism (Task 3.1): MAIN-world parse-and-pass (a) vs generate-isolated-copy-from-source (b)?** (a) is less machinery; (b) preserves today's two-injection structure. Both satisfy AC1/AC3.
3. **Is `extractor.js`'s contact-info (email/phone) + location/geo heuristic present in `profileExtractor`?** If not, it must be migrated (AC7), which widens the shared extractor's DOM-contract. Confirm scope — this is the field-parity risk.
4. **Architecture-test strictness (AC3).** Should the test also forbid _any_ future hand-rolled LinkedIn selector anywhere in `src/` and `extensions/` (a strong ratchet, like the sentrux/hygiene gates), or just assert `extractor.js` is clean + `profileExtractor` is the home? A stronger ratchet is more durable but may need an allowlist for a kept Cheerio parser.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
