# Epic 91 Context: Local AI through Ollama

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Move all text generation onto the user's own Ollama install, behind one provider port with one pinned model. Chat, plain-language questions about contacts, extraction, sender classification and the dedup LLM band all generate through that port. The bundled Transformers generation model and every cloud provider become unreachable. Every AI entry point shows a named setup state instead of an error. A guided local AI setup, reachable from Settings, walks the user through installing Ollama, starting it and getting the model. AI stays on the user's machine and behaves the same on every machine, and the rest of the CRM keeps working without it.

## Stories

- Story 91.1: One generation port with a pinned model
- Story 91.2: One status read with eight states
- Story 91.3: No bundled model and no cloud AI
- Story 91.4: In-app chat runs on local AI
- Story 91.5: Ask about my contacts in plain language
- Story 91.6: Evaluate the default model
- Story 91.7: Extraction never loses what I typed
- Story 91.8: The duplicate check never auto-merges without AI
- Story 91.9: A guided local AI setup
- Story 91.10: Local AI in Settings
- Story 91.11: The AD-29 gate in CI

## Requirements & Constraints

- A fresh install uses Ollama without the user choosing: `ai.mode = ollama`, and `ai.model` is the default tag. Migrating existing `local`/`cloud` values and deleting the bundled model files is Epic 94's job (upgrade runner), not this epic's.
- The app never bundles or installs Ollama and never downloads the model. The user pulls it through Ollama, following the app's guidance.
- Model: default `qwen3.5:4b-q4_K_M`. The user may pick `qwen3.5:9b-q4_K_M` ("better answers, slower", offered only at 16 GB or more) or another installed model that offers tool calls and fits the floor. The choice is saved once as `ai.model`.
- Memory floor: 8 GB on Apple Silicon, 16 GB on Intel Macs, Windows and other CPU-only machines. Compare against nominal installed memory (an 8 GB Mac reporting about 7.9 GiB passes). Below the floor the status is `below_memory_floor`, whatever Ollama's state.
- No cloud provider and no bundled generation model is offered anywhere. The bundled path is made unreachable, not deleted.
- Embeddings and built-in semantic search never depend on Ollama. With no embeddings model, semantic search says it is not ready, and deterministic search is unaffected.
- No AI dependency may produce an error, toast, endless spinner or blocked screen. Every entry point degrades to a named state with a link to setup.
- No data loss: text typed or pasted for extraction stays in place on any non-ready state. Input longer than `num_ctx` is chunked for extraction and refused with a clear message for questions. It is never silently cut.
- A plain-language question that is really a lookup must return the same contacts as deterministic search.
- Release gate: plain-language pass rate on the default model, measured on a fixed, rerunnable evaluation set (PersonalFLOW tools; English, French and German; `think: false`). The threshold, the default tag and the minimum Ollama version stay provisional until then.
- Offline never blocks anything.

## Technical Decisions

- **One port.** `AIProviderManager` with `OllamaProvider` is the only generation client and the only code that talks to Ollama. `LLMProviderRegistry` delegates to it or retires, and keeps no client, cache, default model or setting of its own. Callers behind the port: chat and chat extraction, `NLQueryService`, `LLMExtractionHelpers`, the `ai.useRegistryForDedup` path, `EntityExtractionService`, `DuplicationAnalysisService` (dedup LLM band) and `SenderClassificationService`.
- **One constant module** holds the base URL, model tag, `num_ctx`, the `think` flag and the minimum Ollama version. Every request sets `num_ctx` explicitly, because Ollama's 4096 default truncates silently on overflow. Queries and extraction send `think: false` as a request field. Changing the tag or minimum version touches only this module.
- **`OLLAMA_HOST`** is read once at startup and used only if it is a loopback address (`localhost`, `127.0.0.1`, `::1`). Any other value is ignored and the status says why.
- **Network:** the Ollama URL passes `networkGuard.ts` and `NetworkAllowlistService`. Ollama is called only from the main process.
- **Status read.** One status read is the only poller and the only Ollama prober. States: `os_unsupported`, `not_installed`, `not_running`, `ollama_outdated`, `model_missing`, `other_model_available` (names the found model), `below_memory_floor`, `ready`. One failed probe right after `ready` is retried once before reporting `not_running`. The renderer reads it through one typed IPC channel (all mirrors in one change), receives a change event and can request a recheck. Existing direct Ollama probes in `aiHandlers.ts` and `aiProviderHandlers.ts` must go.
- **Failure after `ready`** is treated exactly like a non-ready status.
- **AD-14 child** (`src/main/aiProcess.ts`, `huggingFacePipelines.ts`) creates no `text-generation` pipeline and keeps only embeddings. Nothing here may delete the shared models cache.
- **Dedup:** a pair in the LLM band without usable generation goes to the review band. It is never auto-merged and never marked `llm_verified`.
- **CI gate (last).** Outside the port and the constant module, CI fails on imports of `TextGenerationService`, `ai-sdk-ollama`, `ollama` or `@ai-sdk/*`, on a `'text-generation'` pipeline task, and on the `11434` literal. Each generation-dependent service has a test with status not `ready`.

## UX & Interaction Patterns

- The guide uses Story 90.7's `setup-row`: three rows (install, start, model), each mapped to a status. Not installed: install In progress (ollama.com as text). Not running: start Needs attention, saying contacts work without it. Outdated: install Needs attention. Model missing: model In progress, naming the tag. Other model: Needs attention, naming the found model, with "Use this model", which saves `ai.model` and reaches `ready`. Ready: all Done, naming the model. While checking, keep the last known state.
- `os_unsupported` and `below_memory_floor`: one statement of the reason replaces the rows and the setup link, in the guide and in Settings.
- Model names come from the constant module, `ai.model` or the found model, interpolated into strings, never stored in i18n values.
- Recheck every 3 seconds while visible and focused. Automatic checks announce only a state change through the live region. "Check again" always answers, saying "No change" plus the state when nothing changed.
- Offline: pending install and model rows add "needs an internet connection".
- Opened from Settings, the guide renders inside the shell with Back to Settings and no Continue.
- Chat, plain-language and extraction entry points stay visible on a non-ready state and show the state in one sentence with a setup link.
- Settings → AI shows the status sentence, the model in use, the model picker and the guide link. The old provider, bundled-model and hardware cards (`AIProvidersPanel*`, `HardwareRecommendationBanner`) are removed.

## Cross-Story Dependencies

- 91.1 (port, constant module) and 91.2 (status read) come first. Feature stories (91.4, 91.5, 91.7, 91.8) and UI stories (91.9, 91.10) build on them. 91.11 lands last.
- 91.5 needs Story 90.4's deterministic matcher. 91.9 needs Story 90.7's `setup-row`. 91.6 reuses Story 84.3's evaluation method and may change only the constant module.
- Epic 93 mounts the guide at `/onboarding/local-ai` and uses the status for onboarding. Epic 94 migrates `ai.mode` and deletes the bundled model, keeping the embeddings model.
