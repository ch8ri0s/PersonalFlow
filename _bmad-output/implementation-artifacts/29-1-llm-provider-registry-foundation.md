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

4. **Given** the registry has multiple available providers **When** `selectModel(task)` is called **Then** it returns the best available model following the priority: user preference > Ollama (if running) > Cloud (if consented) > null (fall back to existing Flan-T5/Gemma path)

## Tasks / Subtasks

- [ ] Task 1: Add npm dependencies (AC: #1)
  - [ ] 1.1: `npm install ai@^6 @ai-sdk/anthropic @ai-sdk/openai ai-sdk-ollama`
  - [ ] 1.2: Verify `npm run typecheck` still passes after adding deps
  - [ ] 1.3: Verify total bundle size impact is acceptable (~230KB added)

- [ ] Task 2: Create LLM type definitions (AC: #1, #4)
  - [ ] 2.1: Create `src/services/ai/llm-types.ts` with `LLMConfig`, `LLMTier`, task routing types
  - [ ] 2.2: Define `LLMTask` union type: `'query' | 'extraction' | 'dedup' | 'chat'`
  - [ ] 2.3: Define `LLMConfig` interface with `ollamaUrl`, `anthropicApiKey`, `openaiApiKey`, `cloudConsented`, `preferredTier`
  - [ ] 2.4: Define `LLMTier` enum: `LOCAL_OLLAMA = 'ollama'`, `CLOUD_ANTHROPIC = 'anthropic'`, `CLOUD_OPENAI = 'openai'`

- [ ] Task 3: Create LLMProviderRegistry (AC: #1, #2, #3, #4)
  - [ ] 3.1: Create `src/services/ai/LLMProviderRegistry.ts`
  - [ ] 3.2: Use `createProviderRegistry` from `ai` package to register available providers
  - [ ] 3.3: Register `ai-sdk-ollama` (Tier 2: local) — always registered, may not be running
  - [ ] 3.4: Conditionally register `@ai-sdk/anthropic` and `@ai-sdk/openai` (Tier 3: cloud) only when API keys present
  - [ ] 3.5: Implement `getModel(modelId: string)` — returns a `LanguageModelV2` from registry
  - [ ] 3.6: Implement `selectModel(task: LLMTask)` — returns best available model ID or null
  - [ ] 3.7: Implement `isOllamaAvailable()` — HTTP health check to `localhost:11434`
  - [ ] 3.8: Implement `getAvailableTiers()` — returns list of currently reachable tiers
  - [ ] 3.9: Implement `updateConfig(config: Partial<LLMConfig>)` — reconfigure without restart (for when user adds API key in Settings)

- [ ] Task 4: Load cloud API keys from settings (AC: #3)
  - [ ] 4.1: Read `ai.anthropic.apiKey` and `ai.openai.apiKey` from `kg:settings:get` via existing `SettingsService`
  - [ ] 4.2: Read `ai.cloudConsented` boolean from settings
  - [ ] 4.3: Pass loaded config to `LLMProviderRegistry` constructor
  - [ ] 4.4: Handle missing keys gracefully — registry works with zero cloud providers

- [ ] Task 5: Wire into initialization (AC: #1)
  - [ ] 5.1: Add `LLMProviderRegistry` initialization to `src/electron/initialization/intelligence-services.ts`
  - [ ] 5.2: Initialize AFTER `AIProviderManager` (existing flow unchanged)
  - [ ] 5.3: Log initialization status: which tiers are available
  - [ ] 5.4: Export `llmRegistry` from initialization return object for downstream consumers

- [ ] Task 6: Unit tests (AC: #1, #2, #3, #4)
  - [ ] 6.1: Test registry creation with all providers configured
  - [ ] 6.2: Test registry creation with no API keys (Ollama only)
  - [ ] 6.3: Test registry creation with no providers at all (graceful empty state)
  - [ ] 6.4: Test `selectModel` priority: Ollama > Cloud > null
  - [ ] 6.5: Test `selectModel` skips cloud when `cloudConsented` is false
  - [ ] 6.6: Test `isOllamaAvailable` returns false when Ollama is not running (mock HTTP)
  - [ ] 6.7: Test `isOllamaAvailable` returns true when Ollama responds (mock HTTP)
  - [ ] 6.8: Test `updateConfig` re-registers providers when API key is added
  - [ ] 6.9: Verify `AIProviderManager` is completely unaffected — mock-check no changes to its interface

## Dev Notes

### CRITICAL: This is ADDITIVE — zero changes to existing AI code

The `LLMProviderRegistry` lives alongside `AIProviderManager`. They are independent systems:

| System                 | Purpose                                            | Scope                                     | This Story       |
| ---------------------- | -------------------------------------------------- | ----------------------------------------- | ---------------- |
| `AIProviderManager`    | Embeddings + entity extraction + dedup (current)   | `src/services/ai/AIProviderManager.ts`    | **DO NOT TOUCH** |
| `TransformersProvider` | Flan-T5 text + MiniLM embeddings in UtilityProcess | `src/services/ai/TransformersProvider.ts` | **DO NOT TOUCH** |
| `OllamaProvider`       | Ollama chat + extraction (existing)                | `src/services/ai/OllamaProvider.ts`       | **DO NOT TOUCH** |
| `LLMProviderRegistry`  | Multi-tier LLM text generation (NEW)               | `src/services/ai/LLMProviderRegistry.ts`  | **CREATE**       |
| `llm-types.ts`         | LLM config, tier, and task types (NEW)             | `src/services/ai/llm-types.ts`            | **CREATE**       |

The embedding pipeline (`all-MiniLM-L6-v2` via Transformers.js → 384-dim BLOBs in SQLite) is **completely out of scope**. The registry only handles text generation routing.

### Existing AI Architecture (Do Not Break)

```
Current flow (UNCHANGED):
  AIProviderManager
  ├── TransformersProvider → Flan-T5-base (text) + all-MiniLM-L6-v2 (embeddings)
  └── OllamaProvider → configurable models (text + chat)
  ↓ used by
  IntelligenceServiceFacade → EntityExtractionService, DuplicationIntelligenceService, EmbeddingService

New flow (ADDITIVE):
  LLMProviderRegistry (Vercel AI SDK)
  ├── ollama → ai-sdk-ollama (Tier 2: local)
  ├── anthropic → @ai-sdk/anthropic (Tier 3: cloud, if API key)
  └── openai → @ai-sdk/openai (Tier 3: cloud, if API key)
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
import { createOllama } from 'ai-sdk-ollama';

const providers: Record<string, any> = {};
providers.ollama = createOllama({
  baseURL: config.ollamaUrl ?? 'http://localhost:11434/api',
});

if (config.anthropicApiKey) {
  providers.anthropic = anthropic;
}
if (config.openaiApiKey) {
  providers.openai = openai;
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
  // 3. Cloud (if consented + API key present)
  if (this.config.cloudConsented && this.config.anthropicApiKey)
    return 'anthropic:claude-sonnet-4-20250514';
  if (this.config.cloudConsented && this.config.openaiApiKey)
    return 'openai:gpt-4o-mini';
  // 4. null → caller falls back to existing Flan-T5/Gemma path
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

### Settings Keys (Existing SecureConfigService Pattern)

API keys are stored encrypted via `SettingsService.updateSetting()` / `SettingsService.getSetting()`:

- `ai.anthropic.apiKey` — Anthropic API key (encrypted)
- `ai.openai.apiKey` — OpenAI API key (encrypted)
- `ai.cloudConsented` — boolean, default `false`
- `ai.preferredTier` — `'auto' | 'ollama' | 'anthropic' | 'openai'`, default `'auto'`

These settings don't exist yet. Story 29.4 creates the UI. For this story, just read them — if missing, treat as empty/false.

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
- [Source: _bmad-output/planning-artifacts/epics.md#Epic 29] — Epic definition and all 5 stories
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
