# Story 29.3: Natural Language Knowledge Graph Query

Status: ready-for-dev

## Story

As a user,
I want to type questions like "Who do I know at Google?" or "Show me contacts I haven't spoken to in 6 months" and get results from my Knowledge Graph,
so that I can explore my network using natural language instead of navigating filters and search fields.

## Acceptance Criteria

1. **Given** I type a natural language question in the search/command palette **When** the question is sent to the NL query service **Then** an LLM translates it into a structured KG query plan (query type, search terms, entity types, filters), the query plan is validated against a Zod schema before execution, and the KG query is executed and results are returned.

2. **Given** the NL query service receives "Who do I know at Google?" **When** the LLM generates a query plan **Then** the plan includes: `query_type: 'fts' or 'semantic'`, `entity_types: ['Contact']`, `filters: { relation_type: 'works_at', company_name: 'Google' }` and the query returns contacts with a works_at relationship to a "Google" company entity.

3. **Given** no Ollama or cloud provider is available **When** a natural language query is attempted **Then** the user sees a message explaining that NL query requires a local or cloud LLM and the message suggests installing Ollama or enabling cloud AI in Settings.

4. **Given** the LLM returns a malformed query plan **When** Zod validation fails **Then** the system retries once with a clarified prompt, and if the retry also fails, the user sees "I couldn't understand that query -- try rephrasing."

5. **Given** the LLM generates a `KGQueryPlan` with potentially unsafe content (SQL-like strings, unknown filter keys, oversized search terms) **When** the plan is validated **Then** the strict Zod schema rejects it BEFORE it reaches the executor, AND the executor only accepts whitelisted enum values for `query_type`, `entity_types`, and `filters.relation_type`, AND no LLM-generated string is ever concatenated into a SQL query — all routing goes through `SearchServiceFacade` / `RelationshipServiceFacade` parameterized methods.

6. **Given** the NL query handler is invoked **When** more than 30 requests arrive in a 60-second window from the same session **Then** subsequent requests are rate-limited and the user sees a "slow down" message — matches the rate limit pattern of other intelligence handlers.

7. **Given** an NL query is routed through a cloud provider (Anthropic, OpenAI, or Mistral) **When** the request goes out **Then** it passes through Story 29-2's `PrivacyMiddleware` (sanitization + consent gate + audit log) before any network call — this story does not bypass the middleware.

## Tasks / Subtasks

- [ ] Task 1: Create `NLQueryService` (AC: #1, #2, #3, #4)
  - [ ] 1.1: Create `src/services/kg/intelligence/NLQueryService.ts` — accepts natural language, calls LLM via `LLMProviderRegistry.selectModel('query')`, returns structured query plan
  - [ ] 1.2: Handle no-provider-available case: return a typed error indicating NL query requires Tier 2+ LLM (AC: #3)
- [ ] Task 2: Define **strict** `KGQueryPlan` Zod schema (AC: #1, #2, #5)
  - [ ] 2.1: Create `src/services/kg/intelligence/nl-query-types.ts` with a HARDENED Zod schema:

    ```typescript
    const ALLOWED_ENTITY_TYPES = ['Contact', 'Company', 'Note', 'Tag'] as const;
    const ALLOWED_RELATION_TYPES = [
      'works_at',
      'formerly_at',
      'knows',
      'reported_to',
      'member_of',
      'tagged_with',
    ] as const;
    const ALLOWED_SORT_FIELDS = [
      'relevance',
      'last_interaction',
      'name',
      'created_at',
    ] as const;

    export const KGQueryPlanSchema = z
      .object({
        query_type: z.enum(['fts', 'semantic', 'graph']),
        search_terms: z
          .array(
            z
              .string()
              .min(1)
              .max(100)
              .regex(/^[\w\s\-'.@àâäéèêëïîôöùûüç]*$/iu)
          )
          .max(10),
        entity_types: z.array(z.enum(ALLOWED_ENTITY_TYPES)).min(1).max(5),
        filters: z
          .object({
            relation_type: z.enum(ALLOWED_RELATION_TYPES).optional(),
            company_name: z.string().min(1).max(255).optional(),
            date_range: z
              .object({
                start: z.string().datetime(),
                end: z.string().datetime(),
              })
              .optional(),
            last_interaction_before_days: z
              .number()
              .int()
              .positive()
              .max(3650)
              .optional(),
          })
          .strict()
          .optional(),
        sort_by: z.enum(ALLOWED_SORT_FIELDS).optional(),
      })
      .strict();
    ```

  - [ ] 2.2: Export TypeScript type via `z.infer<typeof KGQueryPlanSchema>`
  - [ ] 2.3: Export allowed-values constants so the executor can defensively re-check them
  - [ ] 2.4: Register schema in `src/electron/validation/schemas.ts` for IPC handler validation

- [ ] Task 3: Build prompt template (AC: #1, #2)
  - [ ] 3.1: Build system prompt providing KG schema context: entity types (`Contact`, `Company`), relation types (`works_at`, `formerly_at`, `knows`, `reported_to`), observation categories
  - [ ] 3.2: Include the Zod schema as JSON Schema in the prompt so the LLM knows the expected output format
  - [ ] 3.3: Build the retry prompt for Zod validation failures with the validation error message included (AC: #4)
- [ ] Task 4: Implement **safe** query plan executor (AC: #1, #2, #5)
  - [ ] 4.1: Create `src/services/kg/intelligence/NLQueryExecutor.ts`. Routes `KGQueryPlan` to existing facade methods:
    - `query_type === 'fts'` → `SearchServiceFacade.fullTextSearch(searchTerms.join(' '), entityTypes)`
    - `query_type === 'semantic'` → `SearchServiceFacade.semanticSearch(searchTerms.join(' '), entityTypes)`
    - `query_type === 'graph'` → `RelationshipServiceFacade.traverse(...)` with whitelisted filters only
  - [ ] 4.2: **NEVER** concatenate any LLM-generated string into a SQL fragment. All values pass through facade methods as parameters; the facades use prepared statements.
  - [ ] 4.3: Defensive re-check: verify `query_type`, `entity_types`, and `filters.relation_type` against exported allow-lists before calling the facade. If any value fails, return `NL_QUERY_PLAN_INVALID` and log to audit.
  - [ ] 4.4: Apply post-processing filters (e.g., `last_interaction_before_days`) in-memory on result sets; do NOT push them through SQL when not directly supported.
  - [ ] 4.5: Inherit `SearchServiceFacade`'s 3-second query timeout — on exceed, surface as `NL_QUERY_TIMEOUT`.
- [ ] Task 5: Create IPC handler with rate limiting (AC: #1, #6)
  - [ ] 5.1: Add `kg:intelligence:nlQuery` channel to `src/electron/handlers/migrated/intelligenceHandlers.ts`
  - [ ] 5.2: Handler accepts `{ query: string }` (validated `z.string().min(1).max(500)`), calls `NLQueryService`, returns `{ results, queryPlan, error? }`
  - [ ] 5.3: Apply rate limiting via the existing intelligence handler mechanism — 30 requests / 60 seconds per session. On limit exceeded, return `RATE_LIMITED` with retry-after.
  - [ ] 5.4: Validate the NL string is non-empty and within length bounds BEFORE calling the LLM.
- [ ] Task 6: Wire into Command Palette UI (AC: #1, #3)
  - [ ] 6.1: Detect NL input vs. keyword search in `useCommandPaletteLogic.ts` — heuristic: if input is a question (starts with who/what/show/find/which/how many, or ends with ?) route to NL query
  - [ ] 6.2: Add NL query mode indicator in `CommandPalette.tsx` (e.g., sparkle icon when NL mode detected)
  - [ ] 6.3: Display "NL query requires Ollama or cloud AI" message when no provider available (AC: #3)
  - [ ] 6.4: Display retry/rephrase error message for failed query plans (AC: #4)
  - [ ] 6.5: Add i18n keys for all new user-facing strings to `en.json` and `fr.json`
- [ ] Task 7: Write tests (AC: #1, #2, #3, #4, #5, #6, #7)
  - [ ] 7.1: Unit tests for `NLQueryService`: query plan generation, retry logic, no-provider handling
  - [ ] 7.2: Unit tests for Zod schema validation: valid plans pass; invalid plans rejected including: unknown `query_type`, `entity_types` outside allow-list, unknown filter keys (`.strict()`), oversized `search_terms`, SQL injection probes (`' OR '1'='1`, `;DROP TABLE`, `--`), arrays > 10
  - [ ] 7.3: Unit tests for query plan executor:
    - Correct routing per `query_type`
    - Defensive re-check rejects hand-crafted plan bypassing Zod → `NL_QUERY_PLAN_INVALID`
    - No SQL concatenation (mock facade, assert parameter passing)
    - 3-second timeout honoured
  - [ ] 7.4: Unit tests for NL detection heuristic in command palette
  - [ ] 7.5: Integration tests with mocked LLM returning canned query plans
  - [ ] 7.6: Rate-limit tests: 31 rapid requests <60s → 31st returns `RATE_LIMITED`
  - [ ] 7.7: Privacy middleware integration test: cloud provider path goes through 29-2 middleware BEFORE LLM invocation. Mock `consentService.hasConsent` → false → verify LLM never called and user gets `AI_CLOUD_CONSENT_REVOKED`. Test for all three cloud providers (anthropic, openai, mistral).
  - [ ] 7.8: Input validation: empty NL string → rejected before LLM call; 1000-char NL string → rejected before LLM call

## Dev Notes

### Architecture Context

This story is **HARD-BLOCKED** by Stories 29-1 and 29-2:

- **29-1 dependency**: `LLMProviderRegistry.selectModel('query')` must return a usable `LanguageModelV2`. 29-1 also installs the `ai`, `@ai-sdk/anthropic`, `@ai-sdk/openai`, `@ai-sdk/mistral`, and `ai-sdk-ollama` packages — without them, this story has no LLM client.
- **29-2 dependency**: when `selectModel('query')` returns a cloud-tier model, the registry returns it ALREADY WRAPPED with `PrivacyMiddleware` (sanitization + consent gate + audit log). 29-3 does NOT invoke the middleware directly. If 29-2 hasn't landed, cloud providers must be unreachable from this story (registry returns null for cloud, only returns Ollama). Do not bypass the middleware for expediency.

Do not stub these dependencies in production code. Use mocks only at the test boundary.

### Security: LLM Output is Untrusted

Treat every LLM-returned value as **adversarial input**. The user's NL query is also untrusted. Defenses, in order:

1. **Input length cap**: NL string ≤ 500 chars
2. **Strict Zod schema** with `.strict()`, regex constraints, enum allow-lists
3. **Defensive re-check** in the executor
4. **Parameterized facade calls** — no LLM string embedded in SQL
5. **Rate limiting** at IPC handler (30/60s)
6. **Audit logging** via the registry's wrapped middleware

Threat model: malicious or compromised LLM attempting SQL injection, prompt-injection escapes, or unauthorized queries. Schema + executor reject all of these by construction.

**LLM invocation pattern** — Use Vercel AI SDK v6 `generateText` with `Output.object()` and Zod schema:

```typescript
import { generateText, Output } from 'ai';
const { object } = await generateText({
  model: registry.languageModel(selectedModelId),
  output: Output.object({ schema: KGQueryPlanSchema }),
  prompt: buildNLQueryPrompt(userQuestion),
});
```

**Embeddings are NOT involved** — NL query uses text generation (Tier 2/3 LLMs), not the embedding pipeline. The existing `EmbeddingService` and `all-MiniLM-L6-v2` are untouched.

### Existing Code to Reuse (DO NOT Reinvent)

| Component                   | Location                                                 | Usage                                                                           |
| --------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `SearchServiceFacade`       | `src/services/kg/SearchServiceFacade.ts`                 | Route `fts` and `semantic` query types                                          |
| `RelationshipServiceFacade` | `src/services/kg/RelationshipServiceFacade.ts`           | Route `graph` query type for traversals                                         |
| `IntelligenceServiceFacade` | `src/services/kg/IntelligenceServiceFacade.ts`           | May host `nlQuery()` as new method                                              |
| `CommandPalette`            | `src/renderer/src/components/CommandPalette/`            | Existing Cmd+K palette — add NL detection, not a new component                  |
| `useCommandPaletteLogic`    | `src/renderer/src/hooks/ui/useCommandPaletteLogic.ts`    | Hook driving command palette — add NL query branch here                         |
| `intelligenceHandlers`      | `src/electron/handlers/migrated/intelligenceHandlers.ts` | Add `kg:intelligence:nlQuery` channel                                           |
| `AIProviderManager`         | `src/services/ai/AIProviderManager.ts`                   | Existing 2-tier system — DO NOT modify, new registry is additive                |
| `OllamaProvider`            | `src/services/ai/OllamaProvider.ts`                      | Existing Ollama integration — will be replaced by `ai-sdk-ollama` in Story 29.1 |

### Naming Conventions

- Backend (service, handler, types): `snake_case` — `query_type`, `search_terms`, `entity_types`, `relation_type`, `company_name`
- Frontend (React, hooks): `camelCase` — `queryType`, `searchTerms`, `entityTypes`
- Transformer layer converts between the two at the IPC boundary

### i18n Keys Required

All user-facing strings via `useTranslation()`. Add to both `src/renderer/src/i18n/locales/en.json` and `fr.json`:

- `intelligence.nlQuery.noProvider` — "Natural language query requires a local LLM (Ollama) or cloud AI provider. Configure in Settings > AI Providers."
- `intelligence.nlQuery.parseError` — "I couldn't understand that query -- try rephrasing."
- `intelligence.nlQuery.processing` — "Understanding your question..."
- `intelligence.nlQuery.modeLabel` — "AI Query"

### Testing Standards

- Vitest with happy-dom for renderer tests, node for service tests
- Mock `ai` package at module level (same pattern as `better-sqlite3` mocks in `vitest.setup.ts`)
- Mock `LLMProviderRegistry.selectModel()` to return a mock model in unit tests
- For integration tests: mock LLM returns canned `KGQueryPlan` objects, verify end-to-end flow through executor to SearchServiceFacade
- Add i18n keys to `tests/setup/vitest.setup.ts` or `tests/setup/i18n-setup.ts` for test translation resolution

### Dependencies

This story requires these npm packages (should be added in Story 29.1):

- `ai` (Vercel AI SDK v6) — `generateText`, `Output.object()`, `createProviderRegistry`
- `@ai-sdk/anthropic` — Claude provider
- `@ai-sdk/openai` — OpenAI provider
- `ai-sdk-ollama` — Ollama provider (by jagreehal, v3+ for AI SDK v6)

If Story 29.1 is not yet implemented, mock the `ai` package in tests and create a minimal `LLMProviderRegistry` stub.

### Security Considerations

- Cloud providers must go through privacy middleware from Story 29.2 (`wrapLanguageModel`)
- NL queries contain user intent but NOT contact PII (the user types "Who do I know at Google?", not raw PII). However, the LLM prompt may include KG schema context — ensure no actual contact data is included in the system prompt.
- Audit trail: log each NL query execution (provider used, timestamp, success/failure) via existing audit infrastructure from Epic 6.

### Error Handling

- No LLM available: return typed error, UI shows `intelligence.nlQuery.noProvider`
- Zod validation failure: retry once with clarified prompt including the Zod error message, then return typed error, UI shows `intelligence.nlQuery.parseError`
- LLM timeout: respect existing AI timeout (60s from architecture), graceful fallback message
- Search execution failure: return partial results with error indicator

### Project Structure Notes

- New files: `src/services/kg/intelligence/NLQueryService.ts`, `src/services/kg/intelligence/nl-query-types.ts`
- Modified files: `src/electron/handlers/migrated/intelligenceHandlers.ts`, `src/renderer/src/components/CommandPalette/useCommandPaletteLogic.ts`, `src/renderer/src/components/CommandPalette/CommandPalette.tsx`, `src/renderer/src/i18n/locales/en.json`, `src/renderer/src/i18n/locales/fr.json`
- Test files: `tests/unit/services/kg/intelligence/NLQueryService.test.ts`, `tests/unit/services/kg/intelligence/nl-query-types.test.ts`, `tests/integration/services/kg/intelligence/NLQueryService.integration.test.ts`, `tests/unit/components/CommandPalette/nlQueryDetection.test.ts`

### References

- [Source: `_bmad-output/planning-artifacts/epics/epic-29-multi-tier-llm-provider.md` ## Epic 29, Story 29.3]
- [Source: `_bmad-output/planning-artifacts/research/technical-llm-provider-abstraction-research-2026-03-16.md` — Vercel AI SDK integration pattern, `generateText` + `Output.object()` API, provider registry, `wrapLanguageModel` middleware]
- [Source: `_bmad-output/planning-artifacts/architecture.md` — AI worker isolation, IPC handler patterns, naming conventions, error handling patterns]
- [Source: `src/services/kg/SearchServiceFacade.ts` — existing search methods for query plan execution]
- [Source: `src/renderer/src/components/CommandPalette/` — existing command palette for UI integration]
- [Source: `src/electron/handlers/migrated/intelligenceHandlers.ts` — existing intelligence IPC handlers]

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List
