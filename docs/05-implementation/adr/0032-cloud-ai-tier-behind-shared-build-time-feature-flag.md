# ADR-0032: The cloud AI tier is withdrawn behind a shared build-time feature flag, enforced at every runtime resolution point

**Status:** Accepted
**Date:** 2026-08-10
**PR:** #753

## Context

PersonalFLOW is positioned as a privacy-focused, local-first desktop CRM, but the AI layer shipped three cloud providers (Anthropic, OpenAI, Mistral) alongside the two local ones (Ollama, embedded Transformers.js/Gemma). The product decision was to present only the local tier.

Doing that as a UI change alone would have been unsound. `src/services/ai/LLMProviderRegistry.ts` documents its resolution contract as `user preference > Ollama (local) > Anthropic > OpenAI > Mistral > null`, and cloud credentials live in `SecureConfigService`, surviving any UI change. A user who had previously saved a cloud key and set `ai.mode='cloud'` would keep that state: `loadConfig` would accept the stored mode, `loadCloudApiKeys` would decrypt the key, `createProviderRegistry` would register the provider, and `selectModel()` would return a cloud model. The app would have claimed "fully local" while continuing to send contact data to a third party — reached on the happy path, with no bypass and no user action.

The same change also had to settle where such a flag lives. Both the renderer (settings panels) and the main process (registry, provider manager, IPC handlers) need to read it, and `check:circular` (madge) forbids introducing a cycle to do so.

## Decision

Introduce `src/shared/featureFlags.ts` as a **dependency-free leaf module** — no imports, so any layer may consult it — exporting the build-time constant `CLOUD_AI_PROVIDERS_ENABLED = false`. This establishes the convention for cross-process product flags in PersonalFLOW: a shared leaf constant, not a settings row and not a per-layer duplicate.

Withdrawal of the tier is enforced **at every point in the runtime resolution chain**, each independently fail-closed, rather than at the render layer:

1. **Stored-preference parse** — `LLMProviderRegistry.loadConfig` and `AIProviderManager.loadModeFromSettings` coerce a stored `ai.mode === 'cloud'` to `'local'` explicitly, rather than leaving it to the unknown-value `else` branch.
2. **Credential read** — `loadCloudApiKeys` returns nulls, so no cloud secret is ever decrypted into memory.
3. **Provider construction** — `createProviderRegistry` registers no cloud tier regardless of key or consent state.
4. **Model selection** — `selectModel()` returns `null` (falling through to the in-app SLM) on the cloud branch; unreachable given (1), kept as defense in depth.
5. **Runtime reconfiguration** — the config-update path nulls any incoming cloud key, so a later write cannot re-introduce one.

The IPC layer mirrors this: `ai:saveApiKey` / `ai:testConnection` refuse cloud provider requests, and a stored cloud key no longer counts as the fallback that permits deleting the local model.

**Stored credentials are not deleted, only made unreachable.** Flipping the flag restores the user's previous configuration.

Two adjacent fail-open gates were closed in the same change on the same principle: `src/mcp/server.ts` gated on a nonexistent `loadSettings()` behind an `as any` cast with a bare `catch` commented "default to enabled", so the "AI Agent Access" master switch did nothing. It now reads `mcp_enabled` through `readMcpEnabled()` in `src/mcp/consent.ts`, which throws when the setting is unreadable; the server refuses to serve when disabled *or* unreadable. The inert `ai.openaiApiKey` field (written to the KG, read by nothing) was removed from `AISettingsPanel`.

## Consequences

- The "fully local" claim is now enforceable rather than presentational, and testable by the assertion that with a stored cloud key **and** `ai.mode='cloud'` no cloud call is issued.
- Extraction, dedup, and NL-query paths run entirely on `TransformersProvider` / Ollama; any future work assuming a cloud escape hatch for hard tasks has none.
- The cloud provider code, `@ai-sdk/{anthropic,openai,mistral}` dependencies, and their tiers remain in the tree, gated but not deleted. This keeps re-enablement a one-line change (plus un-skipping the cloud e2e specs in `tests/e2e/settings/settings-ai-mode.spec.ts`) at the cost of carrying dead-while-off code and its dependencies.
- Because the flag is build-time, per-user or per-build variation is not possible without a follow-up change; a settings-backed flag would have to re-derive all five enforcement points.
- `src/shared/featureFlags.ts` must stay import-free. Any future flag added there inherits that constraint, and violating it surfaces as a `check:circular` failure rather than a compile error.
- Future capability withdrawals should follow the same audit: enumerate every site that can *produce* the withdrawn capability (preference parse, credential load, construction, selection, reconfiguration), not the sites that display it.

## Alternatives considered

- **Hide the cloud options in the renderer only.** Rejected: leaves stored credentials live and the registry's fallback chain intact — the failure the change exists to prevent.
- **Delete stored cloud credentials on upgrade.** Rejected: destructive and irreversible, which is not what a feature flag means; unreachable-but-preserved gives the same runtime guarantee with a reversible path.
- **Remove the cloud provider code and dependencies outright.** Rejected for now: re-enablement would become a re-implementation rather than a flag flip, and the tier is a product decision that may be revisited.
- **Back the switch with a settings row instead of a build-time constant.** Rejected: a runtime-writable value makes the local-only posture a per-install accident and adds a read (and a fail-open risk) at each of the five enforcement points — exactly the shape that made the MCP master gate fail open.
