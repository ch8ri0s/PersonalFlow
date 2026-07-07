# Deferred Work

## Deferred from: code review of 44-2-profile-url-display-and-search-fallback (2026-05-12)

- ✅ **HIGH — `kg:change` broadcast after entity update (was P1)** — **RESOLVED 2026-05-13** in the kg:change-broadcast follow-up PR. `entityHandlers.ts` now emits `kg:change` on `kg:entity:create`, `:update`, and `:delete` via the new shared `broadcastKgChange()` helper at `src/electron/handlers/utils/kgChangeBroadcast.ts`. Two pre-existing call sites (`mergeHandlers.ts`, `linkedinTabHandlers.ts`) refactored to use the same helper — the latter also fixed a latent typo (`action: 'updated'` was a no-op; renderer expects `operation`). Story 44.2's Save URL flow now inherits live-refresh automatically.
- ✅ **HIGH — AC6/AC7 observation write (was P10)** — **RESOLVED 2026-05-13** in the auto-observation follow-up PR. `kg:entity:update` now accepts an optional `observation: {type, category?, content, source, properties?}` payload; `entityHandlers.ts` writes via a shared `ObservationRepository` injected from `registerHandlers.ts`, then emits `kg:change` (write-before-broadcast preserves cache coherence). Failure is caught + logged at warn so the entity update return is never blocked. `saveLinkedInUrlToContact` now sends the spec-mandated observation (`linkedin_url_linked` / `linkedin_tab_save_<ISO ts>`); same call also fixed a latent silent bug (`properties:` → `data:`) that had been blocking every Save URL request since Story 44.2.
- **LOW — `saveLinkedInUrlToContact` ignores `result.data` partial-failure shape** — Typing improvement; backend currently returns `{success: true, data: ...}` without nested warnings. Track if entity-update response shape evolves.
- **LOW — AC3 multi-employment `valid_from` tiebreak** — Resolver delegates to `ContactHydrationService.getContactRelations`, which already selects from rows in a specific order. Explicit tiebreak is a hydration-service concern, not 44.2's. Track if multiple `is_current` employments become common.

## Deferred from: code review of 51-1-prompt-eval-harness-baseline-the-current-prompts (2026-07-06)

- **LOW — eval scorers/runner `.mjs` files outside type-aware ESLint scope** — `tsconfig.eslint.json` gained `eval/**/*.ts` (covers the provider), but the four scorers, `testcases.mjs`, and `run-eval.mjs` are `.mjs` and the flat config lints no `.mjs` anywhere in the repo. Consistent with existing convention; the PR-path smoke test covers scorer behavior. Revisit if a repo-wide `.mjs` lint block is ever added.

## Deferred from: code review of 51-2-local-chat-and-honest-capability-status (2026-07-06)

- **MED — `TransformersProvider.isAvailable()` always-true blinds `capabilities` to a broken pipeline** — Story 51.2's "must NOT break" list protects the always-true `isAvailable()`, so `capabilities.chat/generate/embed` report true even when the Gemma pipeline cannot load; failures surface at call time as `llm_call_failed` instead of at the gate as `provider_unavailable`. Candidate: a cheap health probe (pipeline init flag or model-cache presence) feeding `getCapabilities()` — fits Story 51.3 (validate/retry) or a dedicated follow-up.
- **LOW — non-atomic lazy init in `TransformersPipelineManager.getTextGenerationPipeline()`** — two concurrent first callers both trigger model load (double memory, second write wins). Pre-existing before 51.2; in-app usage is serial and the eval harness runs `-j 1`. Fix shape: memoize the init promise, not the pipeline instance.

## Deferred from: code review of 51-3-validate-and-retry-on-local-llm-outputs (2026-07-07)

- **MED — correction turn re-quotes untrusted model output (51.5 scope)** — `buildCorrectionMessages` places `truncate(firstAttemptRaw, 2000)` in an assistant turn; when the model's first attempt echoed profile text, injection-ish content re-enters the prompt outside the user-content boundary. Story 51.5's sanitizer must treat the correction turn as untrusted-content-carrying (code comment added at the call site).
- **LOW — retry can't fix output-length-driven failures** — the rich-profile retry re-runs at the same 512-token chat cap; a first attempt that failed because the JSON exceeded the budget fails identically on retry. Consider a raised-cap retry or truncation detection when 51.7's rich-profile fixtures make this measurable.

## Deferred from: code review of 51-4-dedup-prompt-json-contract-with-few-shot-exemplars (2026-07-07)

- **LOW — first-JSON extraction could parse an echoed exemplar as the verdict** — `return_json` extraction takes the FIRST balanced JSON object from the model output; a model that reproduces a few-shot exemplar before its own answer would have the exemplar's verdict accepted as valid. Unobserved across 5×12 eval generations; candidate fix (opt-in "last JSON object" extraction) belongs with 51.7's parse-strategy/coverage work.
- **MED — hard non-duplicate fixture coverage** — the measured evidence-hallucination failure mode (model inventing matching emails on hard non-dup pairs) wants more hard-pair fixtures than the current 12; expanding mid-51.4 would have re-opened the settled AC7 number. Story 51.7's coverage-expansion mandate owns this — add hard non-dups (same-first-name, Sr./Jr., similar-company pairs) and re-derive the dedup floor there.
