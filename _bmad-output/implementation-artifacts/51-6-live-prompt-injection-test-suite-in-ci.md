# Story 51.6: Live Prompt-Injection Test Suite in CI

Status: ready-for-dev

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

- [ ] **Task 1 — Delete the dead suite** (AC: 1)
  - [ ] 1.1 Remove `tests/services/ai/AIPromptBuilder.security.test.ts`. Confirm no other file references `src/services/ai/AIPromptBuilder` (grep). If any production code path referenced a builder that never existed, note it (it's dead too).

- [ ] **Task 2 — Adversarial fixtures** (AC: 3, 5)
  - [ ] 2.1 Create adversarial fixtures (reuse the 51.1 set if present; extend to ≥5 profile-shaped cases). Store alongside the 51.1 harness fixtures (neutral location) OR in a `tests/fixtures/injection/` dir if they're unit-only — prefer sharing with 51.1 so 51.7's nightly model run and this unit gate use the SAME attack corpus.
  - [ ] 2.2 Include the legit-data canaries (AC5) as a separate "must survive" fixture set.
  - [ ] 2.3 Cover: headline injection, about injection, experience injection, delimiter-escape (`</profile_data>`, nested fake `<system_instructions>`), unicode (RTL override, zero-width, homoglyph).

- [ ] **Task 3 — Rewrite the suite against live code** (AC: 2, 4, 5)
  - [ ] 3.1 New suite calls `sanitizeForPrompt` directly on each adversarial string and asserts: delimiter closers escaped; control/RTL chars stripped; legit data verbatim (AC5).
  - [ ] 3.2 New suite calls `LinkedInProfileLLMExtractor.buildMessages` (through a public seam — if `buildMessages` is private, drive it via `extractRichProfile` with a chat-port mock that returns a benign valid profile, and assert on the messages the mock received; or export a testable prompt-builder). Assert the injected instruction is inside `<profile_data>` as escaped data and the system rule is present.
  - [ ] 3.3 New suite drives the three extraction prompt builders similarly (mock `TextGenerationService.generateText`, capture the prompt argument, assert injection is wrapped/escaped, legit data intact).
  - [ ] 3.4 Assertion style: for each attack, assert the injected VALUE does not appear as an unescaped top-level instruction and the wrapper cannot be closed. Avoid brittle full-string equality — assert structural properties (value is within delimiters, closers escaped).

- [ ] **Task 4 — CI gating** (AC: 6, 7)
  - [ ] 4.1 Ensure the suite is picked up by the default vitest run (blocking PR path). Check `vitest` project includes — a new file under `tests/services/ai/` or `tests/unit/` should be included; if a named-project include pattern is needed (MEMORY.md: "Vitest named-project includes"), add it.
  - [ ] 4.2 Confirm it runs in `.github/workflows/optimized-unified-ci-cd.yml` PR job (via `test`/`test:ci:full`), NOT only nightly. It must be fast + native-module-free so it doesn't need `rebuild:node`.
  - [ ] 4.3 Doc-block per AC7.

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

- Epic: `_bmad-output/planning-artifacts/epics.md` § "Story 51.6" (L465-476); FR-AR13 (L50), NFR-AR2 (L124).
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

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
