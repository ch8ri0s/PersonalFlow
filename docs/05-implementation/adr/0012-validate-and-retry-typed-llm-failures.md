# ADR-0012: Validate-and-retry with typed failures as the local-LLM output contract

**Status:** Accepted
**Date:** 2026-07-07
**PR:** #601

## Context

Epic 51's review found "inverted rigor": the strongest inference paths (Ollama/cloud via `NLQueryService.generateQueryPlan`) already validated LLM output and self-corrected, while the weakest path — the bundled Gemma-3-1B default that every fresh install runs — swallowed malformed model output and returned `success` with an empty array. A silent `[]` from entity extraction is indistinguishable from a genuinely empty document, so prompt-quality regressions and truncated generations were invisible to callers, tests, and the eval harness. Each service had also grown its own ad-hoc parse/validate/give-up shape.

## Decision

Local-LLM structured output goes through one generic helper, `validateAndRetry<TPrompt, T>` (`src/services/kg/transformers/helpers/validateAndRetry.ts`), a control-flow transplant of the proven `generateQueryPlan` loop:

- generate → parse → Zod `safeParse` → on failure, exactly **one retry** with the concrete `path: message` validation error injected into the correction prompt; correction turns ride as `[system, user, assistant(prev raw), user(error)]` to keep Gemma's turn alternation template-valid.
- Failure after the retry is a **typed `ServiceResult` failure** (e.g. `entity_extraction_validation_failed`) carrying both raw generations — never `success + []`. Genuine-empty and validation-failure are logged distinctly at the provider boundary.
- Infrastructure throws (pipeline init, OOM) propagate un-retried; the retry budget is reserved for output-shape failures.
- The validation gate is **structural only** (JSON shape). Stricter per-type schema acceptance runs for visibility but does not reject, because it would drop entities the shipped post-filter keeps (a recall regression the epic's AC forbids).
- Successful retries are logged at info level: the retry rate is the prompt-quality signal the eval ratchet (Story 51.7) consumes.

## Consequences

- Every current and future local-LLM structured-output call site (entity extraction, rich-profile enrichment, and anything Story 51.4+ adds) is expected to route through this helper rather than hand-rolling parse/give-up logic.
- Callers can now distinguish "the model produced nothing" from "the model produced garbage twice"; downstream UI and tests must handle the new typed failure codes instead of treating empty results as success.
- Measured effect: linkedin_text_field_accuracy rose 0.4583 → 0.625 on the committed eval baseline purely from the retry recovering first-attempt validation failures, with zero regressions elsewhere.
- The correction turn embeds raw first-attempt model output (untrusted content) in the prompt — flagged as in-scope for Story 51.5's sanitizer.
- Retries reuse the same `max_new_tokens` cap; output-length failures therefore retry into the same wall (deferred to 51.7).

## Alternatives considered

- **Silent-empty status quo** — rejected; it is the bug (a legacy test even asserted it and was rewritten).
- **Strict per-type schema rejection** — rejected for now; measured to drop valid entities the shipped filter retains, violating the no-recall-regression AC. It runs in observe-only mode instead.
- **Multiple retries** — rejected; the transplanted `generateQueryPlan` loop's single-retry budget was kept, since on a 1B model additional retries add latency without evidence of extra recovery.
