# ADR-0068: One cached local AI status read, owned by AIProviderManager

**Status:** Accepted
**Date:** 2026-12-08
**PR:** #1156

## Context

After story 91.1 made Ollama the single generation port (AD-29), several callers each probed Ollama or inferred readiness on their own: provider availability, capabilities, `canChat`, the periodic provider retry, startup provider selection and the delete-local-model fallback. Each probe could block `initialize()` on a slow or absent Ollama, and the callers could disagree about whether local AI was usable (DW-395).

## Decision

`LocalAIStatusService`, owned by `AIProviderManager`, is the only Ollama prober and poller. It produces one status with eight states (`os_unsupported`, `below_memory_floor`, `not_installed`, `not_running`, `ollama_outdated`, `model_missing`, `other_model_available`, `ready`) plus the facts behind them.

- Capabilities, `canChat`, provider availability and the delete-local-model fallback derive from the cached status. Periodic retry and startup selection read the cache only, and re-select when the status changes.
- The first read runs in the background, so `initialize()` never waits on Ollama.
- `OllamaProvider` maps its own timeout to `ollama_timeout` and invalidates the status on connection, timeout and model-missing failures.
- New IPC `ai:getLocalAIStatus` (with recheck) and event `ai:localAIStatusChanged`. `ai:getOllamaStatus` stays as a no-probe adapter over the cached status, with its named schema.
- `OLLAMA_HOST` is honoured only when it is loopback, with `[::1]` allowlisted.

## Consequences

- One source of truth for "is local AI usable". UI and backend can no longer disagree.
- Consumers must treat the status as possibly stale and read it on mount, because the startup event may be dropped.
- Anything that wants fresh data must call `invalidate()` or recheck. It must not probe Ollama directly.
- `isLocalAIReady` is removed. Callers use `canChat()`.

## Alternatives considered

Per-caller probing (the prior state) was rejected because it gave divergent answers and blocked startup. A renderer-side status cache was rejected because the main process owns the provider-selection decisions that depend on the status.
