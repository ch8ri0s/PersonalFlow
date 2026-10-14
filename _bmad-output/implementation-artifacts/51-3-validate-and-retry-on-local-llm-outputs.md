# Story 51.3: Validate-and-Retry on Local LLM Outputs

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user of local AI extraction,
I want malformed model output corrected automatically once,
so that small-model flakiness surfaces as a corrected result or a clear error — never a silent empty `[]`.

**Epic context:** Epic 51 ("Trustworthy Local AI"), ADR-E1 **measure → change → harden → ratchet**. This is a **change** story that inverts the review's "inverted rigor" finding (§Executive summary, theme 3): the most capable model path (Ollama/cloud) gets Zod-validated structured output + retries, while the least capable default (Gemma-1B q4) gets regex JSON scraping, no schema, no retry. This story copies the ONE self-correcting loop in the codebase (`NLQueryService.ts:141-151`) to the local extraction path. (Issue #566; FR-AR10.)

**Audience:** Backend / main process. Touches the local extraction services and the rich-profile extractor. No renderer, no IPC, no DB.

## Acceptance Criteria

1. **AC1 — One validate-and-retry on schema failure.** When a local extraction call's output fails `LinkedInRichProfileSchema.safeParse` (rich profile) or the entity-extraction schema (free-text extraction), **exactly one** retry runs, with the Zod validation error injected into the prompt. Mirror `NLQueryService.generateQueryPlan` (`NLQueryService.ts:122-162`): first attempt → on validation failure, extract a human-readable error → second attempt with `buildRetryPrompt(question, validationError)`-style error context. (FR-AR10)

2. **AC2 — Second failure returns a typed error, never a silent `[]`.** If the retry also fails validation, the call returns a **typed failure** (`RichProfileFailure` for the rich path — already `schema_validation_failed`; a comparable typed result for entity extraction) — NOT an empty array masquerading as "no entities found." Today `EntityExtractionService.extractEntitiesWithLLM` returns `[]` on parse failure (`:111-118`) and `TransformersProvider.extractEntities` returns `[]` on error (`:89-92`) — those silent-empty paths must be distinguishable from a genuine zero-entity result at the call boundary.

3. **AC3 — Retry prompt carries the actual validation error.** The retry prompt includes the specific Zod issues (path + message, joined — the `NLQueryService.extractValidationError` pattern at `:167-179`) so the 1B model gets a concrete correction signal ("`experiences.0.company: Required`"), not a generic "try again."

4. **AC4 — Extraction `max_new_tokens` raised so multi-entity fixtures stop truncating mid-JSON.** Raise `EntityExtractionService`'s `max_new_tokens` from **300** (`EntityExtractionService.ts:87`) to a value that lets multi-entity inputs complete their JSON array. The review (§4.2C) attributes empty results on multi-entity inputs to mid-JSON truncation → parse fail → `[]`. Choose the new cap deliberately (documented rationale, not a magic number) and verify against a multi-entity golden fixture.

5. **AC5 — No new silent-degradation paths.** The retry itself must not introduce a swallow-and-empty path. A retry that throws (pipeline error) surfaces as a typed error, not `[]`. The existing `safeExecute` wrapper stays, but its "graceful" empty return is replaced (for validation failures) with a typed failure the caller can branch on.

6. **AC6 — Baseline delta reported.** Run `npm run eval:prompts` (51.1 harness). Extraction F1 on multi-entity + accented fixtures should improve (from the token bump + retry). Report the before/after in the PR (ADR-E1 discipline). No metric may regress.

7. **AC7 — Rich-profile path uses the same retry.** `LinkedInProfileLLMExtractor.extractRichProfile` (`:65-116`) — which already returns typed `schema_validation_failed` — gains the single retry with injected error BEFORE returning that failure. It currently fails on first `safeParse` miss (`:105-113`); insert one retry attempt in between.

## Tasks / Subtasks

- [x] **Task 1 — Extract a reusable validate-and-retry helper** (AC: 1, 3)
  - [x] 1.1 Study the reference loop: `src/services/kg/intelligence/NLQueryService.ts:122-179` (`generateQueryPlan` first-attempt → `extractValidationError` → retry with `buildRetryPrompt`). This is the ONLY self-correcting loop in the repo — replicate its shape, don't reinvent.
  - [x] 1.2 Create a small generic helper (e.g. `src/services/kg/transformers/helpers/validateAndRetry.ts`) parameterized by: a `generate(prompt)` fn, a Zod schema, and a `buildRetryPrompt(originalPrompt, zodErrorSummary)` fn. It runs generate → safeParse → on failure, one retry with the error summary → returns `{ ok, data } | { ok:false, error, raw }`. Keep it pure/testable (no DB, no native).
  - [x] 1.3 Zod-error summarization mirrors `extractValidationError` (`:167-179`): `issues.map(i => \`${i.path.join('.')}: ${i.message}\`).join('; ')`.

- [x] **Task 2 — Apply to rich-profile extraction** (AC: 1, 2, 3, 7)
  - [x] 2.1 In `LinkedInProfileLLMExtractor.extractRichProfile` (`:65-116`), between the first `safeParse` (`:105`) and the `schema_validation_failed` return (`:106-113`), run one retry: re-call `chatPort.chat` with the messages augmented by the Zod error (append an assistant-corrective user turn or a rewritten user message carrying the error). Only if the retry ALSO fails do we return `schema_validation_failed` (now with both raw outputs retained for debugging).
  - [x] 2.2 Reuse `buildMessages` for the first attempt; for the retry, add a focused correction message that names the failing keys. Keep the untrusted-content isolation intact (51.5 hardens it further — don't undo it here).

- [x] **Task 3 — Apply to entity extraction + raise token cap** (AC: 1, 2, 4, 5)
  - [x] 3.1 In `EntityExtractionService.extractEntitiesWithLLM` (`:50-128`), validate the parsed array against the entity-extraction schema (`EntityExtractionResultSchema` / `EntitySchema` from `src/services/kg/validators/StructuredOutputSchemas.ts`) instead of the ad-hoc `.filter()` shape check (`:100-110`). On schema failure, run one retry with the Zod error. _(Two-tier semantics — see Dev Agent Record OQ1 resolution.)_
  - [x] 3.2 Change the silent `[]` returns (`:111-118` catch, and the shape-mismatch `[]`) so a validation failure after retry returns a TYPED failure the caller distinguishes from a real empty extraction (AC2). Update `TransformersProvider.extractEntities` (`:80-98`) and its callers to propagate the distinction (a genuine empty result vs. a validation failure) — at minimum log the difference and do not conflate them.
  - [x] 3.3 Raise `max_new_tokens` from 300 (`:87`) to a documented larger value (e.g. sized to the max fixture entity count × per-entity token estimate). Verify a multi-entity golden fixture no longer truncates mid-array.
  - [x] 3.4 Keep `safeExecute` for infra errors, but ensure validation-failure-after-retry is a typed outcome, not swallowed to `[]` (AC5).

- [x] **Task 4 — Tests** (AC: 1, 2, 3, 4, 6, 7)
  - [x] 4.1 Unit (helper): first attempt valid → returns data, no retry. First invalid + retry valid → returns retried data, `generate` called twice. Both invalid → typed error with both raws. Assert the retry prompt CONTAINS the Zod error summary.
  - [x] 4.2 Unit (rich profile): mock `chatPort.chat` to return malformed-then-valid JSON → success after one retry; malformed-twice → `schema_validation_failed` with `raw`. Assert exactly ONE retry (chat called twice max).
  - [x] 4.3 Unit (entity extraction): malformed-then-valid → entities; malformed-twice → typed failure NOT `[]`; genuine empty extraction (valid empty array) → distinguishable from failure.
  - [x] 4.4 Token-cap regression: a multi-entity fixture that previously truncated now parses fully (drive via a pipeline stub returning a long array; assert the request used the raised `max_new_tokens`).
  - [x] 4.5 Run `npm run eval:prompts`; record extraction-F1 before/after (AC6).

### Review Findings

- [x] [Review][Patch] `AttemptOutcome` converted to a discriminated union — internal `as T` casts removed; a literal `"undefined"` in the combined error is now impossible by construction [src/services/kg/transformers/helpers/validateAndRetry.ts]
- [x] [Review][Patch] `summarizeZodIssues` labels root-level issues `(root)` — regression-tested (no bare double-colon) [src/services/kg/transformers/helpers/validateAndRetry.ts]
- [x] [Review][Patch] Successful retries now logged at info in both call sites — retry rate observable for 51.7 [LinkedInProfileLLMExtractor.ts + EntityExtractionService.ts]
- [x] [Review][Patch] Asymmetry documented in place (entity retry omits `firstAttemptRaw` deliberately — flat array contract, no correction value in quoting garbage); correction turn flagged as untrusted-content-carrying for 51.5's sanitizer scope [EntityExtractionService.ts + LinkedInProfileLLMExtractor.ts]
- [x] [Review][Patch] Test gaps closed: Zod-path failure asserts `0.name` reaches the retry prompt (AC3); truncated-mid-array-then-complete recovery simulates the 300-cap failure mode (AC4); empty-string generation covered at the helper. Suite 18 → 23 story tests
- [x] [Review][Defer] Untrusted first-attempt output re-enters the retry as an assistant turn (`truncate(firstAttemptRaw, 2000)`) — if the model echoed profile text, injection-ish content rides outside the user-content boundary; assigned to Story 51.5's sanitizer scope (now flagged in code) — deferred, owned by 51.5
- [x] [Review][Defer] A retry cannot fix output-length-driven failures (rich-profile retry re-runs at the same 512-token cap) — no mechanism distinguishes truncation-caused from content-caused validation failures; revisit when 51.7's rich-profile fixtures can measure it — deferred

## Dev Notes

### Previous Story Intelligence (Stories 51.1, 51.2)

- **51.1** gave you the harness + committed baseline; AC6 here reports the delta against it. Reuse the multi-entity and accented fixtures 51.1 created for the AC4 truncation check and AC6 measurement.
- **51.2** wired `TransformersProvider.chat()` and added `return_json` support to the chat path. That is a HARD PREREQUISITE for the rich-profile retry (Task 2) — the retry re-calls `chatPort.chat`, which only works because 51.2 implemented it. Read 51.2's Completion Notes for how `generateChat`/`return_json` behave and whether the Gemma template keeps a system turn (relevant to where you inject the retry correction).
- **51.2 determinism caveat** persists: assert schema-validity and retry COUNT, never exact model text. Tests mock the pipeline/chat port.
- Do NOT touch the per-capability `getAIStatus` work from 51.2 — this story is orthogonal.

### The reference retry loop (copy this shape)

`NLQueryService.generateQueryPlan` (`:122-162`) is the gold standard already in the codebase:

```
firstResult = generateText({ output: Output.object({schema}), prompt: buildUserPrompt(q) })
if (firstResult.output) return firstResult.output          // valid
validationError = extractValidationError(firstResult)       // path: message; ...
retryResult = generateText({ ..., prompt: buildRetryPrompt(q, validationError) })
if (retryResult.output) return retryResult.output
throw new Error(`... failed after retry: ${extractValidationError(retryResult)}`)  // typed at call site
```

Note it uses the AI-SDK `Output.object` (Ollama/cloud path). The LOCAL path uses `TextGenerationService`/`chat()` + manual `safeParse`, so you replicate the _control flow_, not the SDK call. The manual safeParse + error-summary + one retry is the transplant.

### Why "typed error, never silent []" matters (AC2)

The review's core theme is "artifacts that lie." A silent `[]` from a validation failure is indistinguishable from "this text genuinely has no entities" — the caller can't tell a broken model from an empty input. Downstream, that means a failed extraction looks like a successful no-op, and the user never learns their capture produced nothing. The typed failure makes the failure _visible_ to the caller (which can log, retry later, or surface a diagnostic).

### Schema choice for entity extraction

`StructuredOutputSchemas.ts` has `EntitySchema` (discriminated union Contact/Company/Email/Phone/Meeting/Tag) and `EntityExtractionResultSchema` ({ entities, relationships?, metadata? }). The current service emits a bare JSON array of `{type, name, properties}`. Decide: validate each element against `EntitySchema`, or wrap in `EntityExtractionResultSchema`. Prefer per-element `EntitySchema.safeParse` filtering with a retry when ALL elements fail or the array won't parse — but do not silently drop the whole result when only one element is malformed (partial validity is a real signal). Document the chosen semantics.

### What must NOT change

- The `<system_instructions>`/`<user_content>` boundary structure in `EntityExtractionService` (the review calls it "the good delimiter structure you already have" §4.2C) — keep it. 51.5 hardens sanitization; this story only adds retry + token cap.
- `SenderClassificationService` already has a fallback (`business_contact, confidence:0`) and is out of scope for the retry (classification is a bounded enum, not free JSON) — leave it unless a fixture shows it needs the same treatment; if so, note it, don't gold-plate.
- The `sanitizeForPrompt` call sites — untouched here (51.5 owns the sanitizer rewrite).

### Testing standards

- Native-module-free unit tests; mock the pipeline / chat port. Retry COUNT assertions (called exactly twice) are the crux — pin them.
- Coverage-on-new-code gate applies (ADR-014, NFR-AR7). The Stryker dedup-domain mutation baseline (49.84%, break=45) is not in this file's scope, but don't add code that a mutation would silently survive — assert the retry actually re-prompts with the error text.

### Naming conventions

- Helper + methods camelCase; typed-failure codes mirror the existing `RichProfileFailure` string-literal-union style (`schema_validation_failed`, etc.).

### Project Structure Notes

Files to CREATE:

- `src/services/kg/transformers/helpers/validateAndRetry.ts` (generic single-retry helper).
- Unit test files under `tests/` for the helper + both extraction paths.

Files to UPDATE:

- `src/services/kg/intelligence/linkedin/LinkedInProfileLLMExtractor.ts` — insert one retry before `schema_validation_failed`.
- `src/services/kg/transformers/extraction/EntityExtractionService.ts` — schema-validate + retry + raise `max_new_tokens`; replace silent `[]`.
- Possibly `src/services/ai/TransformersProvider.ts` (`extractEntities` `:80-98`) + its callers — propagate the empty-vs-failure distinction (AC2).

NO migrations, NO IPC, NO renderer.

### References

- Epic: `_bmad-output/planning-artifacts/epics/epic-51-trustworthy-local-ai.md` § "Story 51.3" (L424-436); FR-AR10 (L44).
- Authoritative: `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` §Executive-summary theme 3 "inverted rigor" (L21), §4.1 step 3 (L114), §4.2C (L187).
- Reference retry loop: `src/services/kg/intelligence/NLQueryService.ts:122-179`.
- Code to change: `src/services/kg/intelligence/linkedin/LinkedInProfileLLMExtractor.ts:65-116`; `src/services/kg/transformers/extraction/EntityExtractionService.ts:50-128` (token cap at :87, silent `[]` at :111-118); `src/services/ai/TransformersProvider.ts:80-98`.
- Schemas: `src/services/kg/validators/StructuredOutputSchemas.ts` (`EntitySchema`, `EntityExtractionResultSchema`); `src/services/kg/intelligence/linkedin/linkedInProfileSchema.ts` (`LinkedInRichProfileSchema`).
- Previous stories: `_bmad-output/implementation-artifacts/51-1-*.md`, `51-2-*.md`.

## Open Questions for Architect (resolve before merging the story PR)

1. **Entity-extraction schema granularity.** Per-element `EntitySchema` filtering vs. whole-result `EntityExtractionResultSchema`? And: does one malformed element trigger a full retry, or only a fully-unparseable array? Pick and document (affects when the single retry fires).
2. **New `max_new_tokens` value.** What cap balances truncation-avoidance against 1B-model latency? Size it from the largest golden fixture; document the number and its derivation (not a magic constant).
3. **Empty-vs-failure at the `TransformersProvider.extractEntities` boundary.** That method's signature returns `Entity[]`. Distinguishing failure from empty may need a signature/return-shape change or an out-of-band signal. Decide the minimal change that doesn't ripple across every caller (some callers legitimately treat `[]` as "nothing found").

## Dev Agent Record

### Agent Model Used

Claude Fable 5 (claude-fable-5) — 2026-07-07

### Debug Log References

- Blast-radius sweep before coding: caller chain is `TransformersProvider.extractEntities` → `AIProviderManager.extractEntities` → intelligence `EntityExtractionService.extractLLMEntities` (treats `[]` as "skip LLM entities", merges HTML + regex paths) → facade → IPC. With the OQ3 minimal resolution, an extraction failure degrades to regex-only extraction exactly as today — but visibly (warn log), never conflated.
- Exactly ONE legacy test asserted the silent-`[]` bug (`TransformersService.test.ts` "should handle malformed JSON from LLM" — `success:true, data:[]`); rewritten to assert the new typed failure + retry count. No other test depended on the old semantics (verified by running the full intelligence + kg suites).
- Zod detail: acceptance schema uses `.catchall(z.unknown())` so extra model-emitted keys (`confidence`, `source`) survive validation — plain `z.object` would silently strip them and change the data `convertToEntityFormat` sees.

### Completion Notes List

- **Helper (Task 1)**: `validateAndRetry<TPrompt, T>` in `src/services/kg/transformers/helpers/validateAndRetry.ts` — pure, dependency-free, generic over the prompt type so one loop serves string prompts (entity extraction) and `Message[]` (rich profile). Control-flow transplant of `NLQueryService.generateQueryPlan`; `summarizeZodIssues` mirrors `extractValidationError` (`path: message; …`). Infra throws from `generate` propagate WITHOUT retry (AC5) — the retry corrects malformed output, it never masks pipeline failures. `buildRetryPrompt` receives a third arg (`firstAttemptRaw`) beyond the story sketch so the rich-profile correction can quote the model's previous output.
- **Rich profile (Task 2, AC7)**: retry correction rides as `assistant(previous raw, truncated 2000)` + `user(concrete error)` turns appended to the ORIGINAL messages — `[system, user, assistant, user]` keeps Gemma's strict alternation valid and leaves the untrusted-content isolation untouched for 51.5. Failure codes (`no_json_in_response` / `invalid_json` / `schema_validation_failed`) preserved by re-classifying the final raw; `RichProfileResult` gains additive `rawFirstAttempt` so BOTH raws are retained (2.1). Retry fires on all three parse/validation stages (documented) — a no-JSON first reply is as retryable as a schema miss.
- **Entity extraction (Task 3) — OQ1 resolved with two-tier semantics**: the retry/acceptance gate is a structural array schema (`{type, name, properties}` + catchall — the shipped ad-hoc filter's shape, now as Zod so failures produce concrete retry signals); the strict per-type `EntitySchema` runs per element for VISIBILITY ONLY (schema-degraded count logged at warn, elements kept). Rationale: `EntitySchema`'s union covers 6 of 10 allowed types and its `.strict()` property lists would drop entities the shipped filter accepts — regressing recall and violating AC6's no-regression bound. Documented in the schema's docstring.
- **OQ2 resolved — token cap 300 → 768**: derived from the largest golden fixtures (4 entities × ≈150 tokens/entity at Gemma verbosity ≈ 600) + ~25% headroom; docstring carries the derivation. Regression-tested (pipeline stub asserts the cap).
- **OQ3 resolved minimally**: `extractEntitiesWithLLM` now returns a typed `ServiceResult` failure (`entity_extraction_validation_failed: …`) after a failed retry — never `success + []`. `TransformersProvider.extractEntities` keeps its `Entity[]` signature (several callers legitimately treat `[]` as "nothing found") but logs the failure at warn, explicitly NOT conflated with a genuine empty. Full propagation of a typed result through `AIProviderManager` → intelligence layer is deferred (signature ripple across every caller; the story allows "at minimum log the difference").
- **AC5**: generation-infra failures inside extraction now also surface as typed failures (generate throws → `safeExecute` → `success:false`) instead of the old `success + []`.
- Out of scope honored: `SenderClassificationService` untouched (bounded enum, has its own fallback); `sanitizeForPrompt` call sites untouched (51.5); `<system_instructions>`/`<user_content>` boundary structure preserved verbatim.
- Tests: 7 (helper) + 5 (rich-profile retry) + 6 (entity extraction retry/cap) new; 1 legacy test rewritten (it asserted the bug). Suites: linkedin intelligence 27/27, ai+kg extraction suites 376/376. Typecheck + lint green.
- **AC6 verified — eval delta vs the committed baseline**: extraction_f1 0.7333 → 0.7333 (held), dedup_accuracy 0.6667 → 0.6667, classification_accuracy 0.25 → 0.25, linkedin_text_field_accuracy 0.4583 → **0.625 (+0.167)** — the rich-profile retry recovered fixtures that previously failed first-attempt validation. No metric regressed. Honest note: extraction F1 did not improve — the golden fixtures' remaining misses are prompt-quality (wrong/missed entities), not 300-token truncation; that gap belongs to 51.4's few-shot work and 51.7's coverage expansion.

### File List

New:

- `src/services/kg/transformers/helpers/validateAndRetry.ts`
- `tests/unit/services/kg/transformers/helpers/validateAndRetry.test.ts`
- `tests/unit/services/ai/TransformersService.extractEntitiesRetry.test.ts`

Modified:

- `src/services/kg/intelligence/linkedin/LinkedInProfileLLMExtractor.ts` (retry via helper; `rawFirstAttempt`; parse/classify/correction helpers)
- `src/services/kg/transformers/extraction/EntityExtractionService.ts` (schema gate + retry + typed failure; token cap 768 with derivation; EntitySchema visibility logging)
- `src/services/ai/TransformersProvider.ts` (extractEntities logs failure-vs-empty distinction)
- `tests/unit/services/kg/intelligence/linkedin/LinkedInProfileLLMExtractor.test.ts` (5 retry tests)
- `tests/unit/services/kg/TransformersService.test.ts` (legacy silent-[] test rewritten to assert typed failure)
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (story status)

## Change Log

- 2026-07-07 — Story 51.3 implemented: single validate-and-retry with injected Zod/parse errors on both local extraction paths (generic `validateAndRetry` helper transplanted from NLQueryService); silent-`[]` replaced by typed failures; extraction `max_new_tokens` 300 → 768 (documented derivation). AC6 eval delta recorded below.
