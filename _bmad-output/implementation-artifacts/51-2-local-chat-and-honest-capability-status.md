# Story 51.2: Local chat() and Honest Capability Status

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a privacy-conscious user without Ollama installed,
I want LinkedIn enrichment to work on the bundled local Gemma model,
so that the product's core AI feature functions in its default `local` mode instead of silently failing.

**Epic context:** Epic 51 ("Trustworthy Local AI"), ADR-E1 ordering **measure → change → harden → ratchet**. Story 51.1 delivered the **measure** harness + baseline. This is the first **change** story: it fixes the single most damaging bug the architecture review found (UU-1) — the core enrichment feature _cannot run in the default mode and reports that it can_. (Issues #565/#566; FR-AR9, FR-AR11.)

**Audience:** Backend / main process. Touches the AI provider layer and the `AIStatus` contract. A small renderer-facing type change (per-capability status) MAY ripple to the status IPC consumer — keep it additive/backward-compatible.

**The bug being fixed (verbatim from the review, UU-1):** `LinkedInProfileLLMExtractor.extractRichProfile` calls `chatPort.chat()`. The only real `chat()` is Ollama; `TransformersProvider.chat()` throws unconditionally (`TransformersProvider.ts:164-168`). In `mode='local'` the fallback chain is empty (`AIProviderManager.ts:335-341`), so every call fails with `llm_call_failed` — AFTER `getAIStatus().available` returned `true` (`AIProviderManager.ts:401`), because Transformers is "always available." The bundled Gemma-1B has a fully working generation path (`TextGenerationService`) that is simply not wired to `chat()`.

## Acceptance Criteria

1. **AC1 — `TransformersProvider.chat()` implemented on `TextGenerationService`.** Replace the unconditional throw (`TransformersProvider.ts:164-168`) with a real implementation that: (a) converts the `Message[]` (system/user/assistant roles) into the Gemma chat-template shape the pipeline expects, (b) delegates generation to the Gemma path already used by `TextGenerationService.generateText`, (c) supports `return_json` semantics so JSON-emitting callers (the rich-profile extractor) get the same balanced-JSON extraction `generateText` already provides. (FR-AR9)

2. **AC2 — Gemma chat templating, not naive concatenation.** System + user messages are rendered through the model's chat template (the `@huggingface/transformers` text-generation pipeline accepts a `messages` array and applies the Gemma-3-1b chat template — `TextGenerationService` already does exactly this at `generateText` with a single user message). The multi-message path must preserve role separation so a system "security rule" (added in 51.5) actually lands as a system turn.

3. **AC3 — Enrichment works in default `local` mode on the golden fixtures.** With `ai.mode='local'` and **no Ollama installed**, `IntelligenceServiceFacade.enrichLinkedInProfile` returns a schema-valid `LinkedInRichProfile` for the golden LinkedIn-text fixtures (not `provider_unavailable`, not `llm_call_failed`). Demonstrated by an integration test using the real local path (or a faithful pipeline stub).

4. **AC4 — Per-capability availability in `getAIStatus()`.** `getAIStatus()` reports availability per capability — at minimum `chat`, `generate`, `embed` — and NEVER reports a capability as available that the active provider cannot serve. The Transformers provider now reports `chat: true` (because AC1 makes it true), `generate: true`, `embed: true`; a provider lacking `chat` reports `chat: false`. (FR-AR11)

5. **AC5 — `AIStatus` type extended, not broken.** The `AIStatus` interface (`src/services/ai/types.ts:177-188`) gains a per-capability structure (e.g. `capabilities: { chat: boolean; generate: boolean; embed: boolean }`) additively. Existing `available` / `provider` / `degradedFeatures` fields keep working so the current status IPC consumer and any renderer reading them do not break. Update the transform/preload path only if a new field must cross IPC.

6. **AC6 — `supportsChatInterface()` stays truthful.** `AIProviderManager.supportsChatInterface()` (`:305-310`) already returns `typeof activeProvider.chat === 'function'` — since `chat` was always a function (it just threw), this was already `true`. Ensure the new per-capability status (AC4) reflects _actual serveability_, not merely method presence — i.e. availability means "will return output," not "method exists."

7. **AC7 — No cross-mode silent reroute.** The existing strict no-fallback behavior in `AIProviderManager.chat()` (`fallbackChain: this.config.mode ? [] : undefined`, `:339`) is preserved. `local` mode chat now succeeds ON the transformers provider; it must NOT silently reroute to Ollama/cloud. Errors still propagate as typed failures.

8. **AC8 — Baseline unaffected or improved.** Running `npm run eval:prompts` (51.1 harness) after this change shows the extraction/dedup/classification metrics have NOT regressed (this story doesn't touch those prompts, but it touches the shared generation path). Note the result in the PR. Rich-profile scoring is added later (51.7); this story just unblocks the `chat()` path it needs.

## Tasks / Subtasks

- [x] **Task 1 — Implement `TransformersProvider.chat()`** (AC: 1, 2)
  - [x] 1.1 In `src/services/ai/TransformersProvider.ts`, replace the throwing `chat()` (`:164-168`). Inject/reach the `TextGenerationService` (the provider currently holds a `TransformersService`; expose a chat-capable generation call through it — add a narrow method rather than reaching into privates).
  - [x] 1.2 Map `Message[]` → the pipeline `messages` array. `TextGenerationService.generateText` currently hardcodes a single `{role:'user'}` message (`text/TextGenerationService.ts:37`). Add a sibling method (e.g. `generateChat(messages, options)`) that accepts the full role array and applies the same sampling defaults + `return_json` JSON extraction. Do NOT duplicate the JSON-extraction logic — reuse `extractAndValidateJSON`.
  - [x] 1.3 Honor `return_json`: when the caller passes it, run the same balanced-JSON extraction path `generateText` uses so the rich-profile extractor's `extractJsonObject` still finds a clean object.
  - [x] 1.4 Keep graceful degradation: if the pipeline init fails, surface a typed error (so the enricher returns `llm_call_failed`/`provider_unavailable`), never a thrown-through-caller crash.

- [x] **Task 2 — Per-capability availability** (AC: 4, 5, 6)
  - [x] 2.1 Extend `AIStatus` in `src/services/ai/types.ts` with an additive `capabilities: { chat: boolean; generate: boolean; embed: boolean }`. Keep all existing fields.
  - [x] 2.2 In `AIProviderManager.getAIStatus()` (`:391-405`), compute per-capability availability from the active provider: `embed` = transformers embedding path healthy; `generate` = text pipeline healthy; `chat` = `typeof provider.chat === 'function' && provider serves chat`. For the transformers provider post-AC1, all three are true when the model is loadable.
  - [x] 2.3 Ensure availability = "can actually serve," not "method exists" (AC6). The pre-fix bug was exactly this false positive. Base `chat` availability on the same health signal `generate` uses (shared Gemma pipeline), not on `isAvailable()===true` alone.
  - [x] 2.4 Add a per-capability accessor if consumers need it (e.g. `getCapabilityStatus('chat')`), but keep it thin.

- [x] **Task 3 — Wire + verify the enrichment path** (AC: 3, 7)
  - [x] 3.1 Confirm `IntelligenceServiceFacade.enrichLinkedInProfile` (`:237-256`) → `LinkedInProfileEnricher` → `AIProviderManager.chat()` now resolves in `local` mode. The enricher gates on `getStatus().available` (`LinkedInProfileEnricher.ts:59-81`) — verify the per-capability status doesn't regress the gate (it should read `capabilities.chat` or keep using `available`; pick one and keep the gate honest).
  - [x] 3.2 Preserve strict no-reroute (AC7) — do not touch the `fallbackChain` logic in `AIProviderManager.chat()`.

- [x] **Task 4 — Tests** (AC: 3, 4, 8)
  - [x] 4.1 Unit: `TransformersProvider.chat()` maps multi-role messages and returns pipeline output; `return_json` yields a JSON-extracted string; pipeline-failure yields a typed error, not a throw. Mock the pipeline (native-module-free per testing rules — mock the pipeline manager).
  - [x] 4.2 Unit: `getAIStatus()` reports `capabilities.chat/generate/embed` correctly for transformers (all true when healthy) and for a provider without `chat` (chat false). Assert `available`/`provider`/`degradedFeatures` unchanged.
  - [x] 4.3 Integration: `enrichLinkedInProfile` in `mode='local'`, no Ollama → schema-valid rich profile on a golden LinkedIn-text fixture (reuse 51.1 fixtures). Faithful pipeline stub is acceptable if the real model can't run in the unit harness.
  - [x] 4.4 Run `npm run eval:prompts`; record no-regression in the PR (AC8).

### Review Findings

- [x] [Review][Patch] Empty-messages guard: `generateChat([])` now fails typed before the pipeline call; regression-tested [src/services/kg/transformers/text/TextGenerationService.ts]
- [x] [Review][Patch] `TransformersProvider.chat()` now throws a distinct "empty chat reply" diagnostic when the pipeline succeeds with no content; regression-tested [src/services/ai/TransformersProvider.ts]
- [x] [Review][Patch] Dev Agent Record corrected: eval comparison honestly described as "identical scores across an eval-condition change" (shim temp 0.1 → production 0.3; harness now measures production settings, 51.7 re-baselines under them); test count fixed to 15 (+17 was the branch-wide suite delta)
- [x] [Review][Patch] Micro-hardening applied: `operation` union type in `runChatGeneration`; eval provider's dead object-narrowing on `result.error` simplified
- [x] [Review][Defer] `TransformersProvider.isAvailable()` is unconditionally true (spec-protected in the "must NOT break" list), so `capabilities` cannot reflect a genuinely broken Gemma pipeline — a real health probe is a future-story concern (fits 51.3's validate/retry or a dedicated health story) — deferred, spec-constrained
- [x] [Review][Defer] `TransformersPipelineManager.getTextGenerationPipeline()` has a non-atomic lazy init (two concurrent first calls double-load the model) — pre-existing, untouched by this story; app usage is effectively serial and eval runs `-j 1` — deferred, pre-existing

## Dev Notes

### Previous Story Intelligence (Story 51.1)

- **The baseline exists now.** 51.1 created `eval/prompts/` with a promptfoo harness, 30–50 fixtures (extraction/dedup/classification/linkedin-text), and a committed `eval/prompts/baselines/baseline.json`. This story MUST run `npm run eval:prompts` and report the delta (AC8) — that is the ADR-E1 discipline 51.1 established.
- **Reuse 51.1's LinkedIn-text fixtures** for AC3's integration test rather than inventing new ones.
- **Provider route learning:** 51.1 determined whether `TransformersPipelineManager` runs headless in plain Node (its Open Question #1). Read 51.1's PR/Completion Notes for that answer — it tells you whether the AC3 integration test can drive the real model or must stub the pipeline.
- **Determinism caveat carries over:** the 1B q4 model is not bit-reproducible; AC3/AC8 assert schema-validity and metric non-regression within tolerance, never exact text.

### What must NOT break (existing behavior to preserve)

- `TransformersProvider` currently: `isAvailable()` always true (`:42-44`), embeddings via `generateEmbedding` (`:65-75`), `extractEntities` returns `[]` on error (`:80-98`), `analyzeForDuplication` with embedding fallback (`:103-124`), `downloadTextModel` (`:174-188`). Do NOT alter these — only `chat()` changes.
- `AIProviderManager` invariants: embeddings ALWAYS on transformers regardless of mode (`:242-255`), entity extraction + dedup ALWAYS local (`:266-300`). `chat()` is the only cross-mode-aware operation. Keep it that way.
- The `mode='ollama'` path (`OllamaProvider.chat`) must be untouched and still work.

### Gemma chat templating detail

`TextGenerationService.generateText` (`:37-46`) already passes `[{role:'user', content}]` to the pipeline and the `@huggingface/transformers` text-generation pipeline applies the Gemma-3-1b chat template internally. The multi-message chat method is the same call with the full role array — the pipeline handles the template. The risk is Gemma-3-1b's template handling of a `system` role; verify the template accepts `system` turns (some Gemma variants fold system into the first user turn). If it folds, that's acceptable as long as the security rule text survives into the prompt — 51.5 depends on the system content being present, not necessarily on a distinct system token.

### `AIStatus` contract change — keep it additive

`AIStatus` (`types.ts:177-188`) is returned to the frontend via the AI-status IPC handler. Adding `capabilities` is additive; existing consumers reading `available` keep working. If the new field must cross IPC, confirm the preload/transform passes it through (snake_case↔camelCase auto-transform per project rules) and update the contract-integrity snapshot in the SAME PR if a `kg:*` channel shape changes (MEMORY.md: "new channel = two tests red"). No NEW channel is expected here — only the payload shape of the existing status channel widens.

### Testing standards

- Unit tests native-module-free: import `better-sqlite3` as type-only, mock the pipeline manager; red→green must not require `npm run rebuild:node` (project testing rule).
- The AC3 integration test is the highest-value test — it proves UU-1 is dead. Make it drive the real enricher→manager→provider chain with the pipeline mocked to return a realistic Gemma JSON string.

### Naming conventions

- Backend method/field names camelCase (`generateChat`, `capabilities`); status booleans camelCase across IPC (auto-transformed).

### Project Structure Notes

Files to UPDATE:

- `src/services/ai/TransformersProvider.ts` — implement `chat()`.
- `src/services/kg/transformers/text/TextGenerationService.ts` — add a multi-message `generateChat` (reuse JSON extraction; do not duplicate).
- `src/services/ai/types.ts` — extend `AIStatus` with `capabilities`.
- `src/services/ai/AIProviderManager.ts` — populate per-capability status in `getAIStatus()`.
- Possibly the AI-status IPC handler / preload transform IF `capabilities` must cross to the renderer (verify; keep additive).

Files to CREATE:

- Unit + integration test files under `tests/` mirroring the touched services.

NO migrations, NO new IPC channel (only an additive payload field if needed).

### References

- Epic: `_bmad-output/planning-artifacts/epics/epic-51-trustworthy-local-ai.md` § "Story 51.2" (L408-422); FR-AR9 (L43), FR-AR11 (L45).
- Authoritative: `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` UU-1 (L29-30), §4.1 step 1 (L112), Appendix "Local chat() gap" (L246).
- Code: `src/services/ai/TransformersProvider.ts:164-168` (the throw), `src/services/ai/AIProviderManager.ts:305-342` (chat + supportsChatInterface), `:391-405` (getAIStatus), `src/services/ai/types.ts:177-188` (AIStatus), `src/services/kg/transformers/text/TextGenerationService.ts` (generation path), `src/services/kg/intelligence/linkedin/LinkedInProfileEnricher.ts` (enricher gate), `src/services/kg/IntelligenceServiceFacade.ts:237-256` (enrich facade).
- Previous story: `_bmad-output/implementation-artifacts/51-1-prompt-eval-harness-baseline-the-current-prompts.md`.
- `_bmad-output/project-context.md` — model ids, `@huggingface/transformers ^4.1.0`, IPC transform rules, "new channel = two tests red".

## Open Questions for Architect (resolve before merging the story PR)

1. **System-role handling in Gemma-3-1b's chat template.** Does the pipeline keep `system` as a distinct turn or fold it into the first user message? 51.5's security rule needs the system text to _survive_; confirm and document. (Not a blocker for 51.2's ACs, but 51.5 builds on it.)
2. **Capability granularity.** Is `{chat, generate, embed}` sufficient, or should dedup/classify be separate capabilities? Recommend keeping the three coarse capabilities (they map to the three real code paths) and letting features derive from them.
3. **Enricher gate signal.** Should `LinkedInProfileEnricher` gate on `capabilities.chat` specifically instead of the coarse `available`? More precise, but a one-line contract change on the enricher's `getStatus` port — decide before merge.

## Dev Agent Record

### Agent Model Used

Claude Fable 5 (claude-fable-5) — 2026-07-06

### Debug Log References

- **Open Question 1 resolved from the model itself**: read `chat_template` in `models/onnx-community/gemma-3-1b-it-ONNX/tokenizer_config.json` — Gemma-3 accepts a leading `system` message and FOLDS its content into the first user turn (`first_user_prefix = system content + '\n\n'`); the text survives verbatim (what 51.5 needs). The template then enforces strict user/assistant alternation and raises otherwise — so malformed role sequences surface as typed `ServiceResult` errors through `safeExecute` for free.
- GitNexus impact on `TransformersProvider.chat` / `getAIStatus`: LOW, 0 direct (interface-dispatched calls invisible to the graph; index also stale). Authoritative blast radius from a code sweep instead: status channel `kg:intelligence:ai:status` has an EMPTY validation schema and name-only contract tests → additive `capabilities` field breaks nothing; renderer consumers (`useAIStatus`, `AIStatusBanner`) read only existing fields; no existing test asserted the old throwing `chat()`.
- TDD: 4 RED test files written first (15 tests), confirmed failing via type/runtime errors, then implemented to GREEN.

### Completion Notes List

- **UU-1 fixed**: `TransformersProvider.chat()` now serves on the bundled Gemma path via a new facade delegate `TransformersFacade.generateChat` → `TextGenerationService.generateChat`. `generateText` became a single-message wrapper over the same `runChatGeneration` core — one pipeline call path, behavior-identical (JSON hint lands on the same, only, user turn), no duplicated JSON extraction (AC1).
- **Role separation preserved (AC2)**: the full `Message[]` reaches the pipeline; the Gemma chat template folds the system turn itself. No pre-flattening anywhere.
- **`return_json` (AC1c)**: honored at the `generateChat` level via the shared `extractAndValidateJSON`; the JSON instruction is appended to a CLONED last message (caller array never mutated).
- **Provider chat token budget**: 512 (`max_new_tokens`) — rich-profile JSON documents truncate into invalid JSON at the 200-token `generateText` default; documented at the call site.
- **Per-capability status (AC4/AC5/AC6)**: `AIStatus.capabilities {chat, generate, embed}` added additively; `generate`/`embed` track transformers health (privacy invariant — they always run locally), `chat` tracks the ACTIVE provider (method presence AND health). `getCapabilityStatus()` thin accessor added (Task 2.4). Facade's no-provider fallback literal updated. Renderer type mirrors (`kg-api-domains.d.ts`, `useAIStatus`) extended with OPTIONAL `capabilities` — additive on both IPC type surfaces (known dual-surface trap).
- **Honest enricher gate (Open Question 3 → resolved)**: the `IntelligenceServiceFacade` adapter now computes `available: status.available && status.capabilities.chat` — enrichment IS a chat call and coarse `available` was exactly UU-1's false positive. The enricher's narrow port is unchanged (no enricher/test churn).
- **AC7 preserved**: `fallbackChain` logic untouched; integration test asserts a local generation failure yields typed `llm_call_failed`, never a reroute.
- **Eval shim retired**: 51.1's eval `chatPort` (documented as "until Story 51.2") now calls the real `generateChat`, so the harness measures the shipped chat path.
- **Capability granularity (Open Question 2)**: kept the three coarse capabilities mapping to the three real code paths, per the story's own recommendation.
- Tests: 15 new (generateChat 5, provider chat 2, capabilities 5, local-mode enrichment integration 3); targeted regression `tests/unit/services/ai` + `tests/unit/services/kg/intelligence`: 481/481 green. Typecheck + lint green.
- **AC8 verified — zero eval regression**: post-change `npm run eval:prompts` returned scores identical to the committed baseline on all four metrics (extraction_f1 0.7333 / dedup_accuracy 0.6667 / classification_accuracy 0.25 / linkedin_text_field_accuracy 0.4583). NOTE (per code review): the shim retirement also changed the linkedin capability's eval conditions — the old shim pinned `temperature: 0.1`, while the real `generateChat` path runs the production default (0.3) — so this is "identical scores across an eval-condition change", not byte-equivalence. That is the intended direction (the harness now measures production settings); Story 51.7's nightly re-baseline runs under production settings and inherits the correct meaning.
- Full regression suite: 15,663/15,815 passed; the 61 failures are the SAME pre-existing dev set verified during 51.1 (identical files + counts: IntelligenceServiceFacade 40, Gmail token-lifecycle 8, suggestion-approval-e2e 5, recursive-cte-benchmark 4, suggestion-approval-relationships 4). Zero new failures; all 15 new tests green (the suite grew +17 on this branch including 51.1's smoke additions).

### File List

Modified:

- `src/services/kg/transformers/text/TextGenerationService.ts` (generateChat; generateText delegates to shared core; message-cloning JSON enhancement)
- `src/services/kg/transformers/TransformersFacade.ts` (generateChat delegate)
- `src/services/ai/TransformersProvider.ts` (real chat() — UU-1 fix)
- `src/services/ai/types.ts` (AICapabilities; AIStatus.capabilities additive)
- `src/services/ai/AIProviderManager.ts` (getCapabilities, getCapabilityStatus, getAIStatus populates capabilities)
- `src/services/kg/IntelligenceServiceFacade.ts` (enricher gate on capabilities.chat; degraded-default literal)
- `src/renderer/src/types/kg-api-domains.d.ts` (optional capabilities on renderer AIStatus)
- `src/renderer/src/hooks/ai/useAIStatus.ts` (optional capabilities on local AIStatus mirror)
- `eval/prompts/providers/localModelProvider.ts` (eval chatPort → real generateChat)
- `eslint-suppressions.json` (pruned: 3 stale pre-existing entries + 3 `prefer-readonly` entries made obsolete by applying the autofixes to the three touched services — `.lintstagedrc.cjs` lints without `--pass-on-unpruned-suppressions`, and its `--fix` fixes suppressed autofixable violations, stranding their suppressions)
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (story status)

New:

- `tests/unit/services/ai/TransformersService.generateChat.test.ts`
- `tests/unit/services/ai/TransformersProvider.chat.test.ts`
- `tests/unit/services/ai/AIProviderManager.capabilities.test.ts`
- `tests/unit/services/kg/intelligence/linkedin/enrichLinkedInProfile.localMode.test.ts`

## Change Log

- 2026-07-06 — Story 51.2 implemented: local `chat()` on the bundled Gemma model (UU-1 fix), per-capability `AIStatus.capabilities`, honest chat-gated enrichment, eval shim retired for the real chat path. 15 new tests; AC8 eval delta recorded below.
