---
title: 'Story 91.1: One generation port with a pinned model'
type: 'refactor'
created: '2026-12-08'
status: 'done'
baseline_commit: '1ab080610917d0cfc5b14e3e22ccc7369e991858'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/architecture.md'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-91-context.md'
final_revision: '3e88b84627bd8d8cedc48b8d6df20b8e655d7944'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Text generation has three clients today: `LLMProviderRegistry` (its own `createOllama`, cloud SDKs, `llama3` default, own probe and cache), `OllamaProvider` (phantom `ollama` import, `llama3`), and the bundled Gemma `TextGenerationService` (extraction, sender classification, dedup analysis, `local`-mode chat). None sets `num_ctx` or `think`, so output differs by machine and silently truncates at 4k (AD-29).

**Approach:** Make `AIProviderManager` the single generation port, backed by `OllamaProvider` on `ai-sdk-ollama`. One constant module pins base URL, model tags, `num_ctx`, per-task `think` and the minimum Ollama version. Every generating caller calls port methods; `LLMProviderRegistry` becomes a stateless delegate. Fresh installs seed `ai.mode=ollama` and `ai.model=<default tag>`.

## Boundaries & Constraints

**Always:**

- Generation always goes to Ollama through the port, whatever the stored `ai.mode` (AD-29: the mode collapses to `ollama`). Embeddings stay on Transformers.js, untouched.
- Every Ollama request carries `options.num_ctx` (8192) and an explicit `think` value from the constant module; `query`, `extraction`, `dedup`, `classification` send `think: false`. Decision: `chat` also sends `think: false` for now (the port's `chat()` also serves LinkedIn JSON extraction, and latency at the memory floor); 91.4/91.6 may flip it in the constant module only.
- Model = `ai.model` setting when it is a real tag; empty, `embedded`, `openai` (legacy seed values on existing installs) resolve to `qwen3.5:4b-q4_K_M`.
- Requests use `globalThis.fetch` resolved at call time (so `installNodeGuard` sees them) against `http://127.0.0.1:11434`, which `NetworkAllowlistService` already allows.
- An unreachable Ollama never blocks startup and never surfaces a raw error: callers get a typed unavailable result (`AIModeProviderUnavailableError` with reason `ollama_unreachable`) and keep their existing fallback/degraded behaviour.
- Minimum Ollama version `0.40.0` is pinned in the constant module as provisional (confirmed by 91.6).

**Never:**

- No 8-state status read, no `OLLAMA_HOST` handling, no new probe (91.2). No removal of the bundled pipeline, download path, cloud UI or `@ai-sdk/*` dependencies from `package.json` (91.3). No chunking / typed-text preservation (91.7), no review-band routing (91.8), no CI gate (91.11), no `ai.mode` migration of existing values (Epic 94).
- No new production entry points for the currently dead paths (dedup LLM band, Gmail LLM fallback, `generateText` IPC); route the existing methods only.
- No caller imports `generateText`/`Output` from `ai`, `ai-sdk-ollama`, `ollama` or `@ai-sdk/*` outside the port files.

## I/O & Edge-Case Matrix

| Scenario                 | Input / State                 | Expected Output / Behavior                                                                                                                           | Error Handling                      |
| ------------------------ | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| Structured query         | NL query, Ollama up           | POST `/api/chat` body has `model=ai.model`, `options.num_ctx=8192`, `think=false`, JSON-schema `format`                                              | N/A                                 |
| Legacy model value       | `ai.model='embedded'`         | request `model='qwen3.5:4b-q4_K_M'`                                                                                                                  | N/A                                 |
| Ollama down              | fetch rejects (ECONNREFUSED)  | port throws `AIModeProviderUnavailableError('ollama','ollama_unreachable')`; NLQuery returns `NO_PROVIDER`; chat/dedup/extraction fall back as today | no toast, no throw past the service |
| Fresh startup, no Ollama | settings fresh, fetch rejects | `AIProviderManager.initialize()` resolves; embeddings work                                                                                           | logged, not thrown                  |
| Fresh install settings   | empty settings table          | `ai.mode='ollama'`, `ai.model='qwen3.5:4b-q4_K_M'`                                                                                                   | N/A                                 |

</frozen-after-approval>

## Code Map

- `src/services/ai/AIProviderManager.ts` -- the port. Today: mode-routed `chat()` (cloud via registry, local via Transformers), `extractEntities`/`analyzeForDuplication` hard-routed to Transformers, `selectActiveProvider()` throws when mode=ollama and Ollama is down (startup trap, called from `initialize()` and `reloadMode()`).
- `src/services/ai/OllamaProvider.ts` -- rewrite onto `createOllama` (`ai-sdk-ollama` 4.5: `OllamaChatSettings` takes `think`, `options.num_ctx`; provider takes `fetch`, `baseURL`).
- `src/services/ai/LLMProviderRegistry.ts` -- strip to delegate (no `createOllama`, `@ai-sdk/*`, cache, default model, settings reads). Only production non-generation caller: `intelligence-services.ts:123` (`getAvailableTiers`).
- `src/services/ai/helpers/AIProviderHelpers.ts` -- `canChatViaRegistry`/`chatViaRegistry`/`LLMRegistryChatPort` (cloud chat) become dead; remove.
- `src/services/ai/types.ts`, `llm-types.ts` -- add `'classification'` to `LLMTask`; port request types.
- Callers: `kg/intelligence/NLQueryService.ts` (`selectModel`+`generateText`+retry), `kg/intelligence/helpers/LLMExtractionHelpers.ts` (`tryRegistryExtraction`, `analyzeDuplicationViaLLM`), `kg/chat/ChatEnhancedExtraction.ts` (`tryEnhancedExtraction`), `kg/intelligence/DuplicationIntelligenceService.ts:105`, `kg/intelligence/EntityExtractionService.ts:269/283`.
- Transformers extraction: `kg/transformers/extraction/{EntityExtraction,SenderClassification,DuplicationAnalysis}Service.ts` take `TextGenerationService` (`generateText(prompt, opts) → ServiceResult<string>`, `return_json` adds a JSON hint + `extractFirstJsonValue`). Built in `TransformersFacade.ts:75-85`; `TransformersProvider.extractEntities/analyzeForDuplication` are the only consumers through the manager. `GmailScanLlmFallback.ts:64` calls `transformersService.classifySenderWithLLM` (no production caller of `setLlmFallback`).
- Wiring: `src/electron/initialization/intelligence-services.ts:96-143`, `src/core/composition/types.ts:168`, `legacyBridge.ts:32`, `ChatHandlerRuntime.ts:24/55-68/168-200`, `intelligenceHandlers.ts:353-401`, `intelligence-services.types.ts:106`, `src/types/serviceManager.ts:45`.
- `src/services/kg/settings/appSettings/AppSettingsService.ts:427-440` -- seeds (insert-if-missing, so existing installs keep old values).
- `src/electron/handlers/migrated/aiHandlers.ts:361`, `aiProviderHandlers.ts:187` -- `11434` literal probes (91.2 removes; point them at the constant now).
- `src/services/kg/privacy/NetworkAllowlistService.ts:143-152` -- `localhost`/`127.0.0.1` allowed (`category: 'local'`, port ignored).
- Docs: `src/services/CLAUDE.md:48`, `src/services/kg/CLAUDE.md:33-37` -- stale "Ollama first, falls back to Transformers" / Gemma lines.

## Tasks & Acceptance

**Execution:**

- [x] `src/services/ai/ollamaConfig.ts` (new) -- `OLLAMA_BASE_URL`, `OLLAMA_DEFAULT_MODEL`, `OLLAMA_ALTERNATIVE_MODEL`, `OLLAMA_NUM_CTX=8192`, `OLLAMA_THINK: Record<LLMTask, boolean>`, `OLLAMA_MIN_VERSION`, `AI_MODE_DEFAULT='ollama'`, `resolveOllamaModel(value)` -- the one constant module.
- [x] `src/services/ai/OllamaProvider.ts` -- one `createOllama` client with call-time `globalThis.fetch`; `generateText(req)` / `generateObject(req)` via `ai` `generateText` (+ `Output.object`), model from a model resolver, settings `{ think: OLLAMA_THINK[task], options: { num_ctx, num_predict? } }`; connection errors → `AIModeProviderUnavailableError('ollama','ollama_unreachable')`; `chat()` = `generateText` task `chat`, `max_new_tokens` → `num_predict`.
- [x] `src/services/ai/AIProviderManager.ts` -- port methods `generateText`, `generateObject`, `classifySender`; `chat`/`canChat`/`extractEntities`/`analyzeForDuplication` route to Ollama (extraction services built over an Ollama text-generation adapter); model resolver reads `ai.model`; remove cloud/registry branch; startup never throws on unreachable Ollama.
- [x] `src/services/ai/GenerationPort.ts` (new) -- type-only port interface (`GenerationPort`, request types) callers depend on.
- [x] `src/services/kg/transformers/extraction/*.ts`, `text/TextGenerationService.ts`, `TransformersFacade.ts`, `TransformersProvider.ts` -- extraction services depend on a `TextGenerationPort` interface; facade/provider stop exposing LLM extraction, sender classification and dedup analysis (generation for them lives behind the port).
- [x] `src/services/ai/LLMProviderRegistry.ts`, `helpers/AIProviderHelpers.ts`, `helpers/AIModeSync.ts` -- registry = stateless delegate implementing `GenerationPort`; delete cloud chat helpers.
- [x] Callers (`NLQueryService`, `LLMExtractionHelpers`, `ChatEnhancedExtraction`, `DuplicationIntelligenceService`, `EntityExtractionService`, `ChatExtractionService`, `IntelligenceServiceFacade`, `GmailScanLlmFallback`/`GmailScanService`) -- depend on `GenerationPort` and call port methods; unavailable → existing fallback / `NO_PROVIDER`.
- [x] Wiring (`intelligence-services.ts`, composition types, handlers) -- registry built over the manager, no `try/null`.
- [x] `AppSettingsService.ts` -- seed `ai.mode=AI_MODE_DEFAULT`, `ai.model=OLLAMA_DEFAULT_MODEL` (descriptions updated).
- [x] `aiHandlers.ts`, `aiProviderHandlers.ts` -- probe URL from the constant module.
- [x] Tests -- new `OllamaProvider`/port tests asserting the real request body through stubbed `globalThis.fetch` (model, `num_ctx`, `think`, legacy model fallback, unreachable → typed error, fetch stubbed after import); `verifyRequest(OLLAMA_BASE_URL)`; fresh-settings seed test; init-without-Ollama test; update the existing suites listed in the Code Map callers.
- [x] `src/services/CLAUDE.md`, `src/services/kg/CLAUDE.md` -- correct the AI stack lines.

**Acceptance Criteria:**

- Given chat, NL query, extraction (both paths), sender classification or dedup analysis, when they generate, then the request reaches Ollama only through `AIProviderManager`/`OllamaProvider`, and `LLMProviderRegistry` holds no client, cache, default model or setting.
- Given any port request, when it is sent, then its body sets `options.num_ctx` and `think`, with `think:false` for query and extraction.
- Given a fresh install, when settings are read, then `ai.mode='ollama'` and `ai.model='qwen3.5:4b-q4_K_M'`.
- Given the Ollama base URL, when a request leaves the app, then it goes through the guarded global `fetch` and `NetworkAllowlistService.verifyRequest` accepts it.

## Implementation Notes

- `OllamaProvider.run()` sets `objectGenerationOptions: { maxRetries: 0, useFallbacks: false }` and `maxRetries: 0`: without it ai-sdk-ollama's reliable object generation re-sent a structured request 4x against a dead daemon and could invent fallback values. One call = one request; callers own retry.
- Chat callers pass `system` turns inside `messages` (LinkedIn extractor, chat runtime). ai v7 rejects those by default ("System messages are not allowed..."), so the messages path sets `allowSystemInMessages: true`, keeping role order intact. Caught by the rebased `enrichLinkedInProfile.localMode.test.ts`; pinned in `OllamaProvider.test.ts`.
- Unreachable detection (`helpers/ollamaErrors.ts`) walks the `cause`/`lastError` chain for socket codes or `TypeError('fetch failed')`; a 404 missing-model response is NOT reported as unreachable.
- Extraction / sender classification / dedup analysis keep their existing prompt services (`kg/transformers/extraction/*`), now built over `TextGenerationPort` adapters onto Ollama (`helpers/OllamaTextGenerationAdapter.ts`, `helpers/OllamaPromptServices.ts`). `TextGenerationService` was not edited: it already satisfies `TextGenerationPort` structurally, which the tests use (`tests/helpers/promptServicesOverPipeline.ts`).
- Dedup analysis method label changed `transformers-llm` → `ollama-llm`; on Ollama failure it falls back to embedding cosine (`transformers-embeddings`).
- `getAIStatus().available` tracks the bundled embedding provider (AD-14); chat servability is `capabilities.chat` (= Ollama reachable). The LinkedIn enricher already gates on both.
- The `ai.useRegistryFor*` / `ai.localModelDeleted` flags still gate the `GenerationPort` structured paths in `LLMExtractionHelpers` (unchanged semantics; removal is not in this story).
- `TransformersProvider.chat()` / `downloadTextModel()` stay (bundled pipeline removal is 91.3); no generation path reaches them now.
- `GmailScanService.setLlmFallback` keeps its signature shape (now `SenderClassifierPort | null`); no new production caller was added.
- eslint suppressions: only entries for touched files were pruned; a full `lint:prune` would rewrite unrelated files and was reverted.
- Orchestrator fix after the implementation pass: `OllamaProvider.chat()` defaults `num_predict` to `LOCAL_CHAT_MAX_NEW_TOKENS` (512) when the caller sets no budget. Without it the LinkedIn first attempt was uncapped and the truncation retry (1024) LOWERED the budget, inverting DW-10.

## Spec Change Log

- None (frozen intent unchanged).

## Review Triage Log

Pass 1 (blind-hunter BH, edge-case-hunter EC, verification-gap VG):

| #   | Finding                                                                                                           | Verdict | Evidence                                                                                                                                                          | Route                                                                        |
| --- | ----------------------------------------------------------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| 1   | BH1/EC1: port requests have no default timeout; only LLMExtractionHelpers/ChatEnhancedExtraction pass a signal    | high    | `OllamaProvider.run()` sends `abortSignal` only when the caller does; NL query, prompt services, chat send none, and the bundled path had the AD-14 child timeout | patch                                                                        |
| 2   | BH2/EC2: model not pulled (404) is an untyped error; NL query returns PARSE_ERROR not NO_PROVIDER                 | medium  | `isOllamaConnectionError` deliberately excludes the ResponseError; seeded tag is not pulled by this story                                                         | patch (typed `model_missing` reason); canChat-vs-model half deferred to 91.2 |
| 3   | BH3: adapter flattens the typed unavailable error into a string                                                   | low     | Only observability (one combined warn); fix adds plumbing                                                                                                         | reject                                                                       |
| 4   | BH4: adapter header claims parity with TextGenerationService defaults it does not copy                            | low     | Every current caller sets both values; comment is wrong                                                                                                           | patch (comment)                                                              |
| 5   | BH5/EC3/EC4: flags pick between two Ollama prompt paths; with a flag on and Ollama down a second request goes out | medium  | `tryRegistryExtraction` / `analyzeDuplication` fall through to the manager path on failure; flag semantics predate this story                                     | defer                                                                        |
| 6   | BH6: registry identity tracking is dead; `Services.llmRegistry` stays `any`                                       | low     | Cosmetic; no named caller diverges                                                                                                                                | reject                                                                       |
| 7   | BH7a: stale `mode`/fallback comment on provider config in `types.ts`                                              | low     | Comment describes deleted routing                                                                                                                                 | patch                                                                        |
| 8   | BH7b: `OLLAMA_MIN_VERSION`/`OLLAMA_ALTERNATIVE_MODEL` unused; `OLLAMA_HOST` ignored                               | false   | Spec requires them in the constant module for 91.2/91.10; `OLLAMA_HOST` is excluded by the frozen Never                                                           | reject                                                                       |
| 9   | BH8a: `@ai-sdk/*` deps stay in package.json                                                                       | false   | Frozen Never leaves dependency removal to 91.3                                                                                                                    | reject                                                                       |
| 10  | BH8b: `linkedinTabHandlers.ts:502` comment says routing follows ai.mode                                           | low     | Comment now false                                                                                                                                                 | patch                                                                        |
| 11  | BH8c: Settings still offers local/cloud modes that no longer affect generation                                    | medium  | `useAIProvidersPanel` writes `ai.mode`; nothing routes on it now; UI removal is 91.3/91.10                                                                        | defer                                                                        |
| 12  | BH9/VG-other: `setLlmFallback` has no production caller                                                           | medium  | Pre-existing; frozen Never forbids new entry points                                                                                                               | defer                                                                        |
| 13  | BH10: prompt-eval harness still measures bundled Gemma                                                            | medium  | `eval/prompts/providers/localModelProvider.ts` builds services over TextGenerationService; 91.6 must eval Ollama                                                  | defer                                                                        |
| 14  | BH11/VG1: adapter `pickJson`/JSON hint untested with prose/fenced replies                                         | medium  | VG pre-verified: removing `pickJson` passes every test                                                                                                            | patch                                                                        |
| 15  | VG2: `withTimeout` abort-on-timeout untested                                                                      | medium  | VG pre-verified: deleting `abort.abort()` passes every test                                                                                                       | patch                                                                        |
| 16  | VG3/BH11: `buildLlmFallback` new shape + try/catch untested in CI                                                 | medium  | VG pre-verified: only a CI-skipped perf test reaches it                                                                                                           | patch                                                                        |
| 17  | BH11: `isOllamaConnectionError` cause-chain cases untested; Story 51.3 warn test lost                             | low     | Helper decides typed-vs-raw; direct unit test is cheap                                                                                                            | patch                                                                        |
| 18  | BH12: 512-token chat default is Gemma-sized; no num_ctx overflow check                                            | low     | 512 restores DW-10 retry semantics; 91.4 sets the chat budget, 91.7 owns overflow                                                                                 | reject                                                                       |
| 19  | EC5: `withTimeout` leaks timer on synchronous throw                                                               | false   | `run` is an async arrow; a throw inside becomes a rejection and `finally` clears the timer                                                                        | reject                                                                       |
| 20  | EC6: active provider stays `transformers` after Ollama recovers                                                   | low     | Status-only field; 91.2 replaces status                                                                                                                           | reject                                                                       |
| 21  | EC7: empty request sends an empty prompt                                                                          | low     | No caller can build one                                                                                                                                           | reject                                                                       |
| 22  | EC8: `maxOutputTokens: 0` dropped (falsy check)                                                                   | low     | Direct correction to `!== undefined`                                                                                                                              | patch                                                                        |

## Verification

**Commands:**

- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: no errors
- `npx vitest run tests/unit/services/ai tests/unit/services/kg/intelligence tests/unit/services/kg/chat tests/unit/handlers/intelligenceNLQueryHandler.test.ts tests/unit/services/kg/TransformersService.test.ts` -- expected: green
- `grep -rnE "11434|ai-sdk-ollama|from 'ollama'|@ai-sdk/" src --include=*.ts | grep -v test` -- expected: only `ollamaConfig.ts`, `OllamaProvider.ts` (cloud `@ai-sdk/*` deps stay in package.json for 91.3)
