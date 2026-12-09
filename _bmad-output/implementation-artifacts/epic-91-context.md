# Epic 91 Context: Local AI through Ollama

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Move all text generation out of the app and onto the user's own Ollama install, behind a single provider port with one pinned model. Chat, plain-language questions about contacts, extraction, sender classification and the dedup LLM band all generate through that port. The bundled Transformers generation model and every cloud provider become unreachable. Every AI entry point shows a named setup state instead of an error. A guided local AI setup, reachable from Settings, walks the user through installing Ollama, starting it and getting the model. Users get AI that stays on their machine and behaves the same on every machine, and the rest of the CRM keeps working without it.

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

- A fresh install uses Ollama for every generating feature without the user choosing: `ai.mode = ollama`, `ai.model` = default tag. Migrating existing `local`/`cloud` values belongs to Epic 94's upgrade runner, not this epic.
- The app never installs or bundles Ollama and never downloads the model itself. The user pulls it through Ollama, following the app's guidance.
- Model: the default is `qwen3.5:4b-q4_K_M`. The user may pick `qwen3.5:9b-q4_K_M` ("better answers, slower", offered only at 16 GB or more) or another installed model that supports tool calls and fits the floor. The choice is saved once as `ai.model`.
- Memory floor: 8 GB on Apple Silicon, 16 GB on Intel Macs, Windows and other CPU-only machines. Compare against nominal installed memory, so an "8 GB" Mac that reports about 7.9 GiB passes. Below the floor the status is `below_memory_floor`, whatever Ollama's state.
- No cloud AI provider and no bundled generation model is offered anywhere. The bundled path is made unreachable, not deleted; deleting the model files on upgrade is Epic 94's job.
- Embeddings and built-in semantic search never depend on Ollama. When the embeddings model is absent, semantic search says it is not ready, and deterministic search is unaffected.
- Resilience: no AI dependency may produce an error, a toast, an endless spinner or a blocked screen. Every entry point degrades to a named state with a link to setup.
- No data loss: text typed or pasted into extraction stays in place on any non-ready state. Input longer than `num_ctx` is chunked for extraction, or refused with a clear message for questions. It is never silently cut.
- Plain-language answers come from the graph and are computed locally. A question that is really a lookup by name, phone or email must return the same contacts as deterministic search.
- Release gate: the plain-language pass rate on the default model, measured on a fixed, rerunnable evaluation set (PersonalFLOW tools; English, French and German; `think: false`). That evaluation sets the threshold and confirms the default tag and the minimum Ollama version, all of which are provisional until then.
- Offline never blocks anything. The install and model setup rows add "needs an internet connection".

## Technical Decisions

- **One port.** `AIProviderManager` with `OllamaProvider` is the only generation client and the only code that talks to Ollama. `LLMProviderRegistry` delegates to it and keeps no client, cache, default model or setting of its own, or it retires. Callers that move behind the port: chat and chat extraction, `NLQueryService`, `LLMExtractionHelpers`, the `ai.useRegistryForDedup` path, `EntityExtractionService`, `DuplicationAnalysisService` (dedup LLM band) and `SenderClassificationService`. Today these still import `TextGenerationService` or hard-route to `transformers`.
- **One constant module** holds the base URL, the model tag, `num_ctx`, the `think` flag and the minimum Ollama version. Every request sets `num_ctx` explicitly, because Ollama's default is 4k on target machines and overflow truncates silently; the research recommends 8192. Queries and extraction send the request field `think: false`, not a prompt switch. Changing the tag or the minimum version touches only this module.
- **`OLLAMA_HOST`** is read once at startup and used only if it is a loopback address (`localhost`, `127.0.0.1`, `::1`). Any other value is ignored and the status says why.
- **Network:** the Ollama localhost URL must pass `networkGuard.ts` and `NetworkAllowlistService`. Call Ollama only from the main process.
- **Status read.** One status read is the only poller and the only Ollama prober. It returns `os_unsupported`, `not_installed`, `not_running`, `ollama_outdated`, `model_missing`, `other_model_available` (naming the found model), `below_memory_floor` or `ready`. Detection signals: `/api/version` (running and version), install paths on disk (to tell not-installed from not-running), `/api/tags` (model present) and `/api/show` capabilities (`tools`). One failed probe right after `ready` is retried once before reporting `not_running`. The renderer reads the status through one typed IPC channel (all mirrors updated in one change), gets a change event and can request a recheck. The existing direct `localhost:11434` probes in `aiHandlers.ts` and `aiProviderHandlers.ts` must go.
- **Failure after `ready`** is handled exactly like a non-ready status. A connection-class failure invalidates the cached status. AI status and capability reporting derive generation from this status and embeddings from Transformers health separately: degraded features never list semantic search or embeddings.
- **AD-14 child** (`src/main/aiProcess.ts`, `huggingFacePipelines.ts`) creates no `text-generation` pipeline and keeps only embeddings. Generation and embeddings share the models cache folder, so nothing here may delete it.
- **Dedup:** a pair in the LLM band with no usable generation goes to the review band. It is never auto-merged and never marked `llm_verified`.
- **CI gate (last story).** Outside the port and the constant module, CI fails on imports of `TextGenerationService`, `ai-sdk-ollama`, `ollama` or `@ai-sdk/*`, on a `'text-generation'` pipeline task string, and on the `11434` literal. Each generation-dependent service has a test with the status not `ready`. Note that `ollama` is currently a phantom dependency, pulled in through `ai-sdk-ollama`, and the current seeds are stale (`llama3` defaults, no `options`/`think`).
- **Shared Ollama daemon.** `num_ctx` is a per-tag constant. Sharing Ollama with a local assistant on a machine at the floor is unsupported.

## UX & Interaction Patterns

- The local AI guide is built from Story 90.7's `setup-row`. It has three rows (install, start, model), each mapped to a status:
  - Not installed: install row In progress, with ollama.com named as text.
  - Not running: start row Needs attention, saying contacts work without it.
  - Outdated: install row Needs attention (update), start Done, model Waiting.
  - Model missing: model row In progress, naming the tag.
  - Other model: Needs attention, naming the found model, with one action, "Use this model", which saves `ai.model` and reaches `ready`.
  - Ready: all rows Done, naming the model in use.
  - While checking, the guide keeps the last known state and does not flash back.
- `os_unsupported` and `below_memory_floor` show one statement of the reason. It replaces the rows and any setup link, in the guide and in Settings.
- Model names come from the constant module (or from `ai.model` or the found model) and are interpolated into strings, never stored in i18n values. All other copy goes through i18n keys.
- Recheck: every 3 seconds while the guide is visible and focused, paused otherwise, and the same in Settings. Automatic checks announce only a state change, in one sentence, through the live region. "Check again" (under the list, everywhere except Ready) always answers, saying "No change" plus the state when nothing changed.
- Opened from Settings, the guide renders inside the shell: same column, no step indicator or Continue, Back returns to Settings, and the heading sits one level below the Settings heading.
- Chat, plain-language and extraction entry points stay visible on a non-ready state and show the state in one sentence with a link to setup.
- Settings → AI shows the status sentence, the model in use, the model picker and a link to the guide. The old provider, bundled-model and hardware-recommendation cards (`AIProvidersPanel*`, `HardwareRecommendationBanner`) are removed.

## Cross-Story Dependencies

- 91.1 (port and constant module) and 91.2 (status read) come first. Every feature story (91.4, 91.5, 91.7, 91.8) and every UI story (91.9, 91.10) builds on them. 91.11 (CI gate) lands last.
- 91.5 needs Story 90.4's shared deterministic matcher. 91.9 needs Story 90.7's `setup-row` building block.
- 91.6's results may change only the constant module. It reuses Story 84.3's evaluation method.
- Epic 93 mounts the guide at `/onboarding/local-ai` and uses the status for onboarding step 2 and the Ollama node. Epic 94 migrates `ai.mode` and deletes the bundled model by exact id, keeping the embeddings model.
