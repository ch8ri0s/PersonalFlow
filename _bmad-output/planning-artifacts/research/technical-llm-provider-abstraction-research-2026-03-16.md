---
stepsCompleted: [1, 2, 3, 4, 5, 6]
inputDocuments: []
workflowType: 'research'
lastStep: 1
research_type: 'technical'
research_topic: 'LLM Provider Abstraction — Multi-Tier AI Inference (In-App SLM, Local Ollama, Cloud Claude/OpenAI)'
research_goals: 'Evolve PersonalFLOW AIProviderManager into a multi-tier system with unified API surface, smart routing logic, and off-the-shelf abstraction layer compatible with privacy-first architecture'
user_name: 'Olivier'
date: '2026-03-16'
web_research_enabled: true
source_verification: true
---

# Multi-Tier LLM Provider Abstraction for PersonalFLOW

**Date:** 2026-03-16
**Author:** Olivier
**Research Type:** Technical Architecture Research

---

## Executive Summary

This research evaluates how to evolve PersonalFLOW's existing 2-tier AI provider system (Transformers.js + Ollama) into a 3-tier architecture that adds cloud LLM support (Claude, OpenAI) while preserving the privacy-first design. The primary driver is enabling **natural language Knowledge Graph queries** — a capability that requires instruction-following LLMs beyond what the in-app Flan-T5 SLM can deliver.

**The recommended approach**: Adopt **Vercel AI SDK v6** (`ai` npm package) as the LLM abstraction layer. It provides a TypeScript-native provider registry, Zod-based structured output, and a middleware system (`wrapLanguageModel`) that enables privacy enforcement before any prompt reaches a cloud provider. The existing embedding pipeline (all-MiniLM-L6-v2 via Transformers.js) remains completely untouched.

**Key Findings:**

- Vercel AI SDK is the clear winner: TypeScript-native, 74k+ GitHub stars, provider registry pattern, middleware for privacy, Zod integration matching the existing stack
- All three tiers have production-ready providers: `ai-sdk-ollama` (local), `@ai-sdk/anthropic` + `@ai-sdk/openai` (cloud)
- `wrapLanguageModel` middleware solves the privacy routing problem cleanly — PII detection and cloud-consent gating as stackable middleware
- Migration is non-breaking and phased: new registry is additive alongside existing `AIProviderManager`
- Cloud AI is opt-in only: disabled by default, requires explicit user consent + API key

**Top Recommendations:**

1. Add `ai` + `@ai-sdk/anthropic` + `@ai-sdk/openai` + `ai-sdk-ollama` (~230KB total)
2. Build `LLMProviderRegistry` with privacy middleware alongside existing `AIProviderManager`
3. Implement NL→KG query as the first consumer (new feature, zero disruption to existing code)
4. Add Settings UI for cloud provider API keys and consent in a later phase
5. Keep embeddings on existing Transformers.js pipeline — no migration

## Table of Contents

1. [Technical Research Scope Confirmation](#technical-research-scope-confirmation)
2. [Technology Stack Analysis](#technology-stack-analysis)
3. [Integration Patterns Analysis](#integration-patterns-analysis)
4. [Architectural Patterns and Design](#architectural-patterns-and-design)
5. [Implementation Approaches and Technology Adoption](#implementation-approaches-and-technology-adoption)
6. [Sources and References](#sources-and-references)

---

## Technical Research Scope Confirmation

**Research Topic:** LLM Provider Abstraction — Multi-Tier AI Inference (In-App SLM, Local Ollama, Cloud Claude/OpenAI)
**Research Goals:** Evolve PersonalFLOW AIProviderManager into a multi-tier system with unified API surface, smart routing logic, and off-the-shelf abstraction layer compatible with privacy-first architecture

**Technical Research Scope:**

- Architecture Analysis - design patterns, frameworks, system architecture
- Implementation Approaches - development methodologies, coding patterns
- Technology Stack - languages, frameworks, tools, platforms
- Integration Patterns - APIs, protocols, interoperability
- Performance Considerations - scalability, optimization, patterns

**Research Methodology:**

- Current web data with rigorous source verification
- Multi-source validation for critical technical claims
- Confidence level framework for uncertain information
- Comprehensive technical coverage with architecture-specific insights

**Scope Confirmed:** 2026-03-16

## Technology Stack Analysis

### Primary Candidates: TypeScript-Native LLM Abstraction Libraries

#### 1. Vercel AI SDK (ai)

The leading TypeScript-first toolkit for building AI applications. Originally a UI-focused streaming library, it merged with ModelFusion in AI SDK 3.1 to become a full provider-abstraction framework.

**Key capabilities:**

- **Provider Registry** (`createProviderRegistry`): Register multiple providers, access via `providerId:modelId` string IDs. Pre-configure settings, create aliases, limit available models.
- **Built-in providers**: `@ai-sdk/openai`, `@ai-sdk/anthropic`, `@ai-sdk/google`
- **Ollama support**: Community providers (`ollama-ai-provider`, `ai-sdk-ollama`) — multiple mature options available
- **Transformers.js support**: `@built-in-ai/transformers-js` package — runs HuggingFace models in Node.js or browser via WebGPU. Already documented as an official community provider.
- **Streaming**: First-class `streamText`, `streamObject` with backpressure support
- **Structured output**: `generateObject` with Zod schema validation
- **Tool calling**: Unified tool interface across providers
- **Custom providers**: Well-documented interface for writing your own provider

**Fit for PersonalFLOW:**

- TypeScript-native, works in Node.js (Electron main process)
- All three tiers supported: Transformers.js (in-app SLM), Ollama (local), Claude/OpenAI (cloud)
- Provider registry enables the exact routing pattern needed
- MIT licensed, no server/cloud dependency — the SDK is a library, not a service
- Active development: 74k+ GitHub stars, Vercel-backed

_Source: [AI SDK Provider Management](https://ai-sdk.dev/docs/ai-sdk-core/provider-management), [Provider Registry](https://ai-sdk.dev/docs/reference/ai-sdk-core/provider-registry), [Transformers.js Provider](https://www.npmjs.com/package/@built-in-ai/transformers-js), [Ollama Community Provider](https://ai-sdk.dev/providers/community-providers/ollama)_

#### 2. LLM.js

A lightweight universal LLM interface — zero dependencies, MIT licensed, TypeScript-built.

**Key capabilities:**

- Single interface for OpenAI, Anthropic, Google, Ollama, xAI, DeepSeek, Groq
- Streaming, tool calling, JSON/XML parsing, thinking/reasoning mode
- Automatic token/cost tracking (local models = $0)
- No API key needed for Ollama — just a running instance
- Node.js and browser support

**Fit for PersonalFLOW:**

- Extremely lightweight — good for desktop apps
- No Transformers.js provider (would need custom integration for in-app SLM)
- Less ecosystem/community than Vercel AI SDK
- No provider registry pattern — routing logic would be manual

_Source: [LLM.js](https://llmjs.themaximalist.com/), [GitHub](https://github.com/themaximalist/llm.js/)_

#### 3. Mastra

TypeScript agent framework from the Gatsby team — uses Vercel AI SDK internally for LLM abstraction.

**Key capabilities:**

- 3,268 models from 92 providers via unified API
- Agents, workflows, memory, tools, evals, tracing
- Ollama support via AI SDK provider
- Swap models without rewriting business logic

**Fit for PersonalFLOW:**

- Overkill — Mastra is a full agent framework, not just a provider abstraction
- Adds significant dependency weight
- Uses Vercel AI SDK under the hood — better to use the SDK directly
- Server-oriented architecture (REST endpoints, Mastra Cloud) — not ideal for Electron

_Source: [Mastra Models](https://mastra.ai/models), [Mastra Ollama](https://mastra.ai/models/providers/ollama), [GitHub](https://github.com/mastra-ai/mastra)_

#### 4. LiteLLM

Python SDK + proxy server that standardizes 100+ LLMs behind an OpenAI-compatible API.

**Key capabilities:**

- OpenAI API format for everything (Anthropic, Ollama, Bedrock, etc.)
- Cost tracking, rate limiting, load balancing, virtual keys
- Handles 1.5k+ requests/second
- Ollama fully supported

**Fit for PersonalFLOW:**

- **Python-based** — would require running a sidecar process in an Electron app
- Proxy architecture adds latency and complexity
- Excellent for server environments, poor fit for desktop apps
- Privacy concern: adds a network hop even for local models (localhost proxy)

_Source: [LiteLLM Docs](https://docs.litellm.ai/), [LiteLLM Ollama](https://docs.litellm.ai/docs/providers/ollama), [GitHub](https://github.com/BerriAI/litellm)_

#### 5. Other Notable Libraries

| Library             | Language   | Providers    | Notes                                             |
| ------------------- | ---------- | ------------ | ------------------------------------------------- |
| `llumiverse`        | TypeScript | Multiple     | Modular, strongly-typed, but smaller community    |
| `llm-interface`     | JavaScript | 36 providers | Simple `sendMessage` API, less TypeScript support |
| `@unified-llm/core` | TypeScript | 6 providers  | Minimal, newer, unproven at scale                 |
| `node-llama-cpp`    | TypeScript | Local only   | Direct llama.cpp bindings — no cloud providers    |

_Source: [llumiverse](https://github.com/vertesia/llumiverse), [llm-interface](https://github.com/samestrin/llm-interface)_

### Database and Storage Technologies

Not directly applicable — PersonalFLOW already uses SQLite with vector embeddings (all-MiniLM-L6-v2, 384 dimensions stored as BLOBs). The LLM abstraction layer doesn't change the storage architecture.

### Development Tools and Platforms

**Relevant tooling for the abstraction layer:**

- **Vitest**: Existing test framework — mock providers at the registry level
- **Zod**: Already used for validation — Vercel AI SDK uses Zod for structured output schemas (natural fit)
- **TypeScript 5.9**: Full type safety across provider interfaces

### Technology Adoption Trends

The 2025-2026 landscape shows clear consolidation:

1. **Vercel AI SDK dominance** — With ModelFusion acquisition and 74k+ stars, it's becoming the de-facto TypeScript LLM toolkit. Provider registry pattern is gaining adoption.
2. **Ollama as local standard** — Nearly every abstraction library supports Ollama. It's the local LLM runtime that "just works."
3. **Transformers.js maturity** — The `@built-in-ai/transformers-js` Vercel AI SDK provider bridges the gap between in-browser/in-app SLMs and the provider abstraction pattern.
4. **LiteLLM for servers, AI SDK for apps** — Python ecosystem gravitates to LiteLLM; TypeScript/JavaScript ecosystem gravitates to Vercel AI SDK.
5. **Privacy-first local inference growing** — More libraries explicitly support "no API key needed" local model paths.

## Integration Patterns Analysis

### Current PersonalFLOW Architecture (Baseline)

The existing `AIProviderManager` in `src/services/ai/` implements a 2-tier fallback chain:

```
AIProviderManager
├── providers: Map<string, AIProvider>
│   ├── 'transformers' → TransformersProvider (Flan-T5-base, all-MiniLM-L6-v2)
│   └── 'ollama' → OllamaProvider (configurable models)
├── activeProviderName: 'transformers' | 'ollama'
├── config.preferredProvider: 'auto' | 'transformers' | 'ollama'
└── executeWithFallback() → try primary, catch → try fallback
```

**AIProvider interface** exposes domain-specific methods:

- `generateEmbedding(text)` → embeddings for vector search
- `extractEntities(text, entityTypes)` → entity extraction from text
- `analyzeForDuplication(text1, text2)` → dedup confidence scoring
- `chat?(messages)` → optional chat interface
- `isAvailable()` / `getModelInfo()` → provider health

**Key observation**: The current interface is **task-oriented** (extract entities, analyze duplication), not **primitive-oriented** (generate text, generate object). This is different from Vercel AI SDK's approach which exposes primitives (`generateText`, `generateObject`, `streamText`).

### Vercel AI SDK Integration Pattern

#### Provider Registry API

```typescript
import { createProviderRegistry } from 'ai';
import { anthropic } from '@ai-sdk/anthropic';
import { openai } from '@ai-sdk/openai';
import { ollama } from 'ollama-ai-provider';
import { transformers } from '@built-in-ai/transformers-js';

const registry = createProviderRegistry({
  anthropic,
  openai,
  ollama,
  transformers,
});

// Access any model via string ID
const model = registry.languageModel('anthropic:claude-sonnet-4-20250514');
const localModel = registry.languageModel('ollama:llama3');
const embeddingModel = registry.embeddingModel('transformers:all-MiniLM-L6-v2');
```

_Source: [AI SDK Provider Registry](https://ai-sdk.dev/docs/reference/ai-sdk-core/provider-registry), [Provider Management](https://ai-sdk.dev/docs/ai-sdk-core/provider-management)_

#### Unified Primitives

```typescript
import { generateText, generateObject, streamText, embed } from 'ai';
import { z } from 'zod';

// Text generation — works with any registered provider
const { text } = await generateText({
  model: registry.languageModel('ollama:llama3'),
  prompt: 'Extract entities from: ...',
});

// Structured output with Zod — same API regardless of provider
const { object } = await generateObject({
  model: registry.languageModel('anthropic:claude-sonnet-4-20250514'),
  schema: z.object({
    entities: z.array(
      z.object({
        name: z.string(),
        type: z.enum(['Contact', 'Company']),
        confidence: z.number(),
      })
    ),
  }),
  prompt: 'Extract entities from: ...',
});

// Embeddings
const { embedding } = await embed({
  model: registry.embeddingModel('transformers:all-MiniLM-L6-v2'),
  value: 'text to embed',
});
```

_Source: [Generating Structured Data](https://ai-sdk.dev/docs/ai-sdk-core/generating-structured-data), [streamText Reference](https://ai-sdk.dev/docs/reference/ai-sdk-core/stream-text)_

#### Custom Provider for Transformers.js

The `@built-in-ai/transformers-js` package already exists as a Vercel AI SDK community provider. It runs HuggingFace Transformers models in Node.js (and browser). This directly replaces PersonalFLOW's current `TransformersProvider` with a standards-compliant implementation.

_Source: [@built-in-ai/transformers-js](https://www.npmjs.com/package/@built-in-ai/transformers-js), [Transformers.js Provider Issue](https://github.com/huggingface/transformers.js/issues/1389)_

### Fallback Chain Pattern

The Vercel AI SDK does **not** have built-in multi-provider fallback. This is an [open feature request](https://github.com/vercel/ai/issues/2636). The recommended pattern is manual try/catch:

```typescript
async function generateWithFallback(prompt: string, models: string[]) {
  for (const modelId of models) {
    try {
      return await generateText({
        model: registry.languageModel(modelId),
        prompt,
      });
    } catch (error) {
      logger.warn(`Provider ${modelId} failed, trying next...`);
      continue;
    }
  }
  throw new AIAllProvidersUnavailableError();
}
```

This maps directly to PersonalFLOW's existing `executeWithFallback()` pattern — minimal migration effort.

_Source: [Fallback Discussion](https://github.com/vercel/ai/discussions/3387), [Retry/Fallback Issue](https://github.com/vercel/ai/issues/2636)_

### Proposed 3-Tier Integration Architecture

```
┌─────────────────────────────────────────────────┐
│              AIProviderManager v2                │
│  (Orchestration, routing, fallback, caching)    │
├─────────────────────────────────────────────────┤
│         Vercel AI SDK Provider Registry          │
│   createProviderRegistry({                       │
│     transformers,  // Tier 1: In-app SLM        │
│     ollama,        // Tier 2: Local LLM         │
│     anthropic,     // Tier 3: Cloud             │
│     openai,        // Tier 3: Cloud             │
│   })                                             │
├──────────┬──────────┬──────────┬────────────────┤
│ Tier 1   │ Tier 2   │ Tier 3a  │ Tier 3b       │
│ Trans-   │ Ollama   │ Claude   │ OpenAI        │
│ formers  │ (local)  │ (cloud)  │ (cloud)       │
│ .js      │          │          │               │
│ ──────── │ ──────── │ ──────── │ ────────      │
│ Flan-T5  │ Llama3   │ Sonnet   │ GPT-4o       │
│ MiniLM   │ Mistral  │ Haiku    │ etc.         │
│ (always) │ (if up)  │ (if key) │ (if key)     │
└──────────┴──────────┴──────────┴────────────────┘
```

### Data Privacy Routing Rules

Critical for PersonalFLOW's privacy-first architecture:

| Data Classification           | Allowed Tiers       | Rationale                                     |
| ----------------------------- | ------------------- | --------------------------------------------- |
| Contact names, emails, phones | Tier 1, Tier 2 only | PII never leaves the machine                  |
| Embedding generation          | Tier 1 only         | Vectors are computed locally, stored as BLOBs |
| Entity extraction (with PII)  | Tier 1, Tier 2      | Names/emails in prompts                       |
| Deduplication analysis        | Tier 1, Tier 2      | Comparing PII fields                          |
| Generic text summarization    | All tiers           | No PII in prompt if sanitized                 |
| UX text generation            | All tiers           | No user data involved                         |

The routing logic must enforce: **cloud providers never receive PII unless user explicitly consents per-request or via a global "cloud AI" opt-in setting.**

### API Key Management

Cloud providers require API keys. Integration pattern:

- Store encrypted in `kg:settings` (existing SecureConfigService from Epic 6)
- Keys stored as `ai.anthropic.apiKey`, `ai.openai.apiKey`
- Provider availability = `isAvailable()` checks key presence + endpoint health
- Settings UI: toggle per-provider, enter API key, test connection

### Security Considerations

- **API keys**: Encrypted at rest via SecureConfigService, never logged, never sent to renderer
- **Cloud consent**: User must explicitly enable cloud AI; default is local-only (Tier 1 + Tier 2)
- **Prompt sanitization**: Before sending to cloud, strip PII markers or reject if classified as PII-containing
- **Audit trail**: Log which provider handled each request (existing audit log from Epic 6)
- **Rate limiting**: Cloud providers have rate limits; respect headers, implement exponential backoff

_Source: [AI SDK Error Handling](https://ai-sdk.dev/docs/ai-sdk-ui/error-handling), [Custom Providers](https://ai-sdk.dev/providers/community-providers/custom-providers)_

## Architectural Patterns and Design

### System Architecture: Layered Abstraction with Privacy Middleware

The migration from the current 2-tier `AIProviderManager` to a Vercel AI SDK-backed 3-tier system should follow a **layered architecture** that preserves PersonalFLOW's existing domain service interfaces while adding provider flexibility underneath.

```
┌──────────────────────────────────────────────────────────┐
│ Layer 1: Domain Services (UNCHANGED)                      │
│ EntityExtractionService, EmbeddingService,                │
│ DuplicationIntelligenceService, IntelligenceServiceFacade │
│ → These call AIProviderManager methods                    │
├──────────────────────────────────────────────────────────┤
│ Layer 2: AIProviderManager v2 (EVOLVED)                   │
│ - Model selection & routing logic                         │
│ - Privacy classification & enforcement                    │
│ - Fallback chain orchestration                            │
│ - Provider health monitoring & caching                    │
│ → Translates domain calls to AI SDK primitives            │
├──────────────────────────────────────────────────────────┤
│ Layer 3: Privacy Middleware (NEW)                          │
│ wrapLanguageModel() with:                                 │
│ - PII detection in prompts                                │
│ - Cloud-routing gate (block PII → cloud unless consented) │
│ - Audit logging per request                               │
│ - Cost tracking for cloud calls                           │
├──────────────────────────────────────────────────────────┤
│ Layer 4: Vercel AI SDK Provider Registry (NEW)            │
│ createProviderRegistry({                                  │
│   transformers, ollama, anthropic, openai                 │
│ })                                                        │
│ → generateText, generateObject, embed, streamText         │
├──────────────────────────────────────────────────────────┤
│ Layer 5: Provider Implementations (EXISTING + NEW)        │
│ @built-in-ai/transformers-js | ollama-ai-provider |       │
│ @ai-sdk/anthropic | @ai-sdk/openai                        │
└──────────────────────────────────────────────────────────┘
```

### Key Design Pattern: `wrapLanguageModel` for Privacy Enforcement

The Vercel AI SDK's `wrapLanguageModel` middleware is the ideal mechanism for PersonalFLOW's privacy-first constraint. It intercepts every call **before** it reaches the provider, enabling:

```typescript
import { wrapLanguageModel } from 'ai';

const privacyMiddleware = {
  wrapGenerate: async ({ doGenerate, params }) => {
    // Check if prompt contains PII
    if (containsPII(params.prompt) && isCloudProvider(params)) {
      if (!userConsentedToCloudAI()) {
        throw new PIIRoutingError('PII detected, cloud AI not consented');
      }
      // Log that PII is being sent to cloud (audit trail)
      auditLog('cloud-pii-consent', { provider: params.model });
    }
    return doGenerate();
  },
};

// Wrap cloud models with privacy middleware
const safeClaudeModel = wrapLanguageModel({
  model: anthropic('claude-sonnet-4-20250514'),
  middleware: [privacyMiddleware, costTrackingMiddleware, auditMiddleware],
});
```

Multiple middlewares can be stacked, applied in order. This is significantly cleaner than the alternative of building privacy checks into the routing layer.

_Source: [wrapLanguageModel Reference](https://ai-sdk.dev/docs/reference/ai-sdk-core/wrap-language-model), [Language Model Middleware](https://ai-sdk.dev/docs/ai-sdk-core/middleware)_

### Design Principle: Adapter Pattern for Backward Compatibility

The migration must not break the 6 existing domain services that call `AIProviderManager`. The adapter pattern preserves the current `AIProvider` interface while delegating to AI SDK primitives internally:

```typescript
// Current interface (preserved)
interface AIProvider {
  generateEmbedding(text: string): Promise<Float32Array | number[]>;
  extractEntities(text: string, entityTypes: string[]): Promise<Entity[]>;
  analyzeForDuplication(
    text1: string,
    text2: string
  ): Promise<DuplicationAnalysis>;
  chat?(messages: Message[]): Promise<string>;
}

// New implementation delegates to AI SDK
class AISDKAdapter implements AIProvider {
  constructor(
    private registry: ProviderRegistry,
    private config: TierConfig
  ) {}

  async generateEmbedding(text: string) {
    const { embedding } = await embed({
      model: this.registry.embeddingModel(this.config.embeddingModel),
      value: text,
    });
    return new Float32Array(embedding);
  }

  async extractEntities(text: string, entityTypes: string[]) {
    const { object } = await generateObject({
      model: this.selectModel('entity-extraction'),
      schema: entityExtractionSchema, // Zod schema
      prompt: buildEntityExtractionPrompt(text, entityTypes),
    });
    return object.entities;
  }
}
```

This allows a **phased migration** where domain services don't change at all — only the provider layer underneath gets swapped.

### Scalability Pattern: Model Selection by Task Capability

Not all models can do all tasks. The routing logic matches task requirements to model capabilities:

| Task                 | Required Capability               | Embedding (unchanged) | Tier 1: Flan-T5 (SLM) | Tier 2: Ollama    | Tier 3: Cloud            |
| -------------------- | --------------------------------- | --------------------- | --------------------- | ----------------- | ------------------------ |
| Embedding generation | Embedding model                   | all-MiniLM-L6-v2      | —                     | —                 | —                        |
| **NL→KG query**      | **Structured output + reasoning** | —                     | **Poor**              | **Good** (Llama3) | **Best** (Claude/GPT-4o) |
| Entity extraction    | Structured output                 | —                     | Basic                 | Good              | Best                     |
| Dedup analysis       | Text comparison                   | —                     | Basic                 | Good              | Best                     |
| Chat / suggestions   | Conversational, tool use          | —                     | Not supported         | Basic             | Best                     |

**Embeddings are a separate, fixed pipeline** — not routed through the LLM abstraction layer.

The `selectModel(task)` function considers:

1. **Privacy classification** → filter to allowed tiers
2. **Task capability** → filter to capable models
3. **User preference** → prefer the user's configured tier
4. **Availability** → skip unavailable providers
5. **Fallback** → try next available tier

### Security Architecture: Cloud AI as Opt-In Feature

```
Default state: Cloud AI DISABLED
├── Tier 1 (Transformers.js) always available
├── Tier 2 (Ollama) available if running locally
└── Tier 3 (Cloud) LOCKED until:
    ├── User navigates to Settings > AI Providers
    ├── User toggles "Enable Cloud AI" switch
    ├── User enters API key (stored encrypted via SecureConfigService)
    ├── User acknowledges data-sharing consent dialog
    └── User selects which tasks may use cloud AI
```

This matches PersonalFLOW's privacy-first ethos: the app works fully offline with Tier 1, gets better with Tier 2 (Ollama), and optionally unlocks premium capabilities with Tier 3 (cloud) — but only with explicit, informed consent.

_Source: [Privacy Routing Best Practices](https://sigma.ai/llm-privacy-security-phi-pii-best-practices/), [Local vs Cloud LLM Guide](https://www.cloverdx.com/blog/when-to-use-llms-and-when-to-turn-slms-for-privacy-and-data-governance)_

### Scope Clarification: Embeddings Stay, LLM Abstraction for Text Generation Only

**CRITICAL DESIGN DECISION**: The embedding pipeline is NOT part of this migration.

- **Embeddings**: `all-MiniLM-L6-v2` via Transformers.js in UtilityProcess — stays exactly as-is. `EmbeddingService` untouched. Vector search (384-dimensional BLOBs in SQLite) unaffected.
- **LLM abstraction**: Only applies to text generation tasks — entity extraction, dedup analysis, chat, and the **new natural language KG query** feature.

The primary driver for multi-tier LLM support is **natural language query**: a user types "Who do I know at Google?" and an LLM translates it into a KG query plan (SQL/FTS/semantic search). Flan-T5 cannot reliably do this — it requires instruction-following capability found in Ollama-hosted models (Llama3, Mistral) or cloud LLMs (Claude, GPT-4o).

This simplifies the migration:

- No risk to vector search (the most critical data path)
- AI SDK provider registry only registers language models, not embedding models
- `@built-in-ai/transformers-js` is NOT needed (embeddings stay on existing pipeline)
- Only `ollama-ai-provider`, `@ai-sdk/anthropic`, `@ai-sdk/openai` are needed

### Revised Migration Strategy: Phased Rollout

**Phase 1: Foundation (Non-Breaking)**

- Add `ai`, `@ai-sdk/anthropic`, `@ai-sdk/openai`, `ollama-ai-provider` as dependencies
- Create `LLMProviderRegistry` wrapper alongside existing `AIProviderManager`
- Create privacy middleware via `wrapLanguageModel`
- Existing `AIProviderManager` untouched — new registry is additive
- No domain service changes

**Phase 2: Natural Language Query (New Feature)**

- Build the NL→KG query translation service using the new LLM registry
- Uses `generateObject()` with Zod schema for structured query plans
- Routes to best available LLM: Ollama (if running) → Cloud (if consented) → Flan-T5 (basic fallback)
- This is the first consumer of the multi-tier abstraction

**Phase 3: Entity Extraction & Dedup Upgrade**

- Route `extractEntities()` and `analyzeForDuplication()` through `generateObject()` with Zod schemas
- Flan-T5 remains the default (backward compatible) — Ollama/Cloud used when available for better quality
- Replace hand-rolled prompt parsing with structured output validation

**Phase 4: Cloud Provider Settings UI**

- Add Settings panel for API keys and cloud consent
- Enable Tier 3 routing with privacy middleware enforcement
- Add cost tracking middleware

**Phase 5: Cleanup**

- Remove old `OllamaProvider` class (replaced by `ollama-ai-provider`)
- Keep `TransformersProvider` for embeddings (unchanged)
- Simplify `AIProviderManager` to delegate LLM calls to new registry
- Keep `AIProviderManager.generateEmbedding()` on existing path

### Deployment Architecture

No deployment changes — this is a desktop Electron app. All providers run in the main process:

- Transformers.js runs in a UtilityProcess (existing pattern)
- Ollama connects to `localhost:11434` (existing pattern)
- Cloud APIs make HTTPS calls from main process (new, requires internet)

The only infrastructure consideration is that cloud API calls need internet connectivity, which the offline-first architecture must handle gracefully (fallback to local tiers when offline).

## Implementation Approaches and Technology Adoption

### Dependencies and Version Matrix

| Package             | Purpose                                           | Latest Version                    | AI SDK Compat | Size Impact |
| ------------------- | ------------------------------------------------- | --------------------------------- | ------------- | ----------- |
| `ai`                | Core SDK (generateText, generateObject, registry) | 6.0.72                            | —             | ~150KB      |
| `@ai-sdk/anthropic` | Claude provider                                   | Latest                            | AI SDK 6      | ~30KB       |
| `@ai-sdk/openai`    | OpenAI/GPT provider                               | Latest                            | AI SDK 6      | ~30KB       |
| `ai-sdk-ollama`     | Ollama local provider                             | v3+ for AI SDK 6, v2 for AI SDK 5 | AI SDK 5/6    | ~20KB       |

**Note on Ollama providers**: Multiple exist. `ai-sdk-ollama` (by jagreehal) is recommended — built on the official `ollama` npm package, type-safe, supports tool calling and streaming, and explicitly targets AI SDK v6.

**Not needed**: `@built-in-ai/transformers-js` — embeddings stay on existing pipeline.

_Source: [ai npm](https://www.npmjs.com/package/ai), [ai-sdk-ollama npm](https://www.npmjs.com/package/ai-sdk-ollama), [Ollama Community Providers](https://ai-sdk.dev/providers/community-providers/ollama)_

### API Migration Note: `generateObject` → `generateText` with `output`

As of AI SDK 6, `generateObject` is being folded into `generateText` with an `output` property. The unified API:

```typescript
import { generateText, Output } from 'ai';
import { z } from 'zod';

const { object } = await generateText({
  model: registry.languageModel('ollama:llama3'),
  output: Output.object({
    schema: z.object({
      query_type: z
        .enum(['fts', 'semantic', 'sql', 'graph'])
        .describe('Type of KG query to execute'),
      search_terms: z
        .array(z.string())
        .describe('Key terms extracted from user question'),
      entity_types: z
        .array(z.string())
        .describe('Entity types to search: Contact, Company, etc.'),
      filters: z
        .object({
          relation_type: z.string().optional().describe('e.g. works_at, knows'),
          company_name: z.string().optional(),
        })
        .optional(),
    }),
  }),
  prompt: `Translate this natural language question into a Knowledge Graph query plan: "${userQuestion}"`,
});

// object is fully typed: { query_type, search_terms, entity_types, filters }
```

This is the core pattern for the **natural language → KG query** feature. The Zod schema enforces that the LLM produces a valid query plan, regardless of which tier handles the request.

_Source: [AI SDK 6 Blog](https://vercel.com/blog/ai-sdk-6), [Generating Structured Data](https://ai-sdk.dev/docs/ai-sdk-core/generating-structured-data)_

### Concrete Implementation: LLMProviderRegistry

```typescript
// src/services/ai/LLMProviderRegistry.ts
import { createProviderRegistry, wrapLanguageModel } from 'ai';
import { anthropic } from '@ai-sdk/anthropic';
import { openai } from '@ai-sdk/openai';
import { createOllama } from 'ai-sdk-ollama';

export class LLMProviderRegistry {
  private registry;

  constructor(private config: LLMConfig) {
    const providers: Record<string, any> = {};

    // Tier 2: Local Ollama (always registered, may not be running)
    providers.ollama = createOllama({
      baseURL: config.ollamaUrl ?? 'http://localhost:11434/api',
    });

    // Tier 3: Cloud providers (only if API keys configured)
    if (config.anthropicApiKey) {
      providers.anthropic = anthropic; // uses ANTHROPIC_API_KEY env or config
    }
    if (config.openaiApiKey) {
      providers.openai = openai;
    }

    this.registry = createProviderRegistry(providers);
  }

  /** Get a language model with privacy middleware applied */
  getModel(modelId: string): LanguageModelV2 {
    const model = this.registry.languageModel(modelId);
    return wrapLanguageModel({
      model,
      middleware: [this.privacyMiddleware, this.auditMiddleware],
    });
  }

  /** Select best available model for a task */
  async selectModel(
    task: 'query' | 'extraction' | 'dedup' | 'chat'
  ): Promise<string> {
    // Priority: user preference → Ollama (if running) → Cloud (if consented) → Flan-T5 fallback
    if (await this.isOllamaAvailable()) return 'ollama:llama3';
    if (this.config.cloudConsented && this.config.anthropicApiKey)
      return 'anthropic:claude-sonnet-4-20250514';
    if (this.config.cloudConsented && this.config.openaiApiKey)
      return 'openai:gpt-4o-mini';
    return null; // Fall back to existing Flan-T5 path
  }
}
```

### Testing Strategy

| Test Level  | What to Test                                      | Approach                                                     |
| ----------- | ------------------------------------------------- | ------------------------------------------------------------ |
| Unit        | Provider registry creation, model selection logic | Mock `ai` SDK, test routing rules                            |
| Unit        | Privacy middleware                                | Mock model, assert PII prompts blocked for cloud             |
| Unit        | Zod schema validation                             | Generate invalid objects, verify rejection                   |
| Integration | Ollama provider (real)                            | Requires Ollama running in CI — use `ollama serve` in Docker |
| Integration | Cloud provider (real)                             | Skip in CI unless API key env var set; run manually          |
| E2E         | NL query → KG results                             | Full flow with mocked LLM returning canned query plans       |

Existing Vitest infrastructure handles all of this. Mock the `ai` package at the module level (same pattern as mocking `better-sqlite3`).

### Cost Tracking

The AI SDK returns a `usage` field with token counts after each request:

```typescript
const { text, usage } = await generateText({ model, prompt });
// usage = { promptTokens: 150, completionTokens: 42, totalTokens: 192 }
```

PersonalFLOW should:

- Store usage per-request in a `ai_usage_log` table (provider, model, tokens, timestamp)
- Display cumulative cloud usage in Settings > AI Providers panel
- Optionally set a monthly token budget with warnings

The SDK does **not** calculate cost in dollars — that requires a price lookup table per model. This is a known gap ([Feature Request #3932](https://github.com/vercel/ai/issues/3932)).

_Source: [AI SDK 6](https://vercel.com/blog/ai-sdk-6), [Cost Tracking Discussion](https://github.com/orgs/langfuse/discussions/7329)_

### Risk Assessment and Mitigation

| Risk                                            | Likelihood   | Impact   | Mitigation                                                                                           |
| ----------------------------------------------- | ------------ | -------- | ---------------------------------------------------------------------------------------------------- |
| AI SDK breaking changes (v6→v7)                 | Medium       | High     | Pin major version, monitor changelog, use `~` not `^` in package.json                                |
| Ollama provider community maintenance           | Low-Medium   | Medium   | Multiple providers exist; can swap. Or use Ollama's OpenAI-compatible endpoint with `@ai-sdk/openai` |
| Flan-T5 can't do NL query planning              | High (known) | Low      | Expected — Flan-T5 is the basic fallback, NL query requires Tier 2/3                                 |
| Cloud API keys leaked                           | Low          | Critical | SecureConfigService encryption, never in renderer process, never logged                              |
| Cloud provider outage                           | Low          | Low      | Graceful fallback to local tiers                                                                     |
| Ollama not installed on user's machine          | Medium       | Low      | Feature gracefully degrades — cloud or Flan-T5 fallback                                              |
| Zod schema too strict, rejects valid LLM output | Medium       | Medium   | Test schemas against multiple providers; use `.optional()` and `.default()` liberally                |
| Token budget exceeded                           | Low          | Medium   | Configurable budget with warning at 80%, hard stop at 100%                                           |

### Recommendations

#### Recommended Technology Stack

| Component           | Choice                                        | Rationale                                                                     |
| ------------------- | --------------------------------------------- | ----------------------------------------------------------------------------- |
| Core SDK            | `ai` (Vercel AI SDK v6)                       | TypeScript-native, provider registry, middleware, Zod integration, 74k+ stars |
| Ollama provider     | `ai-sdk-ollama` v3+                           | Official ollama package, AI SDK v6 compatible, tool calling support           |
| Cloud providers     | `@ai-sdk/anthropic`, `@ai-sdk/openai`         | First-party, maintained by Vercel                                             |
| Structured output   | Zod schemas via `Output.object()`             | Already in PersonalFLOW stack, type-safe, schema validation                   |
| Privacy enforcement | `wrapLanguageModel` middleware                | Clean separation of concerns, stackable                                       |
| Embeddings          | Existing Transformers.js pipeline (no change) | Proven, 384-dim all-MiniLM-L6-v2, no migration risk                           |

#### Implementation Roadmap

1. **Phase 1** — Add dependencies, create `LLMProviderRegistry`, privacy middleware. Non-breaking, additive.
2. **Phase 2** — Build NL→KG query service as first consumer. New feature, no existing code disrupted.
3. **Phase 3** — Optionally upgrade entity extraction & dedup to use `generateText` + Zod schemas for better quality.
4. **Phase 4** — Settings UI for cloud provider API keys and consent.
5. **Phase 5** — Remove old `OllamaProvider` class, simplify `AIProviderManager`.

#### Success Metrics

- NL query produces valid KG query plans ≥80% of the time with Ollama/Cloud models
- Zero PII leaked to cloud providers without explicit consent
- Fallback chain works: cloud failure → Ollama → Flan-T5 (graceful degradation)
- Cloud token usage tracked and visible in Settings
- All existing tests pass unchanged (embedding path untouched)

## Sources and References

### Primary Sources

- [Vercel AI SDK Documentation](https://ai-sdk.dev/docs/introduction)
- [AI SDK Provider Registry Reference](https://ai-sdk.dev/docs/reference/ai-sdk-core/provider-registry)
- [AI SDK Provider Management](https://ai-sdk.dev/docs/ai-sdk-core/provider-management)
- [AI SDK Language Model Middleware](https://ai-sdk.dev/docs/ai-sdk-core/middleware)
- [wrapLanguageModel Reference](https://ai-sdk.dev/docs/reference/ai-sdk-core/wrap-language-model)
- [AI SDK Generating Structured Data](https://ai-sdk.dev/docs/ai-sdk-core/generating-structured-data)
- [AI SDK Custom Providers Guide](https://ai-sdk.dev/providers/community-providers/custom-providers)
- [AI SDK Ollama Community Providers](https://ai-sdk.dev/providers/community-providers/ollama)
- [AI SDK 6 Release Blog](https://vercel.com/blog/ai-sdk-6)
- [Vercel AI SDK v3.1 + ModelFusion](https://vercel.com/blog/vercel-ai-sdk-3-1-modelfusion-joins-the-team)

### Provider Packages

- [ai (npm)](https://www.npmjs.com/package/ai) — v6.0.72, core SDK
- [@ai-sdk/anthropic (npm)](https://www.npmjs.com/package/@ai-sdk/anthropic) — Claude provider
- [@ai-sdk/openai (npm)](https://www.npmjs.com/package/@ai-sdk/openai) — OpenAI provider
- [ai-sdk-ollama (npm)](https://www.npmjs.com/package/ai-sdk-ollama) — Ollama provider (by jagreehal)
- [@built-in-ai/transformers-js (npm)](https://www.npmjs.com/package/@built-in-ai/transformers-js) — Transformers.js provider (not needed for this migration)

### Alternative Libraries Evaluated

- [LLM.js](https://llmjs.themaximalist.com/) — Lightweight universal interface, lacks provider registry
- [LiteLLM](https://docs.litellm.ai/) — Python proxy, wrong fit for Electron desktop
- [Mastra](https://mastra.ai/) — Full agent framework, overkill for provider abstraction
- [llumiverse](https://github.com/vertesia/llumiverse) — Modular but smaller community
- [llm-interface](https://github.com/samestrin/llm-interface) — 36 providers, less TypeScript support

### Privacy and Security References

- [LLM Privacy & Security Best Practices](https://sigma.ai/llm-privacy-security-phi-pii-best-practices/)
- [Local vs Cloud LLM for Privacy](https://www.cloverdx.com/blog/when-to-use-llms-and-when-to-turn-slms-for-privacy-and-data-governance)
- [LiteLLM Flexible & Secure LLM Access](https://medium.com/@infralovers/litellm-flexible-and-secure-llm-access-for-organizations-4dd19720f04b)

### AI SDK Feature Requests & Discussions

- [Fallback Provider Chain Discussion #3387](https://github.com/vercel/ai/discussions/3387)
- [Retry Strategies & Fallbacks Issue #2636](https://github.com/vercel/ai/issues/2636)
- [Cost Calculation Feature Request #3932](https://github.com/vercel/ai/issues/3932)
- [Transformers.js Provider Issue #1389](https://github.com/huggingface/transformers.js/issues/1389)

---

**Research Completed:** 2026-03-16
**Confidence Level:** High — based on multiple authoritative sources, verified against current npm packages and documentation
**Next Action:** Create epic/stories for implementation based on the phased roadmap in this document
