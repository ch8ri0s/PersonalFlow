---
title: 'Story 91.3: No bundled model and no cloud AI'
type: 'refactor'
created: '2026-12-08'
status: 'in-progress'
baseline_commit: 'f4415437e30c93b9af6ee7833dd2ff9faff431df'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-91-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-91-1-one-generation-port-with-a-pinned-model.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** After 91.1 all generation runs on Ollama, but the AD-14 child still builds a `text-generation` pipeline on request, Settings still offers the Local SLM / cloud mode choice, a bundled-model download (auto-triggered for upgraders still on `ai.mode=local`), a hardware card recommending a runtime for the bundled model and a hardcoded Gemma card, and `@ai-sdk/*` cloud SDKs stay in `package.json`. Semantic search silently returns nothing when its embeddings model is not on disk (FR-L21, NFR-CF6, AD-29).

**Approach:** The child keeps only embeddings; every entry point to the bundled download is cut while its code stays (unreachable, not removed); Settings shows only Ollama; cloud UI, the cloud SDK dependencies and the cloud provider config go; semantic search checks for its embeddings model on disk and answers a typed "not ready" that the command palette states in one sentence.

## Boundaries & Constraints

**Always:**

- The child (`aiProcess.ts`, `huggingFacePipelines.ts`) never constructs a `text-generation` pipeline; `generate` / `warmup-text` requests are answered with an error. Embeddings unchanged.
- Main-side bundled code stays in place (`TextGenerationService`, `TransformersPipelineManager` text methods, `TransformersProvider.chat/downloadTextModel`, `AIProcessManager.generate/warmupText`, the Gemma id and `getTextModelPath`): Epic 94 deletes the model by exact id, 91.6 rebuilds the eval harness. Nothing touches the shared `models/` folder.
- `ai:redownloadLocalModel` stays registered but refuses (`LOCAL_MODEL_RETIRED`) without downloading or writing settings; `AIProviderManager.downloadLocalTextModel` is removed. No IPC channel is unregistered and no allowlist/preload mirror changes (91.2 adds a channel there).
- Embeddings readiness = the q8 weights (`onnx/model_quantized.onnx`) and `tokenizer.json` exist under `<modelsPath>/<embeddingModel>/` (FileCache writes atomically). Never decided by calling `embed()`. Without a configured `modelsPath`, readiness is assumed.
- With `use_embeddings` and the model absent, `semanticSearch` returns `{success:false, errorCode:'SEMANTIC_SEARCH_NOT_READY'}`; hybrid search keeps returning its full-text half; full-text search is untouched.
- Stored cloud keys and settings are never deleted. New strings get en + fr keys; orphaned keys are removed from both.

**Never:**

- No status read, no `ai:getOllamaStatus` / `hasOllamaFallback` / `HardwareCompatibilityService` / `getAIStatus` / `getCapabilities` change (91.2). No new Settings → AI design, model picker or guide (91.9/91.10): `OllamaContent` and `loadOllamaStatus` stay as they are.
- No `ai.mode` migration or model-file deletion (Epic 94). No change to the `ai.useRegistryFor*` / `ai.localModelDeleted` routing (DW-391): choosing the surviving path decides the degraded behaviour 91.7 (extraction) and 91.8 (dedup review band) own; collapsing it now would weaken the dedup no-auto-merge guarantee before 91.8.
- No retirement of the backend cloud-key handlers: `CLOUD_AI_PROVIDERS_ENABLED` stays `false` as their fail-closed guard only, documented as never to be flipped.

## I/O & Edge-Case Matrix

| Scenario                         | Input / State                              | Expected Output / Behavior                                                   | Error Handling           |
| -------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------- | ------------------------ |
| Child asked to generate          | `generate` / `warmup-text` request         | error response; pipeline factory only ever sees `feature-extraction`         | no crash, queue survives |
| Legacy redownload call           | `ai:redownloadLocalModel`                  | `{success:false,error:'LOCAL_MODEL_RETIRED'}`; no download, no setting write | N/A                      |
| Palette, model absent            | FTS 0 hits, query ≥ 3 chars, weights absent | one sentence "Semantic search is not ready yet…" plus the usual create rows  | no toast, no spinner     |
| Palette, model present           | FTS 0 hits, weights present                | vector semantic results (`use_embeddings: true`)                             | failure → empty, as today |
| Hybrid, model absent             | hybrid query                               | full-text-ranked results, no throw                                          | N/A                      |

</frozen-after-approval>

## Code Map

- `src/services/ai/process/huggingFacePipelines.ts`, `src/main/aiProcess.ts`, `src/electron/aiProcess/createElectronAIProcess.ts` -- child pipelines, `PERSONALFLOW_TEXT_MODEL` env, `textModel` config. Keep `DEFAULT_TEXT_MODEL` (used by intelligence-services / Epic 94).
- `src/services/ai/AIProviderManager.ts:352-374` -- `downloadLocalTextModel` (only caller: `aiProviderHandlers.ts` redownload, confirmed by CodeGraph + grep).
- `src/electron/handlers/migrated/aiProviderHandlers.ts:598-660` -- redownload handler; `ai-provider-services.types.ts:50-60` doc. Lines 15/245-252/279/398 keep the flag.
- `src/shared/featureFlags.ts` -- rewrite the doc (renderer no longer reads it).
- Renderer settings: `AIProvidersPanel.tsx`, `.parts.tsx`, `.sections.tsx`, `.types.ts`, `useAIProvidersPanel.ts`, `useLocalModelDownload.ts` (auto-download), `DeleteLocalModelDialog.tsx`, `ProviderCard.tsx`, `UsageCard.tsx`, `AISettingsPanel.tsx`, `HardwareProfileCard.tsx`; `pages/settings/SettingsTabs.tsx` (passes `showMessage`), `useSettingsLogic.ts:167` keywords.
- `src/renderer/src/components/ai/HardwareRecommendationBanner.tsx`, `hooks/ai/useHardwareRecommendation.ts` -- never mounted (grep), delete.
- `src/renderer/src/ipc/events/aiEvents.ts` -- `localModelDownloadProgress` event type stays (channel allowlist unchanged).
- `src/config/ai.config.ts` -- dead `primary`/`fallbacks`/provider switching + OPENAI/ANTHROPIC env loading; keep `getAIConfigDefaults`, vectorDB/privacy env.
- `package.json` / `package-lock.json` -- drop `@ai-sdk/anthropic|mistral|openai` (no importers anywhere).
- Semantic: `kg/transformers/pipeline/TransformersPipelineManager.ts` (`config.modelsPath`, `embeddingModel`, dtype `q8`), `kg/transformers/TransformersFacade.ts`, `kg/search/SemanticSearchService.ts:75-133`, `electron/handlers/migrated/searchHandlers.ts:80` (drops `use_embeddings`, so the palette's semantic fallback never ran vectors), `kg/search/HybridSearchService.ts` (`extractRanked` tolerates a failed lane).
- Palette: `components/CommandPalette/useCommandPaletteLogic.ts:204-254`, `CommandPalette.tsx` (`hasNoResults`, `NoResultsSection`).

## Tasks & Acceptance

**Execution:**

- [x] `huggingFacePipelines.ts`, `aiProcess.ts`, `createElectronAIProcess.ts` -- drop text pipeline, `textModel`, text env; `generate`/`warmupText` reject with a retired message.
- [x] `AIProviderManager.ts` -- remove `downloadLocalTextModel`.
- [x] `aiProviderHandlers.ts`, `ai-provider-services.types.ts` -- redownload refuses with `LOCAL_MODEL_RETIRED`; docs.
- [x] `featureFlags.ts` -- doc: backend guard only, never flip.
- [x] Settings renderer -- AIProvidersPanel = one Ollama card around `OllamaContent`; delete mode selector, Local/Cloud sections, consent dialog, migration banner, usage, delete dialog, download hook, `ProviderCard`, `UsageCard`; hook keeps only Ollama status; `AISettingsPanel` keeps `DeduplicationStatsPanel` only; delete hardware card/banner/hook; fix keywords; drop `showMessage` prop.
- [x] `ai.config.ts` -- remove cloud/provider-switching config.
- [x] `package.json`, `package-lock.json` -- remove the three `@ai-sdk/*` deps (lockfile-only uninstall, symlinked `node_modules` removed first).
- [x] Semantic backend -- `isEmbeddingModelPresent()` on pipeline manager + facade; `semanticSearch` typed not-ready; handler passes `use_embeddings: true`.
- [x] Palette -- `semanticNotReady` state; one sentence (`commandPalette.semanticNotReady`, en + fr).
- [x] i18n en/fr -- remove orphaned keys (`settings.aiProviders.mode.*`, `.local.*`, `.cloud.*`, `.usage.*`, `hardware.*`, `settings.modelSelection`/`builtInLocalModel`/`installedLocalModel`, etc. — only those no longer referenced).
- [x] Tests -- child factory sees only `feature-extraction`; redownload refusal; presence check (files present/absent/no modelsPath); semantic not-ready + hybrid FTS-only; palette sentence; panel renders Ollama only, no download/cloud/hardware; update/delete tests and `tests/e2e/settings/settings-ai-mode.spec.ts` for removed UI.
- [x] `deferred-work.md` -- mark DW-392 resolved; add DW for backend cloud-key/hardware/local-model handlers left unreachable.

**Acceptance Criteria:**

- Given the AD-14 child, when it starts or receives any request, then no `text-generation` pipeline is created and embeddings still work.
- Given Settings and every AI screen, when they render, then no bundled-model download, hardware recommendation or cloud provider is offered, and nothing auto-downloads for `ai.mode=local`.
- Given the embeddings model is absent, when semantic search runs from the palette, then it says it is not ready and full-text results are unchanged.

## Design Notes

Semantic readiness lives on the main side by file presence (cheap, no `@huggingface/transformers` import in main, no download trigger). The model still arrives through the startup embedding backfill, which calls `embed()` in the child.

## Verification

**Commands:**

- `npm run typecheck` -- no errors
- `npm run lint` -- no errors
- `npx vitest run tests/unit/components/settings tests/unit/electron/handlers/aiProviderHandlers* src/services/ai/process tests/unit/services/kg/search src/renderer/src/components/CommandPalette` -- green
- `grep -rn "text-generation" src/services/ai/process src/main` -- no hit

## Implementation Notes

- **Spec premise corrected: production never wired the semantic stack.** `core-services.ts` builds `new SearchServiceFacade(db)` with no `transformersService`/`vectorRepository`, and nothing injected them later, so semantic search answered `[]` in the live app whatever `use_embeddings` said. Fixed with `SemanticSearchService.setVectorDependencies` + `SearchServiceFacade.setSemanticDependencies`, called from `intelligence-services.ts` once `TransformersService` exists. Behaviour change: vectors are now live in production for the palette fallback **and** the hybrid vector lane (`kg:search:hybrid`, MCP `searchGraph`). `DuplicateSearchService` stays unwired on purpose.
- `errorCode` rides on a widened `SemanticSearchServiceResult<T>` (`ServiceResult` has no such field); typed IPC passes top-level keys through untransformed.
- Presence rule: checked only when `cacheModels && modelsPath` are set (weights `onnx/model_quantized.onnx` + `tokenizer.json`); otherwise readiness is assumed.
- Hybrid with 0 FTS hits and the vector lane not ready still returns `BOTH_RETRIEVERS_FAILED` (pre-existing contract; the matrix row assumes FTS has hits).
- `hasNoResults` moved into `useCommandPaletteLogic` to keep `CommandPalette` under max-lines; behaviour unchanged.
- `aiProviderManager` stays on `AiProviderHandlerServices` (no handler here reads it after the redownload refusal, but 91.2 reads it for the local-model deletion check; dropping it would conflict).
- DW-391 (flag-chosen dual prompt paths) left open on purpose, see Never. New DW-461..464.
- i18n: pre-existing orphans `settings.aiProviders.title`/`.description` removed too; `ollama.availableModels`/`.checking` kept for 91.10. The `tests/setup/i18n-setup.ts` mirror was pruned. Live no-provider copy (`chat.query.noProvider`, `intelligence.nlQuery.noProvider`) no longer offers a cloud provider.
- `tests/e2e/settings/settings-ai-hardware.spec.ts` deleted; e2e not run.
