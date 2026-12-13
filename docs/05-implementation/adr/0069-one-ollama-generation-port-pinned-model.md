# ADR-0069: One Ollama generation port with a pinned model and constant module

**Status:** Accepted
**Date:** 2026-12-08
**PR:** #1148

## Context

Text generation had three clients: `LLMProviderRegistry` (its own `createOllama`, cloud SDKs, a `llama3` default, its own probe and cache), `OllamaProvider` (a phantom `ollama` import, `llama3`) and the bundled Gemma `TextGenerationService` (extraction, sender classification, dedup analysis, `local`-mode chat). None set `num_ctx` or `think`, so output differed by machine and silently truncated at Ollama's 4k default. AD-29 requires one generation path.

## Decision

- `AIProviderManager` backed by `OllamaProvider` (one `ai-sdk-ollama` client) is the single generation port. Chat, `NLQueryService`, both extraction paths, chat extraction, sender classification and dedup analysis generate through it whatever the stored `ai.mode`. Embeddings stay on Transformers.js.
- `src/services/ai/ollamaConfig.ts` is the one constant module: loopback base URL, default and alternative model tags, `num_ctx` 8192 on every request, explicit per-task `think`, request timeout and the provisional minimum Ollama version. Changing a tag or limit touches only this module.
- Callers depend on the type-only `GenerationPort`. An unreachable Ollama or an unpulled model surfaces as a typed `AIModeProviderUnavailableError` (`ollama_unreachable` / `model_missing`); callers keep their own fallbacks. Startup never blocks on Ollama.
- `LLMProviderRegistry` is a stateless delegate: no client, cache, default model or setting. Cloud SDK calls and cloud chat routing are removed.
- Requests use `globalThis.fetch` resolved at call time against the loopback URL, so the node network guard and `NetworkAllowlistService` see them. Per-request abort signals are wired to that fetch.
- Fresh installs seed `ai.mode=ollama` and `ai.model=<default tag>`; legacy values resolve to the default. Migrating existing values belongs to the Epic 94 upgrade runner.

## Consequences

- Behaviour is identical across machines: context size and thinking mode are pinned, not Ollama defaults.
- A new generating feature must go through the port; the AD-29 CI gate (story 91.11) enforces this by banning direct imports of `ollama`, `ai-sdk-ollama`, `@ai-sdk/*` and `TextGenerationService`.
- Stored `ai.mode` no longer routes anything, so Settings offering local/cloud modes is misleading until 91.3/91.10 (DW-432). Two prompt paths survive behind stale `ai.useRegistryFor*` flags (DW-431), and the eval harness still measures Gemma (DW-434).
- Capability reporting needs the status read of ADR-0068 to know whether the model is pulled (DW-435).

## Alternatives considered

- Keep `LLMProviderRegistry` as a second client with its own cache: rejected, it is the source of the divergent defaults.
- Rely on Ollama's default `num_ctx`: rejected, it silently truncates input on the target machines.
- Delete the cloud SDK packages now: deferred to story 91.3, so the bundled and cloud paths are made unreachable first.
