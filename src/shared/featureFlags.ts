// SPDX-License-Identifier: EUPL-1.2
/**
 * Feature flags shared between the main process and services.
 *
 * This module must stay a dependency-free leaf (no imports) so any layer can
 * consult it without creating circular dependencies (`check:circular`).
 */

/**
 * Fail-closed guard for the retired cloud AI tier (Anthropic / OpenAI /
 * Mistral). It is NOT a product switch: never flip it to `true`.
 *
 * PersonalFLOW offers no cloud AI (AD-29). Since Story 91.1 generation runs
 * only on Ollama through `AIProviderManager`, and since Story 91.3 the
 * renderer has no cloud UI at all (no mode choice, API-key entry, consent or
 * usage card) and does not read this flag, and the cloud provider SDKs are
 * no longer dependencies. Flipping it would restore no feature.
 *
 * What it still does: the backend cloud-key IPC handlers that remain
 * registered (`ai:saveApiKey` / `ai:testConnection` in
 * `aiProviderHandlers.ts`) refuse cloud requests with
 * `CLOUD_AI_PROVIDERS_DISABLED`, and a stored cloud key never counts as a
 * fallback that would allow deleting the local model.
 *
 * Stored credentials and settings are NOT deleted; they are simply
 * unreachable.
 */
export const CLOUD_AI_PROVIDERS_ENABLED = false;
