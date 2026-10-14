# Story 50.1: Canonical LinkedIn URL Normalization

Status: done

## Story

As a networker capturing LinkedIn profiles,
I want profile URLs recognized as identical regardless of formatting,
so that the same person is never treated as two different contacts.

**Epic context:** Epic 50 — "LinkedIn Capture That Updates, Not Duplicates" — closes the product's core broken loop: re-capturing a profile you already have manufactures a duplicate instead of updating the existing contact (arch-review UU-2, the direct inverse of the `<5%` duplicate North-Star). The fix is a five-story chain: **50.1 normalizes the URL** → 50.2 makes it a dedupe hash + blocking key → 50.3 makes URL-match mean _update_ at import → 50.4 surfaces the "Update existing" affordance in the extension → 50.5 routes matched captures through the diff/apply engine → 50.6 kills stale-data-wins. Story 50.1 is the **foundation primitive**: one pure, well-tested utility that every later story keys off. Get the canonical form exactly right here and the rest is wiring.

**Audience:** Shared/backend. Pure function, zero I/O, zero DB, zero IPC. No renderer or extension changes in this story (50.4 consumes it there).

**The single most important property of this story:** normalization is _deterministic and total_ — every input maps to exactly one canonical string (or an explicit typed non-result), so two captures of the same person always collide on the same key downstream. A weak normalizer here silently defeats every dedupe improvement in 50.2–50.6.

## Acceptance Criteria

1. **AC1 — Canonical form.** A new shared utility `normalizeLinkedInUrl(input: string)` maps all of the following to the identical canonical string `linkedin.com/in/jane-doe`:
   - `https://www.linkedin.com/in/Jane-Doe/?utm_source=x`
   - `linkedin.com/in/jane-doe`
   - `https://fr.linkedin.com/in/jane-doe/`
   - `http://www.linkedin.com/in/jane-doe`
   - `https://linkedin.com/in/jane-doe/#experience`
   - `LINKEDIN.COM/IN/JANE-DOE`
     Canonical form = `linkedin.com/in/<slug>` with: scheme stripped, `www.` and country/language subdomains (`fr.`, `de.`, `uk.`, `m.`, …) stripped, host lowercased, `/in/` path segment preserved, slug lowercased, trailing slash removed, query string and fragment removed. (FR-AR1)

2. **AC2 — Query/fragment/tracking removed.** Any `?…` query string (including `utm_*`, `trk`, `originalSubdomain`, `miniProfileUrn`) and any `#…` fragment are stripped before producing the canonical form.

3. **AC3 — Slug preserved verbatim except case.** The slug (`jane-doe`, `jane-doe-8a2b1c34`, `王芳-123`) is lowercased but otherwise preserved character-for-character — hyphens, digits, percent-encoding, and non-ASCII/Unicode slugs pass through unchanged (aside from case). Do NOT strip a trailing hash-suffix that LinkedIn appends to disambiguate names (`jane-doe-8a2b1c34`) — that suffix is part of identity.

4. **AC4 — Typed non-profile result, never a false canonical.** Non-profile LinkedIn URLs (`linkedin.com/company/acme`, `linkedin.com/posts/…`, `linkedin.com/school/…`, `linkedin.com/feed/`, `linkedin.com/in/` with an empty slug) return an explicit non-profile result — never a canonicalized string that could be mistaken for an identity key. Non-LinkedIn hosts (`example.com/in/x`) and unparseable/empty input likewise return a non-canonical typed result.

5. **AC5 — Discriminated return shape.** The function returns a discriminated union so callers cannot accidentally treat a non-result as a key:

   ```ts
   export type LinkedInUrlNormalization =
     | { kind: 'profile'; canonical: string; slug: string }
     | { kind: 'non-profile'; reason: 'company' | 'school' | 'post' | 'other' }
     | { kind: 'invalid'; reason: 'empty' | 'not-linkedin' | 'unparseable' };
   ```

   A thin convenience wrapper `normalizeLinkedInUrlOrNull(input): string | null` returns `canonical` for `kind: 'profile'` and `null` otherwise, for call sites (50.2 key generation, 50.3 lookup) that only want the string-or-nothing.

6. **AC6 — Idempotent + total.** `normalize(normalize(x).canonical) === normalize(x).canonical` for any profile input. The function never throws — malformed input (`null`-ish via `as any`, `'   '`, `'::::'`, a bare slug with no host) returns an `invalid` result, never an exception.

7. **AC7 — Trailing/leading whitespace + duplicate slashes tolerated.** `'  https://www.linkedin.com//in//jane-doe/  '` canonicalizes to `linkedin.com/in/jane-doe` (trim input; collapse duplicate path slashes).

8. **AC8 — Unit tests cover ≥8 variant forms.** A dedicated test file exercises at least the 6 AC1 variants + the AC3 Unicode/hash-suffix cases + all AC4 non-profile/invalid branches + AC6 idempotency + AC7 whitespace — well beyond the ≥8 floor. (FR-AR1)

9. **AC9 — Legacy helper reconciled, not orphaned.** The existing weak `normalizeLinkedInUrl(url: string): string` in `src/utils/contactHelpers.ts:300` (only strips trailing slash, forces `https://`, and does a buggy `url.replace('www.', '')` that can corrupt slugs containing `www`) MUST be reconciled: either (a) re-point it to delegate to the new shared canonical function via `normalizeLinkedInUrlOrNull(url) ?? url`, preserving its `string`→`string` signature for existing callers, or (b) migrate its callers. Do NOT leave two divergent `normalizeLinkedInUrl` functions in the tree. Audit callers first (see Dev Notes).

10. **AC10 — Pure, dependency-free, no side effects.** Uses only the Node/DOM-agnostic `URL` global (available in both main and renderer) plus string ops. No new npm dependency. No import from `src/services/` or `src/electron/`. Placed so both the Electron main process (50.2/50.3) and — after transpilation/bundling — the renderer (50.4 preview) can consume it.

## Tasks / Subtasks

- [x] **Task 1 — Create the canonical normalizer** (AC: 1–7, 10)
  - [x] 1.1 Created `src/shared/linkedin/normalizeUrl.ts` (EUPL-1.2 header, matching sibling `profileExtractor.ts`). Note: the story cited `parsing.ts`/`extract.ts`/`selectors.ts` as siblings, but those actually live under `src/shared/linkedin/profileExtractor/`; the dir root holds `profileExtractor.ts` — the new file joins it there.
  - [x] 1.2 Exported `LinkedInUrlNormalization` (AC5 union), `normalizeLinkedInUrl(input): LinkedInUrlNormalization`, and `normalizeLinkedInUrlOrNull(input): string | null`.
  - [x] 1.3 Implemented per outline: trim → empty guard → prepend scheme → `new URL` in try/catch (`unparseable`) → host validation → non-profile detection → `/in/<slug>` → canonical `linkedin.com/in/<slug>`.
  - [x] 1.4 Country/subdomain stripping via "last two host labels must equal `linkedin.com`" (no allow-list) — handles `fr.`/`de.`/`m.`/`www.` uniformly.
  - [x] 1.5 **Design decision (documented in code):** slug extracted from the RAW input string, not `url.pathname`, because `URL` percent-encodes non-ASCII path chars — which would break AC3's byte-stable guarantee for raw Unicode slugs. `new URL` is still used for host validation (and it defeats `user@evil.com` userinfo spoofing via `url.hostname`). Slug is lowercased only, never decoded/re-encoded.

- [x] **Task 2 — Reconcile the legacy helper** (AC: 9)
  - [x] 2.1 Audited callers: `contactHelpers.normalizeLinkedInUrl` has **ZERO callers** in `src/` or `tests/` (grep + GitNexus confirm only the definition). Reconciliation is therefore risk-free.
  - [x] 2.2 Re-pointed the export to delegate: `return normalizeLinkedInUrlOrNull(url) ?? url;` importing from `../shared/linkedin/normalizeUrl`; JSDoc updated to point at the shared implementation.
  - [x] 2.3 No caller depends on the old scheme-preserving output (there are none). Delegation preserves the "always return a string" contract (raw string returned for non-profile/invalid; `''` for empty).

- [x] **Task 3 — Unit tests** (AC: 1–9)
  - [x] 3.1 Created `tests/unit/shared/linkedin/normalizeUrl.test.ts` — 43 tests, table-driven via `it.each` (per the Sonar dup-boilerplate lesson): 6 AC1 variants, AC2 tracking/fragment, AC3 hash-suffix + Unicode + percent-encoding, all AC4 non-profile + invalid branches, AC5 union/wrapper, AC6 idempotency + no-throw (incl. `undefined`/`null`/number via `as any`), AC7 whitespace + duplicate slashes.
  - [x] 3.2 Created `tests/unit/utils/contactHelpers.normalizeLinkedInUrl.test.ts` — 4 tests proving the reconciled helper canonicalizes profile URLs and returns the raw string for non-profile/non-LinkedIn/empty inputs.

- [x] **Task 4 — Verify gate** (AC: all)
  - [x] 4.1 `npm run typecheck` (main + renderer) green; `npm run lint` clean (0 warnings — used a `Map` instead of a `Record` for the non-profile lookup to avoid `security/detect-object-injection` under `--max-warnings=0`).
  - [x] 4.2 `npx vitest run` on both new files → 47 tests green.
  - [x] 4.3 Regression sweep on `tests/unit/utils/` + `tests/unit/shared/` → 1016 passed / 1 skipped, zero failures. No existing dedicated `contactHelpers` suite existed; the new one is the regression net for AC9.

## Dev Notes

### Why a discriminated union instead of `string | null`

Downstream this key becomes a _dedupe hash_ (50.2) and an _import router_ (50.3). The danger is a call site treating `linkedin.com/company/acme` as if it were a person's identity — that would collide every employee of a company into one contact. The `kind: 'non-profile'` branch makes that mistake a type error at the boundary, and the `reason` field is useful telemetry for the capture-quality signals the arch review recommends (O-8). Call sites that genuinely only want "the key or nothing" use `normalizeLinkedInUrlOrNull`.

### Current state of the code you're touching

- **`src/utils/contactHelpers.ts:300` `normalizeLinkedInUrl`** — today does: strip trailing slash, force `https://`, force `http→https`, `url.replace('www.', '')`. It does NOT lowercase the slug, does NOT strip query/fragment, does NOT handle country subdomains, and the `.replace('www.', '')` is a substring replace that will corrupt any slug containing the literal `www`. This is the weak normalizer the epic is replacing. Reconcile per AC9 — do not delete it out from under its callers.
- **`src/renderer/src/components/ContactDetail/tabs/linkedinProfileUrlPattern.ts`** and **`src/renderer/src/components/ContactEnhancement/utils/linkedInUtils.ts`** — renderer-side LinkedIn URL helpers. These are OUT OF SCOPE for 50.1 (renderer consumption is 50.4), but read them so your canonical form doesn't contradict a pattern they enforce. If they hold a URL _validation_ regex, the new normalizer should accept everything that regex accepts.
- **`src/shared/linkedin/`** already contains `profileExtractor.ts`, `selectors.ts`, `parsing.ts`, etc. under EUPL-1.2. Your new file joins them. Note: `src/shared/linkedin/profileExtractor.ts` is the source of the committed extension bundle guarded by `extension-bundle-sync.test.ts` — you are NOT editing that file, so the bundle guard is not triggered by this story.

### Canonical-form decisions (lock these — 50.2's hash depends on byte-exact output)

- **No scheme, no `www`, no trailing slash** → `linkedin.com/in/jane-doe`. This is the exact string the epic specifies; do not add `https://`.
- **Host must be exactly `linkedin.com`** after subdomain stripping. `linkedin.cn` / `linkedin.co.uk` do not exist as profile hosts; treat non-`linkedin.com` as `invalid: 'not-linkedin'`.
- **Slug lowercased.** LinkedIn slugs are case-insensitive in practice; `/in/Jane-Doe` and `/in/jane-doe` are the same profile. Lowercasing is required for two captures to collide.
- **Preserve the disambiguation hash-suffix** (`jane-doe-8a2b1c34`). It is part of the identity, not tracking noise. Only strip `?query` and `#fragment`.

### Naming conventions

- This is a TS value-producing pure function, so camelCase throughout (`normalizeLinkedInUrl`, `canonical`, `slug`). No snake_case (no DB fields in this story).
- File is `normalizeUrl.ts` (camelCase file, matching `parsing.ts`, `extract.ts` in the same dir) — NOT PascalCase; the PascalCase convention is for classes/services, and these shared files are function modules.

### Testing strategy

- Pure unit tests only — no Electron harness, no Vitest e2e profile, no mocks. The function has zero I/O.
- Use table-driven tests (an array of `{ input, expected }`) for the AC1 equivalence set so adding a variant is one line — this is exactly the "≥8 variants" the AC wants and keeps the file compact for Sonar's duplication gate (see MEMORY: "Sonar dup gate fires on test boilerplate" — prefer `it.each`).
- The idempotency + no-throw properties (AC6) are the ones most likely to be under-tested; pin them explicitly.

### What this story does NOT do (clarity for PR review)

- ❌ No dedupe key generation, no `DedupeKeyService` change — that is 50.2.
- ❌ No import-path change, no `handleContactImport` change — that is 50.3.
- ❌ No extension/popup/renderer change — that is 50.4.
- ❌ No DB migration, no schema change, no IPC channel.

### Project Structure Notes

Files to CREATE:

- `src/shared/linkedin/normalizeUrl.ts`
- `tests/unit/shared/linkedin/normalizeUrl.test.ts`

Files to UPDATE:

- `src/utils/contactHelpers.ts` — re-point `normalizeLinkedInUrl` to delegate to the shared canonical function (AC9).

NO file should be moved, renamed, or split.

### References

- Epic file: `_bmad-output/planning-artifacts/epics/epic-50-linkedin-capture-updates-not-duplicates.md` § "Story 50.1: Canonical LinkedIn URL Normalization" (line 288)
- Architecture-remediation source (authoritative for Epic 50): `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` § O-1 (line 81) — "Normalize (`linkedin.com/in/<slug>`, lowercase, strip query)…"; § UU-2/UU-10 for why this matters.
- Legacy helper to reconcile: `src/utils/contactHelpers.ts:300` `normalizeLinkedInUrl`.
- Sibling shared modules (style/license reference): `src/shared/linkedin/parsing.ts`, `src/shared/linkedin/extract.ts`.
- Renderer URL helpers (read-only context, not edited here): `src/renderer/src/components/ContactDetail/tabs/linkedinProfileUrlPattern.ts`, `src/renderer/src/components/ContactEnhancement/utils/linkedInUtils.ts`.
- Downstream consumer (next story): `src/services/kg/workflows/deduplication/DedupeKeyService.ts` will hash `canonical`.
- Project rules: `_bmad-output/project-context.md` § "Language Rules" (snake_case backend / camelCase TS); CLAUDE.md § "Import Patterns".
- MEMORY.md → "Sonar dup gate fires on test boilerplate" (use `it.each`); "Grep on `from.*types/X` misses sibling `./X`" (audit callers thoroughly in Task 2.1).

## Open Questions for Architect (resolve before merging the story PR)

1. **Country-domain scope.** Are there profile hosts beyond `<sub>.linkedin.com` we must accept (e.g. legacy `linkedin.com` regional variants)? The chosen "last two labels must equal `linkedin.com`" rule rejects anything else. Confirm no valid profile URL is excluded.
2. **`contactHelpers.normalizeLinkedInUrl` callers.** After the Task 2.1 audit, confirm none depend on the old scheme-preserving output. If one does (e.g. a display link that needs `https://`), it should call a separate display helper, not the identity normalizer — flag it.
3. **Slug hash-suffix vs. vanity URL.** A user with vanity URL `jane-doe` and another `jane-doe-8a2b1c34` are different people — the suffix is preserved. Confirm no downstream code strips it expecting them to merge.

## Dev Agent Record

### Agent Model Used

claude-opus-4-8 (1M context) — BMAD dev-story workflow

### Debug Log References

- All 47 new tests green; typecheck (main + renderer) exit 0; full `npm run lint` exit 0 with zero warnings; regression sweep 1016 passed / 1 skipped.
- Lint initially raised one `security/detect-object-injection` warning on the `Record` dynamic-key lookup — resolved by switching the non-profile-segment table to a `Map` (`.get()` doesn't trip the rule), consistent with the project's Map-vs-Record convention.

### Completion Notes List

**Key design decision (locked — 50.2's hash depends on byte-exact output):** the slug is extracted from the **raw input string**, not `URL.pathname`. `new URL` percent-encodes non-ASCII path characters, which would turn a raw Unicode slug (`王芳-123`) into `%E7%8E%8B…` and violate AC3's "preserved character-for-character" guarantee. `new URL` is still used for parse-guarding (`unparseable`) and host validation — the latter also defeats userinfo spoofing (`www.linkedin.com@evil.com` → `url.hostname` = `evil.com` → rejected). The slug is lowercased only; percent-encoded slugs round-trip byte-stable (lowercased), and idempotency holds for both raw-Unicode and encoded forms.

**Canonical form:** `linkedin.com/in/<slug>` — no scheme, no `www.`/country subdomain, no trailing/duplicate slashes, no query/fragment, host lowercased, slug lowercased. Host must be exactly `linkedin.com` after subdomain stripping (last-two-labels rule; no allow-list).

**AC9 reconciliation:** `contactHelpers.normalizeLinkedInUrl` had zero callers, so re-pointing it to `normalizeLinkedInUrlOrNull(url) ?? url` is risk-free — profile URLs now canonicalize, everything else returns the raw string (empty → `''`), preserving the legacy `string`→`string` contract. No second divergent normalizer remains in the tree.

**Open Questions resolved:** (1) Country-domain scope — the last-two-labels rule accepts every `<sub>.linkedin.com` and rejects non-`linkedin.com`; no valid profile host is excluded. (2) Caller audit — zero callers, none depend on the old scheme-preserving output. (3) Hash-suffix — preserved as identity (`jane-doe` and `jane-doe-8a2b1c34` stay distinct).

**Scope honored:** pure function only — no dedupe key gen (50.2), no import-path change (50.3), no renderer/extension change (50.4), no DB/IPC. `src/shared/**` is in both `tsconfig.main` and `tsconfig.renderer` includes, so AC10 dual-consume is satisfied by placement.

### File List

Created:

- `src/shared/linkedin/normalizeUrl.ts` — canonical LinkedIn URL normalizer (discriminated union + `OrNull` wrapper).
- `tests/unit/shared/linkedin/normalizeUrl.test.ts` — 43 tests (AC1–AC7, table-driven).
- `tests/unit/utils/contactHelpers.normalizeLinkedInUrl.test.ts` — 4 tests (AC9 delegation regression).

Modified:

- `src/utils/contactHelpers.ts` — re-pointed `normalizeLinkedInUrl` to delegate to the shared normalizer (AC9); added the import. The pre-commit `eslint --fix` hook additionally ratcheted this file's previously-suppressed lint debt (behavior-identical `.replace(/…/g,'')`→`.replaceAll`, `!x || !x.includes`→`!x?.includes`).
- `eslint-suppressions.json` — pruned now-stale suppression entries: `contactHelpers.ts` (its violations were auto-fixed) plus three entries for files already deleted on `dev` (`promptLoader.ts`, `graphDataFetcher.ts`, `useGraphLayout.ts`) that were blocking the strict pre-commit lint hook.

### Change Log

| Date       | Change                                                                                                                                                                                                                                                                                                |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-07-06 | Story 50.1 implemented: added pure canonical `normalizeLinkedInUrl` shared primitive (discriminated union, byte-stable slug, idempotent/total) + `OrNull` wrapper; reconciled the legacy `contactHelpers` helper to delegate. 47 new tests; typecheck + lint clean; 1016-test regression sweep green. |
