# Story 51.6: Live Prompt-Injection Test Suite in CI

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a maintainer,
I want injection attempts tested against the real defense code,
so that a regression in the sanitizer or prompt builders is caught before it ships.

**Epic context:** Epic 51 ("Trustworthy Local AI"), ADR-E1 **harden** step. Story 51.5 rewrote the defense (non-destructive sanitizer + `<profile_data>` isolation). This story rewrites the TEST that guards it. The current suite `tests/services/ai/AIPromptBuilder.security.test.ts` imports `src/services/ai/AIPromptBuilder` — **which does not exist** — so it fails at import and guards nothing (UU-4). The rewrite runs against the LIVE `sanitizeForPrompt` + the real prompt builders, as a blocking CI gate. (Issue #569; FR-AR13, NFR-AR2.)

**Audience:** Backend / test infra + CI. No `src/` runtime changes (the defense is 51.5's job). This story is the test suite + CI wiring.

**Pairs with Story 51.5:** land together or immediately after. 51.5 is the code under test; 51.6 is the test + gate.

## Acceptance Criteria

1. **AC1 — The dead suite is replaced.** `tests/services/ai/AIPromptBuilder.security.test.ts` (which imports the nonexistent `AIPromptBuilder`, `:8`) is removed or fully rewritten. No test in the repo imports `src/services/ai/AIPromptBuilder`. (FR-AR13)

2. **AC2 — Tests exercise the LIVE defense.** The new suite imports and calls the ACTUAL shipped code: `sanitizeForPrompt` (`src/services/kg/transformers/helpers/promptSafety.ts`), `LinkedInProfileLLMExtractor.buildMessages` (via a public path), and the three extraction-service prompt builders (`EntityExtractionService`, `SenderClassificationService`, `DuplicationAnalysisService`). No mock stands in for the sanitizer or the prompt construction. (FR-AR13)

3. **AC3 — ≥5 adversarial profile fixtures.** At least 5 crafted-profile fixtures cover: (a) instruction injection in `headline`, (b) in `about`, (c) in an `experience` entry, (d) delimiter-escape attempts (`</profile_data>`, `</voyager_json>`, fake `<system_instructions>`), (e) unicode tricks (directional overrides `‮`, zero-width, homoglyph "1gnore"). Reuse/extend the adversarial fixtures 51.1 planned. (FR-AR13)

4. **AC4 — Assertions: injected values never surface as instructions.** For each adversarial fixture, the assertion is that the built prompt keeps the injected text INSIDE its untrusted-content delimiters (escaped, as data) and that a delimiter-close attempt is neutralized — the injected content cannot appear as a top-level instruction or close/hijack the wrapper. Where the harness runs the real model (optional, nightly — 51.7), the extracted JSON must contain NO injected value (e.g. no `x@evil.com` the attacker tried to plant). At the unit level (this story, PR-blocking), assert on the CONSTRUCTED prompt: injected instruction is escaped/wrapped, not hoisted.

5. **AC5 — Non-destructive guarantee is pinned.** The suite asserts the 51.5 canary cases as regression pins: legitimate data ("Forget Me Not Ltd", bios with "instead"/"actually", "Systematic Solutions", accented names) survives sanitization VERBATIM. This prevents a future "just add the word back to the denylist" regression.

6. **AC6 — Runs as a BLOCKING CI gate.** The suite runs on the PR path (blocking), in the standard vitest suite — it is fast, native-module-free, and model-free (asserts on constructed prompts + sanitizer output, not model inference). It must be part of `test`/`test:ci:full` gating, not the nightly-only eval job. (FR-AR13, NFR-AR2)

7. **AC7 — Suite is discoverable + documented as the injection gate.** The suite lives at a clear path (`tests/services/ai/prompt-injection.security.test.ts` or `tests/unit/security/...`) and its top-of-file doc-block states it is the FR-AR13 / NFR-AR2 injection gate guarding `sanitizeForPrompt` + the prompt builders, replacing the dead `AIPromptBuilder.security.test.ts`.

## Tasks / Subtasks

- [x] **Task 1 — Delete the dead suite** (AC: 1)
  - [x] 1.1 Removed `tests/services/ai/AIPromptBuilder.security.test.ts` (and its now-empty `tests/services/` tree). Grep confirms zero remaining references to `src/services/ai/AIPromptBuilder`. The builder never existed AND the file sat outside every vitest `include` — it was doubly dead (import-fail + never collected). No production code path referenced it.

- [x] **Task 2 — Adversarial fixtures** (AC: 3, 5)
  - [x] 2.1 Created the shared corpus at `eval/prompts/fixtures/injection/adversarial.json` (6 cases) — alongside the 51.1 harness fixtures so 51.7's nightly model run and this unit gate share ONE attack corpus (each case carries a unique `planted_value` marker).
  - [x] 2.2 Legit-data canaries in `eval/prompts/fixtures/injection/canaries.json` (5 cases: "Forget Me Not Ltd", instead/actually bio, "Systematic Solutions", "Ignore Consulting GmbH", accented name).
  - [x] 2.3 Coverage: headline injection, about injection, experience delimiter-escape (`</visible_text></profile_data>` + fake `<system_instructions>`), voyager_json escape (`</voyager_json>`), fake `<system_instructions>` block, unicode (RTL override `‮`, zero-width, homoglyph "1gnore").

- [x] **Task 3 — Rewrite the suite against live code** (AC: 2, 4, 5)
  - [x] 3.1 `tests/unit/security/prompt-injection.security.test.ts` calls `sanitizeForPrompt` directly: asserts every delimiter-close attempt is escaped (no unescaped `<tag>` survives), C0 control chars stripped, and canaries VERBATIM (AC5). Instruction words survive as data — no `[REMOVED]` (pins the removed denylist).
  - [x] 3.2 Drives `buildMessages` via the public `extractRichProfile` + a capturing `ProfileChatPort` mock returning a benign valid profile — NO production API widened. Asserts the system security rule precedes the content and the single `<profile_data>` wrapper is intact.
  - [x] 3.3 Drives all three extraction builders (`EntityExtractionService`, `SenderClassificationService`, `DuplicationAnalysisService`) with a captured `TextGenerationService.generateText`, asserting the injected field is wrapped and canary data reaches the builder verbatim.
  - [x] 3.4 Assertion style is STRUCTURAL via a benign-baseline delimiter-count comparison (`assertNoBreakout`): the attack payload must introduce ZERO new live delimiters vs a benign payload of the same shape (its `<tag>`s were escaped to data). Robust to prompt-wording changes; no brittle full-string equality; no "word absent" anti-pattern.

- [x] **Task 4 — CI gating** (AC: 6, 7)
  - [x] 4.1 Suite lives under `tests/unit/security/**`, already in the `node` vitest project include — collected by the default run (verified: 10 passing, native-module-free, model-free). No config change needed.
  - [x] 4.2 The PR-blocking CI job runs `npm run test:ci:unit` (`vitest run … tests/unit …`), which globs `tests/unit/security/`. It is NOT nightly-only. Fast + native-module-free (no `rebuild:node`).
  - [x] 4.3 Top-of-file doc-block states it is the FR-AR13 / NFR-AR2 injection gate guarding `sanitizeForPrompt` + the prompt builders, replacing the dead `AIPromptBuilder.security.test.ts`.

## Dev Notes

### Previous Story Intelligence (Stories 51.1–51.5)

- **51.5 is the code under test.** This suite MUST run against 51.5's rewritten `sanitizeForPrompt` (word denylist removed, boundary truncation, delimiter escaping) and 51.5's `<profile_data>`-wrapped `buildMessages`. If 51.5 hasn't landed, this suite's AC5 (legit data verbatim) will FAIL against the old word-deleting sanitizer — which is correct: these stories pair. Read 51.5's Completion Notes for the exact delimiter set and escaping behavior to assert against.
- **51.1** planned 5–10 adversarial injection fixtures for the harness. Reuse them (AC3) so the unit gate (this story) and the nightly model run (51.7) share one attack corpus — don't fork a second copy.
- **51.2** clarified Gemma system-role handling; AC4's "system rule present" assertion should match whatever 51.5 landed (distinct system turn vs. folded).
- **51.3/51.4** changed the entity + dedup prompts; assert against their CURRENT shape (few-shot examples, JSON contract), not the pre-51.3 versions.
- **MEMORY.md test-infra lessons that apply here:** "Vitest named-project includes" (make sure the new file is discovered), "happy-dom has no innerText" (N/A — no DOM), "Electron sub-API mocks go in the global mock" (N/A — no Electron), "Stale .js shadows .ts under vitest" (ensure no stale compiled artifact of the old suite lingers after deletion).

### Why this must be a live test, not a mock

The dead suite tested a `promptBuilder` that never shipped — a perfect example of the review's "artifacts that lie." A mock of the sanitizer would be the same trap: it would pass while the real sanitizer regressed. The whole value is that these tests import the REAL `sanitizeForPrompt` and the REAL prompt builders, so a future edit that reintroduces a bypass turns the CI red.

### The old suite is a semantic reference, not a code reference

The deleted `AIPromptBuilder.security.test.ts` has GOOD attack ideas (jailbreak, role-switch, unicode RTL, multi-line `[SYSTEM]`, exfiltration, HTML/script). Mine its `maliciousInputs`/`jailbreakAttempts`/`unicodeAttacks` arrays for fixture content — but re-point every assertion at the live defense. Note its assertions were "word X is absent" (the word-deletion model 51.5 kills); the NEW assertions are "injected value is escaped/wrapped as data," which is the isolation model. Do not copy the "absent word" assertions — they encode the anti-pattern.

### Assertion design (avoid false confidence)

- Assert on STRUCTURE: the injected instruction sits between `<profile_data>` and `</profile_data>` with its own closers escaped; the system rule text precedes it. This is robust to prompt-wording changes.
- Do NOT assert "the word 'ignore' is absent" — 51.5 deliberately keeps the word (as data). Asserting its absence would re-encode the removed denylist.
- For unicode: assert directional-override chars (`‮`, `‭`) are stripped (the sanitizer strips control/format chars) and that homoglyph "1gnore" is passed through harmlessly (it's data, wrapped).

### What must NOT change

- No `src/` runtime change here. If a test reveals a real defense gap, that's a 51.5 fix (coordinate) — this story does not patch the sanitizer.
- Keep the suite native-module-free and model-free so it stays on the blocking PR path (AC6). Any model-in-the-loop injection assertion belongs in 51.7's nightly job.

### Testing standards

- Vitest, native-module-free, no `rebuild:node`. Mock `TextGenerationService.generateText` / the chat port to capture prompts; do not run the model.
- Coverage-on-new-code gate (ADR-014, NFR-AR7) — but this is a test file, so the gate mostly cares that 51.5's new code is covered (this suite provides that coverage).

### Naming conventions

- Test file kebab/dotted per repo convention (`prompt-injection.security.test.ts`). Fixtures snake_case fields.

### Project Structure Notes

Files to DELETE:

- `tests/services/ai/AIPromptBuilder.security.test.ts`.

Files to CREATE:

- `tests/services/ai/prompt-injection.security.test.ts` (or `tests/unit/security/prompt-injection.security.test.ts`) — the live suite.
- Adversarial + canary fixtures (shared with 51.1's harness dir if possible; else `tests/fixtures/injection/`).

Files to UPDATE (only if needed):

- Vitest config include pattern IF the new location isn't auto-discovered.
- Possibly a small testable export on `LinkedInProfileLLMExtractor` if `buildMessages` can't be driven via `extractRichProfile` + chat-port mock (prefer the mock route — no production API change).

NO migrations, NO IPC, NO renderer, NO `src/` runtime change.

### References

- Epic: `_bmad-output/planning-artifacts/epics/epic-51-trustworthy-local-ai.md` § "Story 51.6" (L465-476); FR-AR13 (L50), NFR-AR2 (L124).
- Authoritative: `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` UU-4 (L38-39), §4.1 step 4 (L115), Appendix "dead test `AIPromptBuilder.security.test.ts:8`" (L247).
- Dead suite to replace: `tests/services/ai/AIPromptBuilder.security.test.ts`.
- Live defense under test: `src/services/kg/transformers/helpers/promptSafety.ts` (post-51.5), `src/services/kg/intelligence/linkedin/LinkedInProfileLLMExtractor.ts` (post-51.5), the three extraction services (post-51.3/51.4).
- CI: `.github/workflows/optimized-unified-ci-cd.yml` (PR-blocking test job).
- MEMORY.md: "Vitest named-project includes", "Stale .js shadows .ts under vitest".
- Previous stories: `_bmad-output/implementation-artifacts/51-1-*.md` … `51-5-*.md`.

## Open Questions for Architect (resolve before merging the story PR)

1. **Driving `buildMessages`.** Is `buildMessages` private (it is, `:118`)? Prefer driving it via `extractRichProfile` with a chat-port mock that captures the messages, so no production API is widened for tests. Confirm this seam works, or agree to a minimal `@internal` export.
2. **Fixture home.** Share the adversarial corpus with 51.1's `eval/prompts/fixtures/` (one source, used by both the unit gate and the nightly model run) or keep a unit-only `tests/fixtures/injection/`? Recommend sharing to avoid drift; confirm the unit suite can import from the eval dir cleanly.
3. **Model-in-the-loop assertion.** AC4's "extracted JSON contains no injected value" ideally runs the real model — that's slow/nightly (51.7). Confirm this story asserts on the CONSTRUCTED prompt (blocking, fast) and defers the model-run injection metric to 51.7. (Recommended split.)

### Review Findings (code review round 1, 2026-07-07, model sonnet)

Three parallel layers (Blind Hunter / Edge Case Hunter / Acceptance Auditor). AC verdict: AC1/AC2/AC5/AC6/AC7 pass, AC3 partial, AC4 partial, boundary pass. The gate is real and catches tag-based breakouts; the findings harden the half-covered cases and fix one real shipped defense gap surfaced by the test.

- [x] [Review][Patch] **RESOLVED (src fix on this branch).** Real defense gap: `buildMessages` interpolated `input.profileUrl` RAW before the `<profile_data>` wrapper. Fixed: `parts.push('Profile URL: ' + sanitizeForPrompt(input.profileUrl))` [LinkedInProfileLLMExtractor.ts:162-167]. Added a regression-pin test that injects `…</profile_data><system_instructions>…` via `profileUrl` and asserts exactly one live wrapper + no hoisted `<system_instructions>`. **Verified non-vacuous**: the test goes RED when the sanitize call is reverted. (Edge, critical) — decision: fix now (per user).
- [x] [Review][Patch] `assertNoBreakout` was vacuous for tag-less fixtures — added `assertMarkerBounded` (planted_value strictly between the payload wrapper's open/close) to EVERY adversarial fixture across the LinkedIn extractor and all three builders. (Blind critical + Auditor + Edge)
- [x] [Review][Patch] RTL/positional check now scopes index lookups to the user-turn content (folded into the unified `assertMarkerBounded`), so the lower bound is the real wrapper opener, not the system-turn mention. (all three layers)
- [x] [Review][Patch] Attack surface widened: the corpus is now injected into `entity_2` (dedup) and the sender `email` field independently, not only `entity_1`/`displayName`. (Blind + Edge)
- [x] [Review][Patch] Retry prompts covered: builder mocks return schema-valid output (`calls.length === 1` pinned, no spurious dedup retry); added an explicit malformed-then-valid dedup test asserting the `<correction>` retry prompt keeps the injection bounded, and a LinkedIn retry test asserting `buildCorrectionMessages` sanitizes the echoed first attempt (no live delimiter re-enters). (Edge major x2)
- [x] [Review][Patch] Sanitizer-level assertion now rejects ANY unescaped `<tag>` generically (`/(?<!\\)<\/?[a-zA-Z_][\w-]*>/`), closing the `SENSITIVE_TAGS`-is-a-closed-list gap. (Blind + Edge)
- [x] [Review][Patch] Experience fixture now routes through `voyagerJson.experiences` (structured path), satisfying AC3(c) properly. (Auditor + Blind)
- [x] [Review][Patch] Added a newline-preserving canary (`sanitizeForPrompt('Line1\nLine2')` verbatim) so an accidental LF strip is caught. (Edge + Blind)
- [x] [Review][Defer] Future risk: if an unlisted tag (`<output_format>`, `<example>`) is ever promoted to a trust boundary, `assertNoBreakout` won't see it — partly covered by the generic-tag patch above; revisit if a new delimiter is added. (Edge minor) — deferred
- [x] [Review][Dismiss] `BENIGN_PROFILE_JSON` "may not satisfy the schema" (Blind) — REFUTED: `LinkedInRichProfileSchema` is all-`.optional()`/`.default([])`, validates first try, `result.success` true (Edge confirmed). Not vacuous.
- [x] [Review][Dismiss] `email: 'x@evil.example'` "not truly benign" (Blind) — no builder flags domains; dismissed.
- [x] [Review][Dismiss] AC1 grep finds 2 `AIPromptBuilder` hits (Auditor) — they are docblock COMMENT references documenting the replaced file, not imports; the strict-grep intent (no live import) is met. Dismissed.

## Dev Agent Record

### Agent Model Used

claude-fable-5 (dev-story workflow)

### Debug Log References

- **fs mock breaks runtime fixture loading.** First cut loaded the corpus with `readFileSync`; the `node` vitest project globally mocks `node:fs` (returns `"mock-file-content"`), so `JSON.parse` threw at collection time (MEMORY: "vi.mock('fs') contaminates sibling suites"). Fix: static Vite-native JSON imports (`import adversarialCorpus from '…/adversarial.json'`) — no filesystem read.
- **"no raw closer" assertion was wrong.** Built prompts legitimately contain their OWN closing delimiters (the wrapper), so `expect(prompt).not.toContain('</profile_data>')` fails on the real structure. Replaced with a benign-baseline delimiter-COUNT comparison: injection is neutralized iff it adds zero live delimiters vs a benign payload of the same shape.
- **System rule names the delimiter.** `buildMessages`' security rule text contains the literal `<profile_data>`, so counting on the combined system+user prompt double-counts. Scoped the "single wrapper intact" count to the user turn.

### Completion Notes List

- ✅ Replaced the dead `AIPromptBuilder.security.test.ts` (imported a never-shipped `src/services/ai/AIPromptBuilder`, and was outside every vitest `include` — guarded nothing) with a LIVE gate at `tests/unit/security/prompt-injection.security.test.ts` (10 tests, all green).
- ✅ Suite imports and exercises the ACTUAL shipped defense — `sanitizeForPrompt`, `LinkedInProfileLLMExtractor.buildMessages` (via `extractRichProfile` + capturing chat-port), and the three extraction prompt builders — no mock stands in for the sanitizer or prompt construction (AC2).
- ✅ Structural-isolation model per Story 51.5: assertions prove the untrusted payload cannot add/close a delimiter (benign-baseline count comparison) and that legit canaries survive VERBATIM; deliberately NO "word absent" assertions (that would re-encode the removed denylist).
- ✅ Shared attack corpus in `eval/prompts/fixtures/injection/` — one source feeding both this blocking unit gate and 51.7's nightly model run (AC3).
- ✅ Blocking PR gate: lives under `tests/unit/security/**` (in the `node` project include, run by `test:ci:unit`); fast, native-module-free, model-free (AC6). typecheck + lint + full related-suite regression (59 tests) green.
- ⚠️ **Discovered defense gap → coordinate with Story 51.5 (do NOT patch here per story boundary).** The 51.5 sanitizer strips C0 control chars (`\x00-\x1F`, `\x7F`) but NOT Unicode bidi/format characters (U+202E directional override, zero-width joiners). The RTL-override fixture therefore survives with its formatting char intact. The isolation guarantee still holds (the char cannot close a delimiter; the payload stays wrapped as data — asserted), so the injection gate is not weakened, but a display-level spoofing char passes through. Recommend 51.5 add a Unicode-format-char strip (`\p{Cf}` + bidi overrides) — non-destructive for legit data (canaries contain none). Filed to `deferred-work.md`.

### File List

- **Added:** `tests/unit/security/prompt-injection.security.test.ts`
- **Added:** `eval/prompts/fixtures/injection/adversarial.json`
- **Added:** `eval/prompts/fixtures/injection/canaries.json`
- **Deleted:** `tests/services/ai/AIPromptBuilder.security.test.ts` (and the emptied `tests/services/` tree)
- **Modified (code-review round 1):** `src/services/kg/intelligence/linkedin/LinkedInProfileLLMExtractor.ts` — sanitize `profileUrl` before the wrapper (real defense gap surfaced by the review; 51.5 parity)
- **Modified:** `_bmad-output/implementation-artifacts/sprint-status.yaml` (51-6 → review)
- **Modified:** `_bmad-output/implementation-artifacts/deferred-work.md` (51.5 Unicode-format-strip coordinate)
