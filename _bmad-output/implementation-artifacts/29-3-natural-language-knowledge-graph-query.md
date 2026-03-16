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

## Tasks / Subtasks

- [ ] Task 1: Create `NLQueryService` (AC: #1, #2, #3, #4)
  - [ ] 1.1: Create `src/services/kg/intelligence/NLQueryService.ts` — accepts natural language, calls LLM via `LLMProviderRegistry.selectModel('query')`, returns structured query plan
  - [ ] 1.2: Handle no-provider-available case: return a typed error indicating NL query requires Tier 2+ LLM (AC: #3)
- [ ] Task 2: Define `KGQueryPlan` Zod schema (AC: #1, #2)
  - [ ] 2.1: Create `src/services/kg/intelligence/nl-query-types.ts` with Zod schema: `{ query_type: z.enum(['fts','semantic','graph']), search_terms: z.array(z.string()), entity_types: z.array(z.string()), filters: z.object({ relation_type, company_name, date_range, ... }).optional(), sort_by: z.string().optional() }`
  - [ ] 2.2: Export TypeScript type inferred from Zod schema via `z.infer<typeof KGQueryPlanSchema>`
- [ ] Task 3: Build prompt template (AC: #1, #2)
  - [ ] 3.1: Build system prompt providing KG schema context: entity types (`Contact`, `Company`), relation types (`works_at`, `formerly_at`, `knows`, `reported_to`), observation categories
  - [ ] 3.2: Include the Zod schema as JSON Schema in the prompt so the LLM knows the expected output format
  - [ ] 3.3: Build the retry prompt for Zod validation failures with the validation error message included (AC: #4)
- [ ] Task 4: Implement query plan executor (AC: #1, #2)
  - [ ] 4.1: Create executor that routes `KGQueryPlan` to existing `SearchServiceFacade` methods: `fts` -> `searchEntities()`, `semantic` -> `semanticSearch()`, `graph` -> graph traversal via `RelationshipServiceFacade`
  - [ ] 4.2: Apply filters from query plan (relation_type, company_name) as post-processing or as parameters to existing search methods
- [ ] Task 5: Create IPC handler (AC: #1)
  - [ ] 5.1: Add `kg:intelligence:nlQuery` channel to `src/electron/handlers/migrated/intelligenceHandlers.ts`
  - [ ] 5.2: Handler accepts `{ query: string }`, calls `NLQueryService`, returns `{ results, queryPlan, error? }`
- [ ] Task 6: Wire into Command Palette UI (AC: #1, #3)
  - [ ] 6.1: Detect NL input vs. keyword search in `useCommandPaletteLogic.ts` — heuristic: if input is a question (starts with who/what/show/find/which/how many, or ends with ?) route to NL query
  - [ ] 6.2: Add NL query mode indicator in `CommandPalette.tsx` (e.g., sparkle icon when NL mode detected)
  - [ ] 6.3: Display "NL query requires Ollama or cloud AI" message when no provider available (AC: #3)
  - [ ] 6.4: Display retry/rephrase error message for failed query plans (AC: #4)
  - [ ] 6.5: Add i18n keys for all new user-facing strings to `en.json` and `fr.json`
- [ ] Task 7: Write tests (AC: #1, #2, #3, #4)
  - [ ] 7.1: Unit tests for `NLQueryService`: query plan generation, retry logic, no-provider handling
  - [ ] 7.2: Unit tests for Zod schema validation: valid plans pass, invalid plans rejected
  - [ ] 7.3: Unit tests for query plan executor: correct routing to SearchServiceFacade methods
  - [ ] 7.4: Unit tests for NL detection heuristic in command palette
  - [ ] 7.5: Integration tests with mocked LLM returning canned query plans (end-to-end: NL string -> query plan -> search results)

## Dev Notes

### Architecture Context

This story depends on Stories 29.1 (LLM Provider Registry) and 29.2 (Privacy Middleware) being complete. The `LLMProviderRegistry` must exist with `selectModel('query')` returning the best available model. If those stories are not yet implemented, stub `LLMProviderRegistry` with a minimal interface.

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

- [Source: `_bmad-output/planning-artifacts/epics.md` ## Epic 29, Story 29.3]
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
