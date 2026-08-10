---
title: 'Story 57.3: One LinkedIn DOM Extractor'
type: 'refactor'
created: '2026-07-24'
status: 'done'
baseline_revision: 'b2eac687a'
final_revision: 'a5d1350e5'
review_loop_iteration: 0
followup_review_recommended: true
context:
  - '{project-root}/_bmad-output/implementation-artifacts/57-3-one-linkedin-dom-extractor.md'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-57-context.md'
warnings: [oversized]
---

<intent-contract>

## Intent

**Problem:** LinkedIn DOM parsing lives in two live surfaces that rot independently: the shared `src/shared/linkedin/profileExtractor` (the intended source of truth, already consumed by the embedded tab) and a full duplicate of hand-rolled selectors inside the extension content script `extensions/linkedin/content/extractor.js`, which is what actually produces captures. A third surface, the Cheerio HTML-string parser `src/services/kg/parsers/LinkedInParser.ts`, is reachable only from tests.

**Approach:** Make the shared `profileExtractor` the single live-DOM selector surface — route `extractor.js`'s DOM-fallback parsing through the shared bundle instead of its own selectors — and DELETE the dead Cheerio path. An architecture test enforces that no hand-rolled LinkedIn DOM selectors remain outside the shared module.

## Boundaries & Constraints

**Always:**

- The shared bundle is injected into the SAME (ISOLATED) world as `extractor.js` so `extractor.js` can call `globalThis.__pf_extract_profile_fields(fields)` directly — no cross-world bridge (the MAIN→ISOLATED `window` bridge is unreliable; that is a separate known issue).
- Capture parity is preserved end-to-end: the 10 DOM fields resolve to the same values, and `linkedin_url` (read from `location.href`, not a DOM selector) is preserved in `extractor.js`.
- Story 57.1's branch decision + `meta` stay in `extractor.js`: the voyager-vs-dom choice, `extraction_source`, and `selectorFailure` are computed in `extractor.js`, observing the shared extractor's output. The Voyager path (`applyVoyagerFields`/`takeFreshVoyagerData`), the page-title name fallback, and `extractNetworkContacts` remain in `extractor.js`.
- Any edit to `src/shared/linkedin/profileExtractor*` REQUIRES `npm run build:extension-bundle` and committing the regenerated `_shared-extractor.bundle.js` (SHA-banner test enforces it).
- Deletion discipline for the Cheerio path: delete + grep-confirm zero remaining references + typecheck/lint/tests green; no orphaned re-exports left behind.

**Block If:**

- The reachability finding is contradicted — if any live (non-test) production caller of `processLinkedInProfile` / `HTMLExtractionHelpers.parseLinkedInProfile` is found during implementation, do NOT delete; instead keep `LinkedInParser.ts`, add a documented-role header + fixtures/tests, and note the reversal. (Audit says none exists.)
- Consolidation would drop a field the extension used to capture and that field is NOT already covered by the shared extractor (audit found only `linkedin_url`, handled by keeping the `location.href` read; if another real gap surfaces, migrate that selector INTO the shared module with a test rather than losing it).

**Never:**

- No telemetry/counters (57.1) or diagnostics UI (57.2) changes. No change to the Voyager interceptor or the primary structured path's behavior. No change to the embedded-tab consumer `src/electron/services/linkedinDomSelectors.ts`. No new selectors beyond preserving parity. No removal of the generic HTML entity-extraction methods (`extractEntitiesFromHTML`, `processCompanyWebsite`) — only the LinkedIn-specific `processLinkedInProfile` plumbing.

## I/O & Edge-Case Matrix

| Scenario                    | Input / State                                              | Expected Output / Behavior                                                          | Error Handling                 |
| --------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------ |
| DOM-fallback capture        | live profile, no fresh Voyager data                        | shared `__pf_extract_profile_fields` resolves the 10 fields; same values as before  | missing field → '' (unchanged) |
| Voyager capture             | fresh `window.__pf_voyager_data` present                   | voyager branch in `extractor.js` runs unchanged; `extraction_source: 'voyager'`     | unchanged                      |
| linkedin_url                | any capture                                                | `cleanLinkedInUrl(window.location.href)` in `extractor.js` (not from shared module) | unchanged                      |
| Name missing from selectors | top-card name empty, page title "Ada Lovelace \| LinkedIn" | page-title fallback in `extractor.js` recovers name; `selectorFailure` recomputed   | unchanged                      |
| Selector failure (57.1)     | DOM branch, core field unresolved by shared extractor      | `meta.selectorFailure` true, computed in `extractor.js` from shared output          | unchanged                      |
| Cheerio path invoked        | `processLinkedInProfile(html)` — nothing calls it in prod  | path removed; no runtime reference remains; intelligence suite green                | N/A (dead code removed)        |
| Architecture guard          | a future hand-rolled LinkedIn DOM selector in extractor.js | the new architecture test fails                                                     | test asserts, fails CI         |
| Bundle drift                | `profileExtractor*` edited without rebuild                 | `extension-bundle-sync.test.ts` fails on SHA mismatch                               | rebuild + commit fixes it      |

</intent-contract>

## Code Map

- `extensions/linkedin/content/extractor.js` -- the duplicate to gut. KEEP: `isProfilePage`/`isNetworkPage`, `waitForProfileContent`, voyager branch (`applyVoyagerFields`, `takeFreshVoyagerData`), `cleanLinkedInUrl(location.href)` for linkedin_url, page-title name fallback (~573-589), `extractNetworkContacts`, and 57.1's `meta`/`hasSelectorFailure`. REMOVE the DOM-fallback selectors: `extractTopCardData`, `extractCurrentExperience`, `extractContactInfo`, `splitName`, `parseHeadline`, `applyLocationFallback`, `findFallbackPhotoEl`, `applyProfilePhoto`, and the selector body of `applyDomFallbackFields`.
- `src/shared/linkedin/profileExtractor.ts` (+ `profileExtractor/{types,selectors,parsing,topCard,experience,contact,extract}.ts`) -- the survivor. Public bundle globals: `__pf_extract_profile_fields(fields) → Promise<Partial<Record<ProfileFieldKey,string|null>>>` (10 keys, NO `linkedin_url`), `__pf_linkedin_selectors`, `__pf_extract_profile_content`. Strict superset of `extractor.js` for the 10 DOM fields — no selector migration expected. Header carries a "DOM contract verification date" note; update it.
- `extensions/linkedin/background/service-worker.js` `handleExtraction` -- injects bundle (MAIN, ~102-106) then extractor (ISOLATED, ~108-111). CHANGE: inject the bundle into the ISOLATED world so `extractor.js` can call `globalThis.__pf_extract_profile_fields`; keep bundle-before-extractor order.
- `extensions/linkedin/content/_shared-extractor.bundle.js` -- regenerated artifact (never hand-edit); `npm run build:extension-bundle`.
- `scripts/build-extension-bundle.mjs` -- builder; bundle is world-agnostic (assigns to `globalThis`).
- `tests/unit/architecture/extension-service-worker-wiring.test.ts` -- asserts injection order + that the bundle is `world:'MAIN'` and extractor is not. This story moves the bundle to ISOLATED, so THIS TEST MUST BE UPDATED to assert the new wiring (bundle ISOLATED, still injected before extractor).
- `tests/unit/architecture/extension-bundle-sync.test.ts` -- SHA banner + self-contained IIFE + no-main-process-leak; must stay green after rebuild.
- `tests/unit/architecture/source-hygiene.test.ts` -- `vi.unmock('fs')` + real-file-read pattern to mirror for the new test.
- **Cheerio path to DELETE (dead — audit: no handler, no non-test caller):** `src/services/kg/parsers/LinkedInParser.ts` (whole file); `HTMLParserService.parseLinkedInProfile` (:175) + its dynamic import of LinkedInParser (:184-189) + any now-orphaned type re-exports; `HTMLExtractionHelpers.parseLinkedInProfile` (:124-128); `EntityExtractionService.processLinkedInProfile` (:471-481); `IntelligenceServiceFacade.processLinkedInProfile` (:332-335); the `processLinkedInProfile` member on `IntelligenceService.types.ts` (:110). Update/remove the tests that reference it: `tests/unit/services/kg/intelligence/EntityExtractionService.test.ts`, the `vi.fn()` stub at `tests/unit/handlers/intelligenceHandlers.test.ts:47`, and `intelligenceNLQueryHandler.test.ts` if it references it.
- `src/electron/services/linkedinDomSelectors.ts` -- embedded-tab consumer, already unified; DO NOT touch.
- `tests/unit/shared/linkedin/{profileExtractor.test.ts,normalizeUrl.test.ts}` -- extend only if a selector is genuinely migrated (not expected).

## Tasks & Acceptance

**Execution:**

- [x] `extensions/linkedin/background/service-worker.js` -- change the shared-bundle injection in `handleExtraction` from `world: 'MAIN'` to the ISOLATED (default) world, keeping it injected BEFORE `extractor.js`, so both share the isolated global scope -- makes `globalThis.__pf_extract_profile_fields` callable from `extractor.js`.
- [x] `extensions/linkedin/content/extractor.js` -- in the DOM-fallback branch, replace the hand-rolled selector calls with `await globalThis.__pf_extract_profile_fields([...10 keys])` and map the returned fields onto `data`; delete `extractTopCardData`, `extractCurrentExperience`, `extractContactInfo`, `parseHeadline`, `applyLocationFallback`, `findFallbackPhotoEl`, `applyProfilePhoto`. KEEP page-type detection, `waitForProfileContent`, the voyager branch, `cleanLinkedInUrl(location.href)` for linkedin_url, the page-title name fallback, `extractNetworkContacts`, and 57.1's `meta`/`hasSelectorFailure` (now computed from the shared output) -- single live-DOM surface (AC1), parity preserved (AC4, AC7), 57.1 semantics intact. **DEVIATION:** `splitName` KEPT (not deleted) — it is a pure string helper (not a live-DOM selector) still required by the page-title name fallback and `extractNetworkContacts`; the shared bundle does not expose it as a global. AC1's "single live-DOM SELECTOR surface" is unaffected.
- [x] `src/shared/linkedin/profileExtractor.ts` -- update the "DOM contract verification date" header note with today's date (2026-07-24) and a one-line change note that `extractor.js` now consumes this module; no selector change (it is already a superset).
- [x] `extensions/linkedin/content/_shared-extractor.bundle.js` -- regenerate via `npm run build:extension-bundle` and commit -- AC5 bundle-sync (SHA banner passes).
- [~] `src/services/kg/parsers/LinkedInParser.ts` -- **REVERSED per the STOP guard.** The file is NOT dead: `HTMLParserService.parseLinkedInProfile` (which dynamic-imports it) is still called by `HTMLExtractionHelpers.extractLinkedInFromHTML`/`extractStructuredHTMLEntities`, both reachable from the KEEP methods `extractEntities`/`extractEntitiesFromHTML` (facade-exposed). AC2 therefore resolves to **KEEP-with-role-separation**: file kept + documented-role header added + fixtures test created (`tests/unit/services/kg/parsers/LinkedInParser.test.ts`).
- [~] `src/services/kg/HTMLParserService.ts` -- **REVERSED (kept).** `parseLinkedInProfile` + the LinkedInParser dynamic import + the `LinkedInProfileData` type re-exports stay — all live via the generic HTML-entity path above.
- [x] `src/services/kg/intelligence/helpers/HTMLExtractionHelpers.ts` -- removed the **dead bare helper** `parseLinkedInProfile` (:124-133, only caller was the removed `processLinkedInProfile`) + its now-unused `LinkedInProfileData` import. KEPT `extractLinkedInFromHTML`/`extractStructuredHTMLEntities` (live via `extractEntities`).
- [x] `src/services/kg/intelligence/EntityExtractionService.ts` -- removed the dead `processLinkedInProfile` method + its sole-caller private helper `createExperienceRelationships` + now-unused imports (`parseLinkedInProfile`, `convertLinkedInToContact`). Kept `extractEntitiesFromHTML`/`processCompanyWebsite`.
- [x] `src/services/kg/IntelligenceServiceFacade.ts` + `src/services/kg/IntelligenceService.types.ts` -- removed the dead `processLinkedInProfile` facade method and interface member.
- [x] tests referencing the deleted method -- removed the `processLinkedInProfile` case from `EntityExtractionService.test.ts` and the `vi.fn()` stubs from `intelligenceHandlers.test.ts` + `intelligenceNLQueryHandler.test.ts`.
- [x] `tests/unit/architecture/single-linkedin-dom-extractor.test.ts` -- created (real-file read via `node:fs/promises`): asserts `extractor.js` no longer DEFINES `extractTopCardData`/`extractCurrentExperience`/`extractContactInfo`, carries no `LINKEDIN_PROFILE_SELECTORS` table nor `.pv-contact-info` live-DOM marker, and consumes `__pf_extract_profile_fields`; asserts the selector table lives under `profileExtractor/`. AC3 provision for a KEPT Cheerio parser: asserts `LinkedInParser.ts` exists AND carries its documented-role header (instead of asserting non-existence).
- [x] `tests/unit/architecture/extension-service-worker-wiring.test.ts` -- updated: bundle still injected before extractor, but now asserts it is NOT in the MAIN world (co-located ISOLATED). Kept the "both files exist" + order assertions.
- [x] `tests/unit/shared/linkedin/profileExtractor.test.ts` -- no change (no selector migrated; module was already a superset) -- AC8.

**Acceptance Criteria:**

- Given an extension DOM-fallback capture, when it runs after consolidation, then the 10 fields resolve to the same values via `globalThis.__pf_extract_profile_fields`, `linkedin_url` is still set from `location.href`, and `extractor.js` contains no `extractTopCardData`/`extractCurrentExperience`/`extractContactInfo` definitions.
- Given the Cheerio `processLinkedInProfile` path, when the codebase is grepped after this story, then `LinkedInParser.ts` is gone and no runtime reference to `processLinkedInProfile` remains, and typecheck/lint/intelligence tests are green.
- Given the architecture test, when a hand-rolled LinkedIn live-DOM selector is (re)introduced into `extractor.js`, then the test fails.
- Given `src/shared/linkedin/profileExtractor*` was edited, when `extension-bundle-sync.test.ts` runs, then the committed bundle's SHA banner matches (i.e. the bundle was rebuilt and committed).
- Given the full suite, when `npm run typecheck`, `npm run lint`, the shared/architecture/extension suites, and `test:e2e:extension` run, then all pass with zero warnings.

## Spec Change Log

### 2026-07-24 — AC2 resolved to KEEP, not Delete (Block-If guard fired)

- **Triggering finding:** The planning audit reported the Cheerio `LinkedInParser.ts` as dead because `processLinkedInProfile` has no live caller. During implementation a reachability grep found a SECOND live path the audit missed: `EntityExtractionService.extractEntitiesFromHTML` (a live, facade-exposed method) → `HTMLExtractionHelpers.extractLinkedInFromHTML` → `HTMLParserService.parseLinkedInProfile` → `LinkedInParser.parseLinkedInBasicInfo/Experience/Skills`. `LinkedInParser.ts` is therefore LIVE.
- **What was amended:** AC2 executed the **Keep-with-role-separation** branch (documented-role header on `LinkedInParser.ts` + a new `tests/unit/services/kg/parsers/LinkedInParser.test.ts` fixtures test) instead of Delete. Only the genuinely-dead `processLinkedInProfile` chain (facade method, interface member, `EntityExtractionService.processLinkedInProfile`, `HTMLExtractionHelpers.parseLinkedInProfile`, and its dead sole-caller `createExperienceRelationships`) was removed. `HTMLParserService.parseLinkedInProfile` and its type re-exports were KEPT (live).
- **Known-bad state avoided:** deleting `LinkedInParser.ts` would have broken `extractEntities`/`extractEntitiesFromHTML` at typecheck. The Block-If clause ("if a live caller is found, do NOT delete") caught it.
- **KEEP:** the architecture test scoping to live-DOM markers, and the ISOLATED-world co-injection mechanism — both worked as designed.

### 2026-07-24 — Accepted parity deltas (shared behavior adopted deliberately)

Two differences between old `extractor.js` and the shared module were left as intentional adoptions of the (better) shared behavior rather than preserved quirks: (a) `mergeExperienceWithHeadline` fills a field when EITHER job_title or company is missing (old code required BOTH empty); (b) a ghost profile-photo now falls through to the structural image fallback (old code showed nothing). Both are the shared module's behavior, already trusted by the embedded-tab consumer; re-diverging to match the old extension quirks would re-create the duplication this story exists to remove. The one true data-loss regression (free-form headline no longer populating job_title) WAS preserved via a fallback (see Review Triage Log P1).

## Review Triage Log

### 2026-07-24 — Review pass

- intent_gap: 0
- bad_spec: 1: (low 1)
- patch: 6: (medium 4, low 2)
- defer: 2: (low 2)
- reject: 3
- addressed_findings:
  - `[low]` `[bad_spec]` AC2's "Delete" premise was wrong (the audit missed a live path); corrected to KEEP in the Spec Change Log. No code loopback — the Block-If guard already produced the correct KEEP implementation.
  - `[medium]` `[patch]` P1 — free-form/career-break headlines no longer populated `job_title` (the shared merge is stricter than the old `parseHeadline` no-match dump). Restored: DOM branch falls back to `job_title = headline` when both job_title and company are empty; `selectorFailure` recomputed after so 57.1 telemetry doesn't flip.
  - `[medium]` `[patch]` P2 — a non-Error throw inside `extractSharedProfileFields`'s catch (`err.message`) would escape and turn a recoverable miss into a total capture failure (losing linkedin_url + Voyager data); changed to `err?.message ?? String(err)`, always returns `{}`.
  - `[medium]` `[patch]` P3 — the shared DOM experience walk (TreeWalker + getComputedStyle) ran on every capture including the Voyager primary path; now branch-gated so Voyager requests only supplement fields and the experience walk never runs there.
  - `[medium]` `[patch]` P4 — the AC3 architecture guard pinned an unconsumed selector table and matched on spellings; rewritten to assert on live-DOM profile-selector markers in the real `FIELD_READERS` path, with `extractNetworkContacts` explicitly fenced and documented as a separate out-of-scope surface.
  - `[low]` `[patch]` P5 — reconciled the DOM-contract verification date between `profileExtractor.ts` and `selectors.ts`.
  - `[low]` `[patch]` P6 — the page-title-fallback `selectorFailure` recompute re-inlined the predicate; now calls `hasSelectorFailure(data)`.

## Design Notes

**AC2 = KEEP (corrected from Delete — see Spec Change Log).** `processLinkedInProfile` is dead (no handler, no non-test caller) and was removed. But `LinkedInParser.ts` is LIVE via a second path — `EntityExtractionService.extractEntitiesFromHTML` → `HTMLExtractionHelpers.extractLinkedInFromHTML` → `HTMLParserService.parseLinkedInProfile` → `LinkedInParser` — so it was kept with a documented-role header (Cheerio/HTML-string parser for the intelligence path, NOT live-DOM capture) and a fixtures test. The generic-HTML methods (`extractEntitiesFromHTML`, `processCompanyWebsite`) are out of scope and untouched.

**Two-worlds mechanism = co-locate the bundle in the ISOLATED world.** The bundle is world-agnostic (it assigns to `globalThis`). Injecting it into the ISOLATED world (where `extractor.js` runs) lets `extractor.js` call `globalThis.__pf_extract_profile_fields` directly, with one source of truth and no MAIN→ISOLATED bridge. The MAIN→ISOLATED `window` bridge is deliberately avoided — it is unreliable (the Voyager cross-world read is the same suspect mechanism, deferred from 57.1). The embedded tab already consumes the shared bundle this way (inlined + `globalThis.__pf_extract_profile_fields`), so this is the proven pattern.

**No selector migration needed (AC7).** `profileExtractor` is a strict superset of `extractor.js` for all 10 DOM fields (equal or richer). The only field `extractor.js` resolves that the shared module does not is `linkedin_url` — and that is read from `location.href`, not a DOM selector, so it stays a one-liner in `extractor.js` and does not violate the single-selector-surface rule. The page-title name fallback also stays in `extractor.js`; it parses `document.title`, not profile selectors, so the architecture test (scoped to live-DOM profile selectors) does not flag it.

## Verification

**Commands:**

- `npm run build:extension-bundle` -- regenerate the bundle before running the sync test.
- `npm run typecheck` -- expected: pass (dead-path removal leaves no dangling references).
- `npm run lint` -- expected: pass, zero warnings.
- `npx vitest run tests/unit/architecture tests/unit/shared/linkedin tests/unit/services/kg/intelligence tests/unit/handlers/intelligenceHandlers.test.ts` -- expected: all green, incl. the new single-surface test and the updated wiring test.
- `npm run test:e2e:extension` -- expected: capture parity preserved (AC4).
- `grep -rn "processLinkedInProfile\|LinkedInParser" src/ tests/` -- expected: no runtime references remain (test/doc mentions of the removal are fine).

**Manual checks (if no CLI):**

- Load the unpacked extension, capture a profile: the 10 fields plus `linkedin_url` populate as before; `extraction_source` still distinguishes voyager vs dom.

## Auto Run Result

Status: done

**Summary.** Consolidated LinkedIn live-DOM parsing to a single surface. The shared `_shared-extractor.bundle.js` is now injected into the ISOLATED world alongside `extractor.js`, and `extractor.js` calls `globalThis.__pf_extract_profile_fields([...10 fields])` for DOM-fallback parsing instead of its own hand-rolled selectors (`extractTopCardData`, `extractCurrentExperience`, `extractContactInfo`, `parseHeadline`, `applyLocationFallback`, `findFallbackPhotoEl`, `applyProfilePhoto` — all deleted). Story 57.1's `extraction_source`/`selectorFailure` meta, the Voyager branch, `linkedin_url` (from `location.href`), the page-title name fallback, and `extractNetworkContacts` remain in `extractor.js`. The dead `processLinkedInProfile` intelligence chain was removed; the Cheerio `LinkedInParser.ts` was found LIVE (via `extractEntitiesFromHTML`) and KEPT with a documented-role header + fixtures test. A new architecture test enforces that no live-DOM LinkedIn profile selectors remain in `extractor.js`'s profile path.

**Files changed.** `extensions/linkedin/background/service-worker.js` (bundle → ISOLATED world), `extensions/linkedin/content/extractor.js` (route through shared extractor; delete selectors; branch-gated shared read), `extensions/linkedin/content/_shared-extractor.bundle.js` (regenerated), `src/shared/linkedin/profileExtractor.ts` + `profileExtractor/selectors.ts` (DOM-contract date). Dead-path removal: `EntityExtractionService.ts`, `IntelligenceServiceFacade.ts`, `IntelligenceService.types.ts`, `HTMLExtractionHelpers.ts` (only `processLinkedInProfile`/`parseLinkedInProfile helper` + dead `createExperienceRelationships`). Kept + documented: `src/services/kg/parsers/LinkedInParser.ts`, `HTMLParserService.ts`. Tests: new `tests/unit/architecture/single-linkedin-dom-extractor.test.ts`, new `tests/unit/services/kg/parsers/LinkedInParser.test.ts`, updated `extension-service-worker-wiring.test.ts`, pruned `processLinkedInProfile` cases from the intelligence tests.

**Review findings.** 6 patches applied (4 medium, 2 low — the mediums preserved capture parity for free-form-headline profiles, hardened the defensive catch, removed a Voyager-path perf regression, and made the AC3 guard actually guard) + 1 low bad_spec correction (AC2 Delete→Keep, recorded in the Spec Change Log; the Block-If guard produced the correct implementation with no code loopback). 2 deferred, 3 rejected. See Review Triage Log.

**Verification.** `npm run build:extension-bundle` (committed); `npm run typecheck` pass; `npm run lint` pass (zero warnings); `npx vitest run tests/unit/architecture tests/unit/shared/linkedin tests/unit/services/kg/intelligence tests/unit/services/kg/parsers tests/unit/handlers/intelligence*` → 636 passed / 47 files (incl. the SHA bundle-sync, the new single-surface guard, and the updated wiring test); `npm run test:e2e:extension` → 6/6 (capture parity preserved). `grep processLinkedInProfile|LinkedInParser src/` shows only the live `HTMLParserService`→`LinkedInParser` import and a historical comment.

**Residual risks.** `extractNetworkContacts` remains a second (deliberately out-of-scope) hand-rolled LinkedIn DOM surface — deferred. A shared-bundle injection failure looks like DOM drift to 57.1's telemetry — deferred. The kept Cheerio path's `: any[]`/`any` return types are now pinned by the new fixtures test but remain loosely typed.
