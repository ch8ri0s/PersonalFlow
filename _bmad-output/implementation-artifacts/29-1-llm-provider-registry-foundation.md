# Story 29.1: LLM Provider Registry Foundation

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a developer,
I want a multi-tier LLM provider registry using Vercel AI SDK alongside the existing AIProviderManager,
So that text generation tasks can route to the best available provider (Ollama, Claude, or OpenAI) without affecting the existing embedding pipeline.

## Acceptance Criteria

1. **Given** the application starts **When** the LLM provider registry initializes **Then** it registers Ollama, Anthropic, and OpenAI providers based on available configuration (API keys, Ollama reachability) **And** the existing `AIProviderManager` continues to work unchanged for embeddings **And** `npm run typecheck` and `npm run lint` pass with zero errors

2. **Given** the Ollama provider is registered **When** Ollama is not running on localhost:11434 **Then** the provider reports as unavailable **And** no error is thrown — unavailability is handled gracefully

3. **Given** a cloud provider (Anthropic or OpenAI) is registered **When** no API key is configured for that provider **Then** the provider is not added to the registry **And** no cloud-related network requests are made

4. **Given** the registry has multiple available providers **When** `selectModel(task)` is called **Then** it returns the best available model following the priority: user preference > Ollama (if running) > Anthropic (if API key + consent) > OpenAI (if API key + consent) > Mistral (if API key + consent) > null (fall back to existing Gemma-3-1B-IT path via `AIProviderManager` + `TransformersProvider`). Each cloud provider requires its own per-provider consent (`ai_cloud_anthropic`, `ai_cloud_openai`, `ai_cloud_mistral`) — there is no single global cloud-consent flag.

## Tasks / Subtasks

- [ ] Task 1: Add npm dependencies (AC: #1)
  - [ ] 1.1: `npm install ai@^6 @ai-sdk/anthropic @ai-sdk/openai @ai-sdk/mistral ai-sdk-ollama`
  - [ ] 1.2: Verify `npm run typecheck` still passes after adding deps
  - [ ] 1.3: Verify total bundle size impact is acceptable (~260KB added — Mistral adapter adds ~30KB on top of the original ~230KB for anthropic + openai + ollama)

- [ ] Task 2: Create LLM type definitions (AC: #1, #4)
  - [ ] 2.1: Create `src/services/ai/llm-types.ts` with `LLMConfig`, `LLMTier`, task routing types
  - [ ] 2.2: Define `LLMTask` union type: `'query' | 'extraction' | 'dedup' | 'chat'`
  - [ ] 2.3: Define `LLMConfig` interface with `ollamaUrl`, `anthropicApiKey`, `openaiApiKey`, `mistralApiKey`, `preferredTier` (note: per-provider consent is NOT a config field — it lives in `ConsentService` as `Consent` entities and is checked at `selectModel()` time)
  - [ ] 2.4: Define `LLMTier` enum: `LOCAL_OLLAMA = 'ollama'`, `CLOUD_ANTHROPIC = 'anthropic'`, `CLOUD_OPENAI = 'openai'`, `CLOUD_MISTRAL = 'mistral'`

- [ ] Task 3: Create LLMProviderRegistry (AC: #1, #2, #3, #4)
  - [ ] 3.1: Create `src/services/ai/LLMProviderRegistry.ts`
  - [ ] 3.2: Use `createProviderRegistry` from `ai` package to register available providers
  - [ ] 3.3: Register `ai-sdk-ollama` (Tier 2: local) — always registered, may not be running
  - [ ] 3.4: Conditionally register `@ai-sdk/anthropic`, `@ai-sdk/openai`, and `@ai-sdk/mistral` (Tier 3: cloud) only when their API keys are present AND their per-provider consent is granted
  - [ ] 3.5: Implement `getModel(modelId: string)` — returns a `LanguageModelV2` from registry
  - [ ] 3.6: Implement `selectModel(task: LLMTask)` — returns best available model ID or null
  - [ ] 3.7: Implement `isOllamaAvailable()` — HTTP health check to `localhost:11434`
  - [ ] 3.8: Implement `getAvailableTiers()` — returns list of currently reachable tiers
  - [ ] 3.9: Implement `updateConfig(config: Partial<LLMConfig>)` — reconfigure without restart (for when user adds API key in Settings)

- [ ] Task 4: Load cloud credentials, consent, and preferences from authoritative sources (AC: #3)
  - [ ] 4.1: Inject `SecureConfigService`, `ConsentService`, and `SettingsService` into `LLMProviderRegistry` constructor (DI; no singleton imports)
  - [ ] 4.2: Read Anthropic API key via `secureConfigService.getIntegrationCredentials('anthropic')` → `access_token`. Treat missing/null as "not configured".
  - [ ] 4.3: Read OpenAI API key via `secureConfigService.getIntegrationCredentials('openai')` → `access_token`. Treat missing/null as "not configured".
  - [ ] 4.3a: Read Mistral API key via `secureConfigService.getIntegrationCredentials('mistral')` → `access_token`. Treat missing/null as "not configured".
  - [ ] 4.4: Read per-provider cloud consent via `consentService.hasConsent('ai_cloud_anthropic')`, `consentService.hasConsent('ai_cloud_openai')`, and `consentService.hasConsent('ai_cloud_mistral')`. A provider is eligible ONLY when BOTH an API key exists AND the matching consent entity is granted. **NOTE**: the `ai_cloud_anthropic` / `ai_cloud_openai` / `ai_cloud_mistral` values are added to the `IntegrationType` union by Story 29-2. If 29-2 has not landed, use a temporary type cast with a TODO comment pointing at 29-2.
  - [ ] 4.5: Read user tier preference via `settingsService.getSetting('ai.preferredTier')`, default `'auto'`.
  - [ ] 4.6: Read `ai.localModelDeleted` via `settingsService.getSetting('ai.localModelDeleted')`, default `false`. The registry itself does not manage the local model; the flag is relevant for logging and for future stories (29-5).
  - [ ] 4.7: Pass the resolved config to `LLMProviderRegistry` — registry must NEVER store plaintext keys beyond what's needed to construct the AI SDK provider clients.
  - [ ] 4.8: Handle all missing/unavailable cases gracefully — registry works with zero cloud providers (Ollama-only or empty).
  - [ ] 4.9: If `safeStorage.isEncryptionAvailable()` returns false on the current platform, log a warning and do NOT register any cloud providers (API keys cannot be trusted in memory-only storage).

- [ ] Task 5: Wire into initialization (AC: #1)
  - [ ] 5.1: Add `LLMProviderRegistry` initialization to `src/electron/initialization/intelligence-services.ts`
  - [ ] 5.2: Initialize AFTER `AIProviderManager` (existing flow unchanged)
  - [ ] 5.3: Log initialization status: which tiers are available
  - [ ] 5.4: Export `llmRegistry` from initialization return object for downstream consumers

- [ ] Task 6: Unit tests (AC: #1, #2, #3, #4)
  - [ ] 6.1: Test registry creation with all providers configured (Ollama reachable + all three cloud API keys + all three cloud consents granted)
  - [ ] 6.2: Test registry creation with no API keys → Ollama only
  - [ ] 6.3: Test registry creation with no providers at all → graceful empty state; `selectModel()` returns `null`
  - [ ] 6.4: Test `selectModel` priority: user preference > Ollama > Anthropic > OpenAI > Mistral > null
  - [ ] 6.5: Test `selectModel` skips Anthropic when `consentService.hasConsent('ai_cloud_anthropic')` returns `false` even if API key exists
  - [ ] 6.6: Test `selectModel` skips OpenAI when `consentService.hasConsent('ai_cloud_openai')` returns `false`
  - [ ] 6.6a: Test `selectModel` skips Mistral when `consentService.hasConsent('ai_cloud_mistral')` returns `false`
  - [ ] 6.6b: Test `selectModel` returns Mistral when only Mistral is configured + consented (verifies Mistral is a first-class cloud provider, not an afterthought)
  - [ ] 6.7: Test `selectModel` skips ALL cloud providers when `safeStorage.isEncryptionAvailable()` is false
  - [ ] 6.8: Test `isOllamaAvailable` returns `false` when Ollama is not running (mock HTTP fetch rejection / 5xx)
  - [ ] 6.9: Test `isOllamaAvailable` returns `true` when Ollama responds 200 to `/api/tags`
  - [ ] 6.10: Test `isOllamaAvailable` does NOT throw on any network/timeout error (deletion guard in 29-4 depends on this)
  - [ ] 6.11: Test `getAvailableTiers()` reflects real-time state (not stale cache > 5s old)
  - [ ] 6.12: Test `updateConfig` re-registers providers when an API key is added at runtime (no restart required)
  - [ ] 6.13: Test `updateConfig` removes a provider when its consent is revoked at runtime
  - [ ] 6.14: Verify `AIProviderManager` is completely unaffected — assert no imports from LLMProviderRegistry
  - [ ] 6.15: Test that `ai.localModelDeleted = true` does not affect registry behavior (registry manages tier 2/3 only, not the local SLM)

## Dev Notes

### CRITICAL: This is ADDITIVE — zero changes to existing AI code

The `LLMProviderRegistry` lives alongside `AIProviderManager`. They are independent systems:

| System                 | Purpose                                                                | Scope                                     | This Story       |
| ---------------------- | ---------------------------------------------------------------------- | ----------------------------------------- | ---------------- |
| `AIProviderManager`    | Embeddings + entity extraction + dedup (current)                       | `src/services/ai/AIProviderManager.ts`    | **DO NOT TOUCH** |
| `TransformersProvider` | Gemma-3-1B-IT (text) + all-MiniLM-L6-v2 (embeddings) in UtilityProcess | `src/services/ai/TransformersProvider.ts` | **DO NOT TOUCH** |
| `OllamaProvider`       | Ollama chat + extraction (existing)                                    | `src/services/ai/OllamaProvider.ts`       | **DO NOT TOUCH** |
| `LLMProviderRegistry`  | Multi-tier LLM text generation (NEW)                                   | `src/services/ai/LLMProviderRegistry.ts`  | **CREATE**       |
| `llm-types.ts`         | LLM config, tier, and task types (NEW)                                 | `src/services/ai/llm-types.ts`            | **CREATE**       |

The embedding pipeline (`all-MiniLM-L6-v2` via Transformers.js → 384-dim BLOBs in SQLite) is **completely out of scope**. The registry only handles text generation routing.

### Existing AI Architecture (Do Not Break)

```
Current flow (UNCHANGED):
  AIProviderManager
  ├── TransformersProvider → onnx-community/gemma-3-1b-it-ONNX (text, q4) + Xenova/all-MiniLM-L6-v2 (embeddings, 384-dim)
  └── OllamaProvider → configurable models (text + chat)
  ↓ used by
  IntelligenceServiceFacade → EntityExtractionService, DuplicationIntelligenceService, EmbeddingService

New flow (ADDITIVE):
  LLMProviderRegistry (Vercel AI SDK)
  ├── ollama → ai-sdk-ollama (Tier 2: local)
  ├── anthropic → @ai-sdk/anthropic (Tier 3: cloud, if API key + consent)
  ├── openai → @ai-sdk/openai (Tier 3: cloud, if API key + consent)
  └── mistral → @ai-sdk/mistral (Tier 3: cloud, if API key + consent)
  ↓ consumed by future stories
  Story 29.2 → Privacy middleware
  Story 29.3 → NL→KG query service (first consumer)
```

### Key Implementation Details

**Vercel AI SDK v6 `createProviderRegistry` pattern:**

```typescript
import { createProviderRegistry } from 'ai';
import { anthropic } from '@ai-sdk/anthropic';
import { openai } from '@ai-sdk/openai';
import { mistral } from '@ai-sdk/mistral';
import { createOllama } from 'ai-sdk-ollama';

const providers: Record<string, any> = {};
providers.ollama = createOllama({
  baseURL: config.ollamaUrl ?? 'http://localhost:11434/api',
});

// Cloud providers: registered only when BOTH API key is present AND the
// matching per-provider consent (Consent entity via ConsentService) is granted.
if (config.anthropicApiKey && anthropicConsentGranted) {
  providers.anthropic = anthropic;
}
if (config.openaiApiKey && openaiConsentGranted) {
  providers.openai = openai;
}
if (config.mistralApiKey && mistralConsentGranted) {
  providers.mistral = mistral;
}

const registry = createProviderRegistry(providers);
const model = registry.languageModel('ollama:llama3');
```

**Model selection priority logic:**

```typescript
async selectModel(task: LLMTask): Promise<string | null> {
  // 1. User preference (if configured and available)
  if (this.config.preferredTier) { /* check availability, return if ok */ }
  // 2. Ollama (if running locally)
  if (await this.isOllamaAvailable()) return 'ollama:llama3';
  // 3. Cloud (each provider: API key present + per-provider consent granted)
  if (this.config.anthropicApiKey && await this.hasConsent('ai_cloud_anthropic'))
    return 'anthropic:claude-sonnet-4-20250514';
  if (this.config.openaiApiKey && await this.hasConsent('ai_cloud_openai'))
    return 'openai:gpt-4o-mini';
  if (this.config.mistralApiKey && await this.hasConsent('ai_cloud_mistral'))
    return 'mistral:mistral-large-latest';
  // 4. null → caller falls back to existing Gemma-3-1B-IT path via AIProviderManager
  return null;
}
```

**Ollama health check:**

```typescript
async isOllamaAvailable(): Promise<boolean> {
  try {
    const resp = await fetch(
      `${this.config.ollamaUrl ?? 'http://localhost:11434'}/api/tags`,
      { signal: AbortSignal.timeout(2000) }
    );
    return resp.ok;
  } catch {
    return false;
  }
}
```

### Credential Storage & Consent — Authoritative Patterns

**CORRECTED** (previous spec was wrong): LLM API keys are NOT stored via `SettingsService`. They follow the existing **SecureConfigService → PlatformSecureStorage → Electron safeStorage** pattern used by Gmail/LinkedIn OAuth tokens. Plaintext keys NEVER cross the IPC boundary to the renderer.

**Credential storage** (use `SecureConfigService` — `src/services/kg/SecureConfigService.ts`):

```typescript
// Store (called only by main process from 29-4's IPC handler)
await secureConfigService.storeIntegrationCredentials('anthropic', {
  access_token: apiKeyValue, // reusing the OAuth tokens shape for uniformity
});
await secureConfigService.storeIntegrationCredentials('openai', {
  access_token: apiKeyValue,
});

// Retrieve (main process only, for making provider calls)
const creds = await secureConfigService.getIntegrationCredentials('anthropic');
const anthropicKey = creds?.access_token ?? null;

// Presence check (renderer-safe, returns boolean only)
const hasKey =
  (await secureConfigService.getIntegrationCredentials('anthropic')) !== null;

// Delete
await secureConfigService.deleteIntegrationCredentials('anthropic');
```

Backend: Electron `safeStorage` → macOS Keychain / Windows DPAPI / Linux Secret Service. Encrypted file at `<userData>/credentials.enc`. If `safeStorage.isEncryptionAvailable()` returns false, credentials fall back to in-memory only — the registry must degrade gracefully (treat as no cloud provider).

**Consent** (use `ConsentService` — `src/services/kg/privacy/ConsentService.ts`):

Consent is stored as a `Consent` entity in the knowledge graph, not as a loose settings key. Story 29-2 extends the `IntegrationType` union to include per-provider AI values:

```typescript
// In src/services/kg/privacy/ConsentService.ts — existing union, to be extended by 29-2:
export type IntegrationType =
  | 'gmail'
  | 'mac_contacts'
  | 'linkedin'
  | 'ai_cloud_anthropic' // NEW (added by 29-2)
  | 'ai_cloud_openai' // NEW (added by 29-2)
  | 'ai_cloud_mistral'; // NEW (added by 29-2)

// Check at registry selectModel() time:
const anthropicConsent = await consentService.hasConsent('ai_cloud_anthropic');
if (anthropicConsent.ok && anthropicConsent.value) {
  /* allow anthropic */
}
```

`grantConsent()` / `revokeConsent()` automatically write audit log entries via `AuditLogService`, so no additional audit wiring is needed for consent changes.

**Non-sensitive preferences** (use `SettingsService.updateSetting()` / `getSetting()`):

- `ai.preferredTier` — `'auto' | 'ollama' | 'anthropic' | 'openai' | 'mistral'`, default `'auto'`
- `ai.localModelDeleted` — boolean, default `false` (set by 29-4 after in-app SLM deletion)

These keys don't exist yet. Story 29-4 creates the UI for `preferredTier`. For this story (29-1), read them with safe defaults.

**Summary of storage routing:**

| Data                                      | Storage                                    | Why                           |
| ----------------------------------------- | ------------------------------------------ | ----------------------------- |
| Anthropic / OpenAI / Mistral API keys     | `SecureConfigService` (safeStorage)        | Secret; OS keystore-backed    |
| Cloud provider consent (per prov., all 3) | `ConsentService` (KG Consent entity)       | Auditable; per-integration    |
| User tier preference                      | `SettingsService` (`ai.preferredTier`)     | Non-sensitive user preference |
| Local model deletion flag                 | `SettingsService` (`ai.localModelDeleted`) | Non-sensitive app state       |

### Contract with Story 29.4 (Local Model Deletion Guard)

Story 29-4 adds a feature allowing users to delete the bundled in-app SLM (`onnx-community/gemma-3-1b-it-ONNX`, ~700MB) to reclaim disk once they have Ollama or a cloud provider working. That feature's safety gate calls `LLMProviderRegistry.isOllamaAvailable()` at deletion time as the authoritative check for whether the Ollama fallback is usable. **Implications for this story**:

- `isOllamaAvailable()` MUST be robust (do not throw; return `false` on any error) — a thrown exception would bypass the deletion guard.
- `getAvailableTiers()` MUST reflect real-time state (do not cache results beyond a few seconds) so 29-4 sees an accurate picture.
- `selectModel(task)` MUST return `null` cleanly when no provider is available — callers rely on the null contract to surface a user-visible error instead of throwing.
- Do NOT make the registry assume the in-app SLM is always present. The registry only manages Tier-2/Tier-3 providers and has no dependency on the Transformers.js text model existing on disk.

### File Locations

| New File                                             | Purpose                            |
| ---------------------------------------------------- | ---------------------------------- |
| `src/services/ai/LLMProviderRegistry.ts`             | Main registry class                |
| `src/services/ai/llm-types.ts`                       | Types: LLMConfig, LLMTier, LLMTask |
| `tests/unit/services/ai/LLMProviderRegistry.test.ts` | Unit tests                         |

Modified files:

- `src/services/ai/index.ts` — add exports for new files
- `src/electron/initialization/intelligence-services.ts` — add LLMProviderRegistry init
- `package.json` — new dependencies

### Naming Convention Compliance

Backend code (this story is entirely backend): use `snake_case` for DB fields, `camelCase` for TypeScript. All new code is TypeScript, so `camelCase` throughout:

- `LLMProviderRegistry` (class)
- `selectModel` (method)
- `isOllamaAvailable` (method)
- `cloudConsented` (config property)
- `anthropicApiKey` (config property)

### Testing Strategy

Mock the `ai` package at module level (same pattern as `better-sqlite3` mocking in vitest.setup.ts):

```typescript
vi.mock('ai', () => ({
  createProviderRegistry: vi.fn(() => ({
    languageModel: vi.fn((id: string) => ({ modelId: id })),
  })),
}));

vi.mock('@ai-sdk/anthropic', () => ({
  anthropic: { languageModel: vi.fn() },
}));

vi.mock('@ai-sdk/openai', () => ({
  openai: { languageModel: vi.fn() },
}));

vi.mock('ai-sdk-ollama', () => ({
  createOllama: vi.fn(() => ({ languageModel: vi.fn() })),
}));
```

For Ollama availability, mock `globalThis.fetch`:

```typescript
vi.spyOn(globalThis, 'fetch').mockResolvedValue(
  new Response(JSON.stringify({ models: [] }), { status: 200 })
);
```

### Project Structure Notes

- New files go in `src/services/ai/` — same directory as existing `AIProviderManager.ts`
- Tests go in `tests/unit/services/ai/` — same directory as existing `AIProviderManager.fallback.test.ts`
- This follows the established pattern where AI service code lives in `src/services/ai/` and intelligence domain logic in `src/services/kg/intelligence/`

### Dependencies Versions (as of 2026-03-16)

| Package             | Version              | Purpose                                                                         |
| ------------------- | -------------------- | ------------------------------------------------------------------------------- |
| `ai`                | ^6.0.72              | Core SDK: `createProviderRegistry`, `generateText`, `generateObject`            |
| `@ai-sdk/anthropic` | latest               | Claude provider (Tier 3)                                                        |
| `@ai-sdk/openai`    | latest               | OpenAI provider (Tier 3)                                                        |
| `ai-sdk-ollama`     | ^3.0 (for AI SDK v6) | Ollama provider (Tier 2) — by jagreehal, built on official `ollama` npm package |

**NOT needed**: `@built-in-ai/transformers-js` — embeddings stay on existing pipeline.

### References

- [Source: _bmad-output/planning-artifacts/research/technical-llm-provider-abstraction-research-2026-03-16.md] — Full research document with library comparison, architecture patterns, and migration strategy
- [Source: _bmad-output/planning-artifacts/epics/epic-29-multi-tier-llm-provider.md#Epic 29] — Epic definition and all 5 stories
- [Source: src/services/ai/AIProviderManager.ts] — Existing provider manager (DO NOT MODIFY)
- [Source: src/services/ai/types.ts] — Existing AI types (AIProvider interface, etc.)
- [Source: src/electron/initialization/intelligence-services.ts] — Where to wire initialization
- [Source: src/services/ai/OllamaProvider.ts] — Existing Ollama integration (DO NOT MODIFY)
- [Source: AI SDK Provider Registry docs](https://ai-sdk.dev/docs/reference/ai-sdk-core/provider-registry)
- [Source: AI SDK Provider Management](https://ai-sdk.dev/docs/ai-sdk-core/provider-management)
- [Source: ai-sdk-ollama npm](https://www.npmjs.com/package/ai-sdk-ollama)

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List
