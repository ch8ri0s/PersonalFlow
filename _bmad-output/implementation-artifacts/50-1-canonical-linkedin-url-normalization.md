# Story 50.1: Canonical LinkedIn URL Normalization

Status: ready-for-dev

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

- [ ] **Task 1 — Create the canonical normalizer** (AC: 1–7, 10)
  - [ ] 1.1 Create `src/shared/linkedin/normalizeUrl.ts` (EUPL-1.2 header, matching sibling `src/shared/linkedin/*.ts` files). This directory already holds the shared profile-extractor primitives, so URL normalization is a natural neighbor.
  - [ ] 1.2 Export `LinkedInUrlNormalization` (the AC5 union), `normalizeLinkedInUrl(input: string): LinkedInUrlNormalization`, and `normalizeLinkedInUrlOrNull(input: string): string | null`.
  - [ ] 1.3 Implementation outline: trim → guard empty (`invalid: 'empty'`) → prepend `https://` if no scheme so `URL` can parse → `try { new URL(...) } catch { return invalid: 'unparseable' }` → assert host ends with `linkedin.com` (after stripping any `<sub>.` prefix) else `invalid: 'not-linkedin'` → collapse duplicate slashes in pathname → split path segments → if first segment is `company`/`school`/`posts`/`feed`/`pulse` return the matching `non-profile` reason → require `/in/<slug>` with non-empty slug else `non-profile: 'other'` → build canonical `` `linkedin.com/in/${slug.toLowerCase()}` `` (no scheme, no trailing slash).
  - [ ] 1.4 Country/language subdomain stripping: normalize host by taking the last two labels (`linkedin.com`); reject if they aren't exactly `linkedin.com`. This handles `fr.`, `de.`, `m.`, `www.` uniformly without an allow-list.
  - [ ] 1.5 Do NOT decode or re-encode the slug — lowercase only. Percent-encoded and Unicode slugs must round-trip byte-stable (AC3).

- [ ] **Task 2 — Reconcile the legacy helper** (AC: 9)
  - [ ] 2.1 Grep every caller of `normalizeLinkedInUrl` from `src/utils/contactHelpers.ts` (see References). Confirm each caller's expected return contract (all currently expect a `string`).
  - [ ] 2.2 Re-implement the `contactHelpers.ts` export to delegate: `export function normalizeLinkedInUrl(url: string): string { return normalizeLinkedInUrlOrNull(url) ?? url; }` — importing from `../shared/linkedin/normalizeUrl`. This preserves the "return something string-ish even for garbage" behavior existing callers rely on while upgrading the canonicalization quality for profile URLs. Keep the JSDoc but update it to point at the shared implementation.
  - [ ] 2.3 If any caller specifically depends on the _old_ buggy behavior (e.g. keeping the `https://` scheme), note it in Completion Notes and adjust — but the expectation is that callers want a normalized identity string, so delegation is safe.

- [ ] **Task 3 — Unit tests** (AC: 1–9)
  - [ ] 3.1 Create `tests/unit/shared/linkedin/normalizeUrl.test.ts`. Cover: the 6 AC1 canonical-equivalence variants (assert all `=== 'linkedin.com/in/jane-doe'`); AC2 tracking-param stripping; AC3 hash-suffix preservation + Unicode/percent-encoded slug pass-through; AC4 each non-profile branch (`company`/`school`/`posts`/`feed`) + each `invalid` branch (`empty`/`not-linkedin`/`unparseable`/empty-slug); AC6 idempotency + no-throw on `'   '`, `'::::'`, `undefined as unknown as string`; AC7 whitespace + duplicate-slash collapsing; AC5 wrapper returns `null` for every non-`profile` kind.
  - [ ] 3.2 Add a regression test asserting the reconciled `contactHelpers.normalizeLinkedInUrl` now canonicalizes `https://www.linkedin.com/in/Jane-Doe/?utm=x` to `linkedin.com/in/jane-doe` (proves AC9 delegation) while still returning the raw string for a non-profile input.

- [ ] **Task 4 — Verify gate** (AC: all)
  - [ ] 4.1 `npm run typecheck && npm run lint` clean.
  - [ ] 4.2 `npx vitest run tests/unit/shared/linkedin/normalizeUrl.test.ts` green.
  - [ ] 4.3 Run the existing `contactHelpers` test suite (if present) to confirm no regression from the AC9 reconciliation.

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

- Epic file: `_bmad-output/planning-artifacts/epics.md` § "Story 50.1: Canonical LinkedIn URL Normalization" (line 288)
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

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
