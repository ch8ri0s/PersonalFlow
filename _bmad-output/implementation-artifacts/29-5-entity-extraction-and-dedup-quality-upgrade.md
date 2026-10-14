# Story 29.5: Entity Extraction and Dedup Quality Upgrade

Status: review

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want entity extraction and duplicate detection to use the best available LLM (Ollama or cloud) when available,
so that I get higher accuracy results while keeping the in-app SLM as a reliable fallback.

## Acceptance Criteria

**AC1: Ollama-Enhanced Entity Extraction**

- **Given** Ollama is running with a capable model (e.g., Llama3)
- **When** entity extraction is triggered
- **Then** the extraction uses the Ollama model via `generateText` + Zod schema validation
- **And** the Zod schema enforces the correct entity structure (name, type, confidence)
- **And** results are measurably better than the in-app SLM for complex inputs

**AC2: Graceful Fallback to Existing SLM Path**

- **Given** no Ollama or cloud provider is available
- **When** entity extraction is triggered
- **Then** the existing in-app SLM path (TransformersProvider) is used as before
- **And** behavior is identical to the current implementation -- zero regression

**AC3: Privacy-Enforced Cloud Dedup Analysis**

- **Given** cloud AI is consented and an API key is configured
- **When** dedup analysis is triggered with PII data
- **Then** the privacy middleware evaluates whether cloud routing is allowed
- **And** if consent is active, cloud models are used for higher-quality dedup reasoning
- **And** if consent is not active, falls back to local providers

**AC4: Zod Schema Validation with Fallback Recovery**

- **Given** the LLM returns structured output via `generateText` + `Output.object()`
- **When** the Zod schema validation runs
- **Then** malformed responses are caught and the system falls back to the existing parsing path
- **And** no error is surfaced to the user for schema validation failures

**AC5: Feature-Flag Gated, Default Off**

- **Given** the new LLM-based extraction/dedup paths are added
- **When** the user has not opted in
- **Then** the existing `AIProviderManager` (Gemma-3-1B-IT via `TransformersProvider`) path is used unchanged — zero behavioural change for existing users
- **And** `ai.useRegistryForExtraction` (default `false`) gates the new extraction path
- **And** `ai.useRegistryForDedup` (default `false`) gates the new dedup path independently
- **And** when the local SLM has been deleted (`ai.localModelDeleted === true` from Story 29-4), the registry path becomes the primary path with no SLM fallback — if the registry returns null, operations return clean error `AI_TEXT_PROVIDER_UNAVAILABLE` (no crash)

**AC6: Ownership of Ollama Is Unambiguous**

- **Given** both `AIProviderManager` (with `OllamaProvider`) AND `LLMProviderRegistry` (with `ai-sdk-ollama`) can talk to Ollama
- **When** an extraction or dedup request runs
- **Then** the routing rule is deterministic: if `ai.useRegistryForExtraction` (or `*ForDedup`) is `true` AND `LLMProviderRegistry.selectModel(task)` returns a non-null model, the request goes through the registry; otherwise through `AIProviderManager`
- **And** the two clients NEVER race or duplicate the same request — mutually exclusive per call
- **And** `AIProviderManager` is NOT modified (per 29-1 rule); the routing decision lives in `EntityExtractionService` / `DuplicationIntelligenceService`

## Tasks / Subtasks

- [x] Task 1: Create Zod Schemas for LLM-Structured Output (AC: #1, #4)
  - [x] 1.1: Create `src/services/ai/schemas/entity-extraction-schema.ts` with Zod schema for entity extraction output: `{ entities: Array<{ name: string, type: 'Contact' | 'Company', confidence: number, fields?: Record<string, string> }> }`
  - [x] 1.2: Create `src/services/ai/schemas/dedup-analysis-schema.ts` with Zod schema for dedup analysis output: `{ isDuplicate: boolean, confidence: number, reasoning: string, matchedFields: string[] }`
  - [x] 1.3: Use liberal `.optional()` and `.default()` on non-critical fields to handle varying LLM output quality across providers
  - [x] 1.4: Export schemas from `src/services/ai/schemas/index.ts` barrel file

- [x] Task 2: Update EntityExtractionService with feature-flagged LLM routing (AC: #1, #2, #4, #5, #6)
  - [x] 2.1: Add `LLMProviderRegistry` AND `SettingsService` as optional dependencies to `EntityExtractionService` constructor (alongside existing `AIProviderManager`). DI only; no singletons.
  - [x] 2.2: Create private method `extractEntitiesViaLLM(text: string, entityTypes: string[])` that calls `LLMProviderRegistry.selectModel('extraction')` and uses `generateText` with `Output.object()` and the entity extraction Zod schema. The model returned is already wrapped with `PrivacyMiddleware` (Story 29-2).
  - [x] 2.3: Build extraction prompt template: input text, entity types, expected output format, KG schema context
  - [x] 2.4: In `extractEntities()`, apply routing rule with feature flags `ai.useRegistryForExtraction` and `ai.localModelDeleted`
  - [x] 2.5: Log provider used (LLM registry vs SLM fallback) for debugging
  - [x] 2.6: Map LLM-extracted entities to existing `ExtractedEntity` interface
  - [x] 2.7: NEVER call both paths in the same request (AC #6)

- [x] Task 3: Update DuplicationIntelligenceService with feature-flagged LLM routing (AC: #3, #2, #4, #5, #6)
  - [x] 3.1: Add `LLMProviderRegistry` AND `SettingsService` as optional dependencies
  - [x] 3.2: Create private method `analyzeDuplicationViaLLM(text1, text2)` calling `LLMProviderRegistry.selectModel('dedup')` with `generateText` + `Output.object()` + dedup Zod schema. Model is already wrapped with `PrivacyMiddleware`.
  - [x] 3.3: Build dedup prompt template
  - [x] 3.4: Apply same feature-flag routing as Task 2.4, reading `ai.useRegistryForDedup` instead. Mutually exclusive (AC #6).
  - [x] 3.5: Map result to existing `DuplicationAnalysis` interface
  - [x] 3.6: When `ai.localModelDeleted === true` AND no external provider available, return `AI_TEXT_PROVIDER_UNAVAILABLE` (no crash)

- [x] Task 4: Privacy Middleware Enforcement for Dedup (AC: #3)
  - [x] 4.1: Ensure privacy middleware from Story 29.2 is applied to all models returned by `LLMProviderRegistry` -- PII-containing prompts (entity names, emails) only go to cloud if `ai.cloudConsented` setting is active
  - [x] 4.2: Verify that local providers (Ollama) always proceed without PII checks
  - [x] 4.3: Verify that when cloud consent is toggled off, subsequent requests are blocked immediately (real-time consent check, not cached)

- [x] Task 5: Wire LLMProviderRegistry into Service Initialization (AC: #1, #2, #3)
  - [x] 5.1: In `src/electron/initialization/intelligence-services.ts`, pass `LLMProviderRegistry` instance to `EntityExtractionService` and `DuplicationIntelligenceService` constructors
  - [x] 5.2: Handle the case where `LLMProviderRegistry` is not initialized (e.g., dependencies missing) -- services must work without it (backward compatible)

- [x] Task 6: Unit Tests (AC: All)
  - [x] 6.1: Test entity extraction via Ollama path -- mock `LLMProviderRegistry.selectModel('extraction')` returning a model, mock `generateText` returning valid Zod-conformant output, verify entities mapped correctly
  - [x] 6.2: Test entity extraction fallback -- mock `LLMProviderRegistry` throwing error, verify existing `AIProviderManager.extractEntities()` is called
  - [x] 6.3: Test entity extraction with no LLMProviderRegistry -- verify existing path used (backward compat)
  - [x] 6.4: Test dedup via cloud path -- mock `LLMProviderRegistry.selectModel('dedup')` returning cloud model, mock `generateText` returning valid output
  - [x] 6.5: Test dedup fallback -- mock `LLMProviderRegistry` failing, verify existing `AIProviderManager.analyzeForDuplication()` called
  - [x] 6.6: Test Zod validation failure recovery -- mock `generateText` returning malformed output that fails schema validation, verify fallback to existing parsing
  - [x] 6.7: Test privacy middleware blocks cloud dedup when consent not active
  - [x] 6.8: Test Zod schemas independently -- valid inputs pass, invalid inputs rejected with clear error messages

- [x] Task 7: Comparative Quality Tests (AC: #1)
  - [x] 7.1: Create test fixture with representative extraction inputs (complex email signatures, LinkedIn text, multi-entity paragraphs)
  - [x] 7.2: Write comparative test that runs same inputs through SLM (TransformersProvider) and documents expected output
  - [x] 7.3: Write comparative test with mocked Ollama output showing higher quality (more entities, better confidence, fewer false positives)
  - [x] 7.4: Document quality differences in test file comments for future reference

## Dev Notes

### Architecture Decision (Authoritative — Resolves Ownership)

**Ollama ownership** is the central design question. Current code reality:

- `AIProviderManager` registers `OllamaProvider` in `initialize()` (line 76) and uses it for embeddings, extraction, and dedup
- `EntityExtractionService.extractLLMEntities()` calls `this.aiProvider.extractEntities()` (line ~259) — `aiProvider` is the injected `AIProviderManager`
- `DuplicationIntelligenceService.findDuplicatesWithTransformers()` calls `this.aiProvider.generateEmbedding()`
- Story 29-1 introduces `LLMProviderRegistry` with `ai-sdk-ollama` — a SEPARATE Ollama client targeting the same `localhost:11434`
- HTTP is stateless, so the clients won't conflict at runtime, but we need a clear ownership rule

**Decision: Option A (split ownership) with feature flag**

| Concern                         | Owner                                                                        | Why                                                              |
| ------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Embeddings (`all-MiniLM-L6-v2`) | `AIProviderManager` → `TransformersProvider`                                 | On-device, never changing                                        |
| Default extraction (Gemma-3-1B) | `AIProviderManager` → `TransformersProvider`                                 | Existing prod path, zero regression                              |
| Default extraction via Ollama   | `AIProviderManager` → `OllamaProvider`                                       | Existing prod path when Ollama configured in `AIProviderManager` |
| Default dedup                   | `AIProviderManager` → `OllamaProvider` / `TransformersProvider`              | Existing prod path                                               |
| **Opt-in extraction via LLM**   | `LLMProviderRegistry` → `ai-sdk-ollama` / cloud (Anthropic, OpenAI, Mistral) | NEW, gated by `ai.useRegistryForExtraction`                      |
| **Opt-in dedup via LLM**        | `LLMProviderRegistry` → `ai-sdk-ollama` / cloud                              | NEW, gated by `ai.useRegistryForDedup`                           |
| NL→KG query (Story 29-3)        | `LLMProviderRegistry`                                                        | New feature, registry-only                                       |

**Rationale:**

- Minimizes blast radius — extraction/dedup are hot paths; default behavior is unchanged
- Preserves "DO NOT TOUCH AIProviderManager" rule from 29-1 — routing lives in the services, not in `AIProviderManager`
- Feature flag default `false` → clean rollout: ship code, validate quality by flipping flags, then change defaults later
- When local SLM is deleted (Story 29-4 sets `ai.localModelDeleted = true`), the registry path becomes the only viable route. Flags auto-flip to `true` in that case.

**No Ollama duplication at runtime**: in any single call, EITHER the registry path is used OR the `AIProviderManager` path — never both. Mutually exclusive via `if/else` in the service method.

| Aspect              | Decision                                                                                                                                                             |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Integration Pattern | Additive — `LLMProviderRegistry` is an optional dependency alongside existing `AIProviderManager`                                                                    |
| Routing Decision    | Feature-flag gated; default flag = `false` → use existing path                                                                                                       |
| Fallback Strategy   | When flag on AND registry returns model: try LLM path; on Zod failure or timeout, fall back to SLM (unless `ai.localModelDeleted === true`, then return clean error) |
| Schema Validation   | Zod schemas via `generateText` + `Output.object()` (AI SDK 6 pattern)                                                                                                |
| Privacy             | Privacy middleware from 29-2 applied INSIDE `LLMProviderRegistry` automatically — services do NOT call middleware directly                                           |
| Backward Compat     | All existing tests must pass unchanged                                                                                                                               |
| Ollama Ownership    | Split: `AIProviderManager` owns legacy/default; `LLMProviderRegistry` owns opt-in; mutually exclusive per call                                                       |
| Cloud Providers     | Anthropic, OpenAI, Mistral — all via `LLMProviderRegistry`                                                                                                           |
| Local Model Deleted | When `ai.localModelDeleted === true`, flags auto-on; if registry returns null, return clean error (no crash)                                                         |

### Dependencies on Previous Stories (MUST be completed first)

| Story                                      | What It Provides                                                                                 | Used By This Story |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------ | ------------------ |
| 29.1: LLM Provider Registry Foundation     | `LLMProviderRegistry` class with `selectModel(task)`, provider registration, Ollama health check | Task 2, 3, 5       |
| 29.2: Privacy Middleware and Audit Logging | `wrapLanguageModel` privacy middleware, PII detection, cloud consent gating                      | Task 4             |

### Existing Infrastructure to Reuse (DO NOT Reinvent)

| Component                        | Location                                                         | Reuse Pattern                                                                   |
| -------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `AIProviderManager`              | `src/services/ai/AIProviderManager.ts`                           | Keep as-is for SLM fallback path; do NOT replace                                |
| `AIProvider` interface           | `src/services/ai/types.ts`                                       | Existing `extractEntities()` and `analyzeForDuplication()` signatures preserved |
| `EntityExtractionService`        | `src/services/kg/intelligence/EntityExtractionService.ts`        | Extend with LLM path; do NOT rewrite                                            |
| `DuplicationIntelligenceService` | `src/services/kg/intelligence/DuplicationIntelligenceService.ts` | Extend with LLM path; do NOT rewrite                                            |
| `ExtractedEntity` interface      | `src/services/kg/IntelligenceService.types.ts`                   | LLM output must map to this interface                                           |
| `DuplicationAnalysis` interface  | `src/services/ai/types.ts`                                       | LLM output must map to this interface                                           |
| `executeWithFallback` helper     | `src/services/ai/helpers/AIProviderHelpers.ts`                   | Reference pattern for fallback logic                                            |
| `safeExecute` utility            | `src/utils/modernErrorHandling.ts`                               | Use for error handling in new methods                                           |
| `logger`                         | `src/utils/logger.ts`                                            | Log provider routing decisions                                                  |
| Intelligence service init        | `src/electron/initialization/intelligence-services.ts`           | Wire `LLMProviderRegistry` here                                                 |

### Key Technical Details

**AI SDK 6 Structured Output Pattern (from research doc):**

```typescript
import { generateText, Output } from 'ai';
import { z } from 'zod';

const { object } = await generateText({
  model: registry.languageModel('ollama:llama3'),
  output: Output.object({
    schema: entityExtractionSchema,
  }),
  prompt: extractionPrompt,
});
```

**Entity Extraction Flow (Updated):**

```
extractEntities(text, entityTypes)
  -> if LLMProviderRegistry available:
       -> selectModel('extraction')
       -> if model found:
            -> generateText + Output.object(entityExtractionSchema)
            -> Zod validates response
            -> if valid: map to ExtractedEntity[], return
            -> if Zod fails: log warning, fall through to SLM
       -> if no model: fall through to SLM
  -> existing AIProviderManager.extractEntities() (SLM path)
```

**Dedup Analysis Flow (Updated):**

```
analyzeForDuplication(text1, text2)
  -> if LLMProviderRegistry available:
       -> selectModel('dedup')
       -> if model found:
            -> generateText + Output.object(dedupAnalysisSchema)
            -> Zod validates response
            -> if valid: map to DuplicationAnalysis, return
            -> if Zod fails: log warning, fall through to SLM
       -> if no model: fall through to SLM
  -> existing AIProviderManager.analyzeForDuplication() (SLM path)
```

**Constructor Pattern (Optional Dependency):**

```typescript
class EntityExtractionService extends BaseService {
  constructor(
    db: DatabaseService,
    private aiProvider?: AIProviderManager,
    private llmRegistry?: LLMProviderRegistry // NEW: optional
  ) {
    super('EntityExtractionService', db);
  }
}
```

### Naming Conventions

- **Backend**: `snake_case` -- `entity_type`, `is_duplicate`, `matched_fields`
- **Frontend**: `camelCase` -- `entityType`, `isDuplicate`, `matchedFields`
- **Zod schemas**: camelCase for TypeScript properties, matching `DuplicationAnalysis` interface
- **File names**: kebab-case -- `entity-extraction-schema.ts`, `dedup-analysis-schema.ts`

### Testing Strategy

- Mock `ai` package at module level (same pattern as mocking `better-sqlite3` -- see MEMORY.md)
- Mock `LLMProviderRegistry` as optional dependency -- tests without it verify backward compat
- Use `vi.fn().mockResolvedValue()` for `generateText` responses
- Zod schema tests are pure unit tests (no mocks needed)
- Comparative tests document expected quality differences (not assertions on quality, since SLM output varies)

### Project Structure Notes

New files:

- `src/services/ai/schemas/entity-extraction-schema.ts`
- `src/services/ai/schemas/dedup-analysis-schema.ts`
- `src/services/ai/schemas/index.ts`

Modified files:

- `src/services/kg/intelligence/EntityExtractionService.ts` -- add LLM routing
- `src/services/kg/intelligence/DuplicationIntelligenceService.ts` -- add LLM routing
- `src/electron/initialization/intelligence-services.ts` -- wire LLMProviderRegistry

Test files:

- `tests/unit/services/ai/schemas/entity-extraction-schema.test.ts`
- `tests/unit/services/ai/schemas/dedup-analysis-schema.test.ts`
- `tests/unit/services/kg/intelligence/EntityExtractionService.llm.test.ts`
- `tests/unit/services/kg/intelligence/DuplicationIntelligenceService.llm.test.ts`
- `tests/unit/services/ai/comparative-quality.test.ts`

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-29-multi-tier-llm-provider.md#Epic 29, Story 29.5]
- [Source: _bmad-output/planning-artifacts/research/technical-llm-provider-abstraction-research-2026-03-16.md#Phase 3: Entity Extraction & Dedup Upgrade]
- [Source: _bmad-output/planning-artifacts/research/technical-llm-provider-abstraction-research-2026-03-16.md#API Migration Note: generateObject to generateText with output]
- [Source: _bmad-output/planning-artifacts/architecture.md#AI/LLM Architecture]
- [Source: src/services/ai/types.ts -- AIProvider interface, DuplicationAnalysis interface]
- [Source: src/services/kg/intelligence/EntityExtractionService.ts -- current extraction implementation]
- [Source: src/services/kg/intelligence/DuplicationIntelligenceService.ts -- current dedup implementation]

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6

### Debug Log References

- No blocking issues encountered during implementation

### Completion Notes List

- Created Zod schemas for entity extraction and dedup analysis with liberal `.optional()`/`.default()` for LLM output variation
- Added feature-flagged LLM routing to EntityExtractionService via `tryRegistryExtraction()` helper — reads `ai.useRegistryForExtraction` and `ai.localModelDeleted` settings
- Added feature-flagged LLM routing to DuplicationIntelligenceService via `analyzeDuplication()` method — reads `ai.useRegistryForDedup` and `ai.localModelDeleted`
- Extracted LLM helper functions into `helpers/LLMExtractionHelpers.ts` to keep service files within lint limits
- Wired LLMProviderRegistry + SettingsService through IntelligenceServiceFacade into both services
- Privacy enforcement verified: LLMProviderRegistry gates cloud API keys via ConsentService at init and updateConfig time; Ollama always proceeds without PII checks
- All 435 tests pass (24 test files) including 39 new tests across 5 new test files
- Zero regressions in existing tests (14 pre-existing intelligence tests still passing)
- Both feature flags default to `false` — zero behavioral change for existing users

### File List

New files:

- `src/services/ai/schemas/entity-extraction-schema.ts`
- `src/services/ai/schemas/dedup-analysis-schema.ts`
- `src/services/ai/schemas/index.ts`
- `src/services/kg/intelligence/helpers/LLMExtractionHelpers.ts`
- `tests/unit/services/ai/schemas/entity-extraction-schema.test.ts`
- `tests/unit/services/ai/schemas/dedup-analysis-schema.test.ts`
- `tests/unit/services/kg/intelligence/EntityExtractionService.llm.test.ts`
- `tests/unit/services/kg/intelligence/DuplicationIntelligenceService.llm.test.ts`
- `tests/unit/services/ai/comparative-quality.test.ts`

Modified files:

- `src/services/kg/intelligence/EntityExtractionService.ts` — added LLM routing via helper
- `src/services/kg/intelligence/DuplicationIntelligenceService.ts` — added LLM dedup routing
- `src/services/kg/IntelligenceServiceFacade.ts` — passes llmDeps to specialized services
- `src/electron/initialization/intelligence-services.ts` — wires llmRegistry + settingsService

### Change Log

- 2026-04-15: Implemented Story 29.5 — Entity Extraction and Dedup Quality Upgrade. Added feature-flagged LLM routing for extraction and dedup via LLMProviderRegistry, Zod schema validation, and comprehensive tests (39 new tests).
