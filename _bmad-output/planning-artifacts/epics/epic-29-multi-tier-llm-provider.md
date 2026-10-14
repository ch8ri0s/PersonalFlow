---
epicNumber: 29
title: 'Multi-Tier LLM Provider Abstraction (Growth)'
status: 'validated'
dependencies: []
sourceFile: 'archive/epics-monolith-backup-2026-04-26.md'
---

## Epic 29: Multi-Tier LLM Provider Abstraction (Growth)

Evolve PersonalFLOW's AI infrastructure from a 2-tier fallback (Transformers.js → Ollama) to a 3-tier system adding cloud LLM support (Claude, OpenAI) via the Vercel AI SDK. The primary feature enabled is natural language Knowledge Graph queries — users type questions like "Who do I know at Google?" and an LLM translates them into KG query plans. Embeddings remain on the existing Transformers.js pipeline (all-MiniLM-L6-v2) — only text generation is multi-tiered. Cloud AI is opt-in only, with `wrapLanguageModel` privacy middleware enforcing PII routing rules.

**FRs covered:** FR75, FR76, FR77, FR78

**Architecture:** Vercel AI SDK v6 `createProviderRegistry` with `ai-sdk-ollama` (Tier 2), `@ai-sdk/anthropic` + `@ai-sdk/openai` (Tier 3). Privacy middleware via `wrapLanguageModel`. Additive alongside existing `AIProviderManager` — embeddings path and `TransformersProvider` untouched.

**Research:** `_bmad-output/planning-artifacts/research/technical-llm-provider-abstraction-research-2026-03-16.md`

### Story 29.1: LLM Provider Registry Foundation

As a developer,
I want a multi-tier LLM provider registry using Vercel AI SDK alongside the existing AIProviderManager,
So that text generation tasks can route to the best available provider (Ollama, Claude, or OpenAI) without affecting the existing embedding pipeline.

**Acceptance Criteria:**

**Given** the application starts
**When** the LLM provider registry initializes
**Then** it registers Ollama, Anthropic, and OpenAI providers based on available configuration (API keys, Ollama reachability)
**And** the existing `AIProviderManager` continues to work unchanged for embeddings
**And** `npm run typecheck` and `npm run lint` pass with zero errors

**Given** the Ollama provider is registered
**When** Ollama is not running on localhost:11434
**Then** the provider reports as unavailable
**And** no error is thrown — unavailability is handled gracefully

**Given** a cloud provider (Anthropic or OpenAI) is registered
**When** no API key is configured for that provider
**Then** the provider is not added to the registry
**And** no cloud-related network requests are made

**Given** the registry has multiple available providers
**When** `selectModel(task)` is called
**Then** it returns the best available model following the priority: user preference → Ollama (if running) → Cloud (if consented) → null (fall back to existing Flan-T5/Gemma path)

**Tasks:**

- [ ] 1.1: Add dependencies: `ai`, `@ai-sdk/anthropic`, `@ai-sdk/openai`, `ai-sdk-ollama`
- [ ] 1.2: Create `src/services/ai/LLMProviderRegistry.ts` with `createProviderRegistry`, model selection logic, and Ollama health check
- [ ] 1.3: Create `src/services/ai/llm-types.ts` with `LLMConfig`, `LLMTier`, and task routing types
- [ ] 1.4: Load cloud API keys from `kg:settings:get` (`ai.anthropic.apiKey`, `ai.openai.apiKey`) via SecureConfigService
- [ ] 1.5: Wire `LLMProviderRegistry` initialization into `src/electron/initialization/intelligence-services.ts` alongside existing `AIProviderManager`
- [ ] 1.6: Write unit tests: registry creation with/without providers, model selection priority, Ollama availability check

---

### Story 29.2: Privacy Middleware and Audit Logging

As a user,
I want assurance that my contact data (names, emails, phone numbers) never reaches cloud AI providers unless I explicitly consent,
So that PersonalFLOW's privacy-first promise is enforced at the infrastructure level.

**Acceptance Criteria:**

**Given** a prompt containing PII (contact names, emails) is sent to a cloud provider
**When** the user has NOT enabled cloud AI consent
**Then** the middleware blocks the request and throws a `PIIRoutingError`
**And** the request never reaches the cloud provider endpoint
**And** the blocking event is logged in the audit trail

**Given** a prompt containing PII is sent to a cloud provider
**When** the user HAS enabled cloud AI consent
**Then** the request proceeds to the cloud provider
**And** the audit trail records: provider, model, timestamp, and that PII consent was active

**Given** a prompt is sent to a local provider (Ollama)
**When** the middleware evaluates the request
**Then** the request always proceeds (local providers are always allowed)
**And** no PII check is performed for local providers

**Given** cloud AI consent is toggled off in Settings
**When** a subsequent request targets a cloud provider
**Then** the middleware immediately blocks it (consent check is real-time, not cached)

**Tasks:**

- [ ] 2.1: Create `src/services/ai/middleware/PrivacyMiddleware.ts` using `wrapLanguageModel` — intercepts `wrapGenerate` and `wrapStream`
- [ ] 2.2: Implement `isCloudProvider()` check based on provider ID prefix (`anthropic:`, `openai:`)
- [ ] 2.3: Load cloud AI consent from `kg:settings:get` (`ai.cloudConsented`) — real-time check, no caching
- [ ] 2.4: Create `src/services/ai/middleware/AuditMiddleware.ts` — logs provider, model, token usage, timestamp to audit trail
- [ ] 2.5: Apply both middlewares to cloud provider models via `wrapLanguageModel` in `LLMProviderRegistry`
- [ ] 2.6: Write unit tests: PII blocked without consent, PII allowed with consent, local always allowed, audit entries created

---

### Story 29.3: Natural Language Knowledge Graph Query

As a user,
I want to type questions like "Who do I know at Google?" or "Show me contacts I haven't spoken to in 6 months" and get results from my Knowledge Graph,
So that I can explore my network using natural language instead of navigating filters and search fields.

**Acceptance Criteria:**

**Given** I type a natural language question in the search/command palette
**When** the question is sent to the NL query service
**Then** an LLM translates it into a structured KG query plan (query type, search terms, entity types, filters)
**And** the query plan is validated against a Zod schema before execution
**And** the KG query is executed and results are returned

**Given** the NL query service receives "Who do I know at Google?"
**When** the LLM generates a query plan
**Then** the plan includes: `query_type: 'fts' or 'semantic'`, `entity_types: ['Contact']`, `filters: { relation_type: 'works_at', company_name: 'Google' }`
**And** the query returns contacts with a works_at relationship to a "Google" company entity

**Given** no Ollama or cloud provider is available
**When** a natural language query is attempted
**Then** the user sees a message explaining that NL query requires a local or cloud LLM
**And** the message suggests installing Ollama or enabling cloud AI in Settings

**Given** the LLM returns a malformed query plan
**When** Zod validation fails
**Then** the system retries once with a clarified prompt
**And** if the retry also fails, the user sees "I couldn't understand that query — try rephrasing"

**Tasks:**

- [ ] 3.1: Create `src/services/kg/intelligence/NLQueryService.ts` — accepts natural language, calls LLM via `LLMProviderRegistry`, returns structured query plan
- [ ] 3.2: Define `KGQueryPlan` Zod schema: `{ query_type, search_terms, entity_types, filters, sort_by? }`
- [ ] 3.3: Build prompt template for NL→KG translation with KG schema context (entity types, relation types, observation categories)
- [ ] 3.4: Implement query plan executor that routes to existing `SearchServiceFacade` methods based on `query_type`
- [ ] 3.5: Create IPC handler `kg:intelligence:nlQuery` in `src/electron/handlers/migrated/intelligenceHandlers.ts`
- [ ] 3.6: Wire into command palette or search UI — detect NL input vs. keyword search
- [ ] 3.7: Write unit tests: query plan generation, Zod validation, executor routing, error/retry handling
- [ ] 3.8: Write integration tests with mocked LLM returning canned query plans

---

### Story 29.4: Cloud AI Provider Settings UI

As a user,
I want to configure cloud AI providers (Claude, OpenAI) in Settings with API key entry, connection testing, and usage tracking,
So that I can opt in to cloud AI features with full control and transparency.

**Acceptance Criteria:**

**Given** I navigate to Settings > AI Providers
**When** the panel renders
**Then** I see the current AI provider status: in-app SLM (always on), Ollama (detected/not detected), Cloud providers (not configured / configured)

**Given** I want to add a Claude API key
**When** I enter the key in the Anthropic API key field and click "Test Connection"
**Then** the system validates the key by making a minimal API call
**And** on success, shows "Connected" with the model name
**And** on failure, shows the error message from the API

**Given** I enable "Cloud AI" toggle
**When** the consent dialog appears
**Then** it explains what data may be sent to cloud providers
**And** I must explicitly confirm before cloud AI is activated
**And** the consent is saved as `ai.cloudConsented` setting

**Given** cloud AI has been used
**When** I view the AI Providers panel
**Then** I see cumulative token usage per provider (prompt tokens, completion tokens, total)
**And** usage resets monthly or on demand

**Tasks:**

- [ ] 4.1: Create `src/renderer/src/components/settings/panels/AIProvidersPanel.tsx` — provider status, API key fields, test buttons
- [ ] 4.2: Add i18n keys to `en.json` and `fr.json` for all AI provider settings strings
- [ ] 4.3: Add cloud consent dialog with privacy explanation and explicit confirmation
- [ ] 4.4: Store API keys encrypted via `kg:settings:update` with SecureConfigService
- [ ] 4.5: Implement `kg:ai:testConnection` IPC handler for API key validation
- [ ] 4.6: Display token usage from `ai_usage_log` (or settings-stored counters)
- [ ] 4.7: Wire panel into Settings page alongside existing Integrations panel
- [ ] 4.8: Write unit tests: panel rendering, API key save/load, consent flow, usage display

---

### Story 29.5: Entity Extraction and Dedup Quality Upgrade

As a user,
I want entity extraction and duplicate detection to use the best available LLM (Ollama or cloud) when available,
So that I get higher accuracy results while keeping the in-app SLM as a reliable fallback.

**Acceptance Criteria:**

**Given** Ollama is running with a capable model (e.g., Llama3)
**When** entity extraction is triggered
**Then** the extraction uses the Ollama model via `generateText` + Zod schema validation
**And** the Zod schema enforces the correct entity structure (name, type, confidence)
**And** results are measurably better than the in-app SLM for complex inputs

**Given** no Ollama or cloud provider is available
**When** entity extraction is triggered
**Then** the existing in-app SLM path (TransformersProvider) is used as before
**And** behavior is identical to the current implementation — zero regression

**Given** cloud AI is consented and an API key is configured
**When** dedup analysis is triggered with PII data
**Then** the privacy middleware evaluates whether cloud routing is allowed
**And** if consent is active, cloud models are used for higher-quality dedup reasoning
**And** if consent is not active, falls back to local providers

**Given** the LLM returns structured output via `generateText` + `Output.object()`
**When** the Zod schema validation runs
**Then** malformed responses are caught and the system falls back to the existing parsing path
**And** no error is surfaced to the user for schema validation failures

**Tasks:**

- [ ] 5.1: Create Zod schemas for entity extraction output and dedup analysis output
- [ ] 5.2: Update `EntityExtractionService` to try `LLMProviderRegistry.selectModel('extraction')` first, fall back to existing `AIProviderManager` path
- [ ] 5.3: Update `DuplicationIntelligenceService` to try `LLMProviderRegistry.selectModel('dedup')` first, fall back to existing path
- [ ] 5.4: Ensure privacy middleware is applied — PII-containing prompts only go to cloud if consented
- [ ] 5.5: Write unit tests: Ollama path, cloud path, fallback path, Zod validation failure recovery
- [ ] 5.6: Write comparative tests: run same inputs through SLM vs. Ollama, document quality difference

---
