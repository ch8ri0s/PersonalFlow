// SPDX-License-Identifier: EUPL-1.2
/**
 * Feature flags shared between the main process, services, and the renderer.
 *
 * This module must stay a dependency-free leaf (no imports) so any layer can
 * consult it without creating circular dependencies (`check:circular`).
 */

/**
 * Master switch for the cloud AI tier (Anthropic / OpenAI / Mistral).
 *
 * While `false`, PersonalFLOW presents itself as fully local:
 *
 * - **Renderer**: the Cloud mode option, API-key entry/test/masked-key UI, and
 *   token-usage display are hidden (`AIProvidersPanel.parts.tsx`,
 *   `useAIProvidersPanel.ts`).
 * - **Runtime (fail closed)**: since Story 91.1 (AD-29) no runtime code path
 *   generates on a cloud provider at all — `AIProviderManager` always routes
 *   generation to Ollama and `LLMProviderRegistry` is a stateless delegate
 *   with no cloud SDK, key or consent read. IPC handlers
 *   `ai:saveApiKey` / `ai:testConnection` refuse cloud provider requests, and
 *   a stored cloud key no longer counts as a fallback that would allow
 *   deleting the local model (`aiProviderHandlers.ts`).
 * - Stored credentials are NOT deleted — they are simply unreachable, so
 *   re-enabling restores the previous configuration.
 *
 * Ollama (local daemon), the embedded Transformers.js model, and the MCP/CLI
 * surface are unaffected.
 *
 * Re-enabling the cloud tier is this one-line change (plus un-skipping the
 * cloud e2e specs in `tests/e2e/settings/settings-ai-mode.spec.ts`).
 */
export const CLOUD_AI_PROVIDERS_ENABLED = false;
