# Story 38.4: Enhanced LLM Modes + NL Queries

Status: ready-for-dev

## Story

As a PersonalFLOW user,
I want to use smarter AI extraction when a better model is available (Gemma 3 local via Epic 23, or cloud LLMs via Epic 29) and optionally query my Knowledge Graph using natural language ("Who did I meet last week?"),
so that the chat assistant improves automatically as my AI configuration improves, and I can retrieve information conversationally as well as record it.

## Acceptance Criteria

1. **[FR-AC13] Enhanced extraction with Epics 23/29**: When `LLMProviderRegistry` has a capable provider configured (Ollama with Gemma 3, or cloud LLMs via Anthropic/OpenAI/Mistral), `ChatExtractionService` uses that provider for richer extraction instead of the heuristic flan-t5 path.
2. **[FR-AC15] NL KG queries (optional)**: The chat understands query-intent messages ("Who did I meet last week?", "Show me contacts at Google") and routes them to `NLQueryService` instead of the extraction flow.
3. **[FR-AC16] MCP-reusable query patterns**: NL query results returned via `kg:chat:query` use the same `NLQueryService` already consumed by `kg:intelligence:nlQuery` — no duplicate query logic.
4. **Graceful degradation**: If no enhanced provider is available, `ChatExtractionService` silently falls back to the heuristic extraction path from Stories 38.1/38.2. No error shown to user.
5. **Query intent detection**: The system distinguishes query-intent ("Who…", "Show me…", "List…", "Find…", "What contacts…") from write-intent messages ("just met…", "had coffee with…"). Edge cases default to write-intent.
6. **Query results in chat**: NL query results are rendered as a structured list message in the chat (not a preview card — no confirmation needed for reads).
7. **i18n**: All new user-facing strings use `useTranslation()` keys.
8. **No regressions**: Fully additive — Stories 38.1, 38.2, 38.3 features unchanged. No modifications to `NLQueryService`, `NLQueryExecutor`, or any existing `kg:intelligence:*` handlers.

## Tasks / Subtasks

- [ ] Task 1: Add enhanced extraction path to `ChatExtractionService` (AC: #1, #4)
  - [ ] Add constructor dependency: `private readonly llmRegistry?: LLMProviderRegistry`
  - [ ] In `extractFromMessage()` and `extractBatchFromMessage()` (from 38.1/38.2), check if `llmRegistry` has an available provider via `llmRegistry.getActiveModel()` (or equivalent method)
  - [ ] If provider available: build a structured extraction prompt using `buildExtractionPrompt()` from `src/services/kg/intelligence/extraction/prompts.ts`, call `llmRegistry.getActiveModel()` to run inference, parse JSON output
  - [ ] If provider unavailable or inference fails: fall through to existing heuristic extraction path (no error surfaced)
  - [ ] Add unit tests: provider-available path (mock registry + model), provider-unavailable fallback, inference error fallback

- [ ] Task 2: Add query intent detection (AC: #2, #5)
  - [ ] Create `src/services/kg/chat/ChatIntentClassifier.ts`
  - [ ] Implement `classifyIntent(message: string): 'query' | 'write' | 'enrich'`
    - Query patterns: starts with "who", "show me", "list", "find", "what contacts", "which", "how many", question marks at end
    - Enrich patterns: message context (from 38.3 session) + pronoun patterns
    - Default: 'write'
  - [ ] Keep classifier purely heuristic (no LLM call) — fast, deterministic, no latency
  - [ ] Add exhaustive unit tests covering all query/write patterns and edge cases

- [ ] Task 3: Add `kg:chat:query` IPC handler (AC: #2, #3, #6)
  - [ ] Add Zod schema to `src/electron/validation/schemas.ts`:
    ```
    kg:chat:query: {
      message: z.string().min(1).max(2000),
      session_id: z.string().uuid().optional(),
    }
    ```
  - [ ] Add handler to `src/electron/handlers/migrated/chatHandlers.ts`:
    - Delegate to `services.kgIntelligenceService.nlQuery({ query: params.message })` (reuses existing `NLQueryService`)
    - Return `ServiceResult<NLQueryResult>` unchanged
    - `SERVICE_UNAVAILABLE` guard (return, not throw)
    - Rate limit: 30/min
  - [ ] Add unit tests: routing to nlQuery, SERVICE_UNAVAILABLE guard, response passthrough

- [ ] Task 4: Expose `kg:chat:query` in preload and update routing in hook (AC: #2, #5, #6)
  - [ ] Add `window.kg.chat.query()` to `src/electron/preload/index.ts`
  - [ ] In `useChatMessages.ts` `sendMessage()`, add intent classification step:
    ```typescript
    // Before the pronoun check (38.3):
    const intent = classifyIntent(messageText);  // pure function, import from renderer-side util
    if (intent === 'query') {
      // Route to window.kg.chat.query(...)
      // Append result as type: 'query-result' message
    } else if (intent === 'enrich' ...) {
      // Route to enrich (38.3)
    } else {
      // Route to extract / extractBatch (38.1/38.2)
    }
    ```
  - [ ] Create a renderer-side intent classifier utility at `src/renderer/src/components/AIAssistant/utils/intentClassifier.ts` (re-export/mirror of `ChatIntentClassifier` logic — do NOT import from backend services in renderer)
  - [ ] Add `type: 'query-result'` to `ChatMessageData` union with `queryResult: NLQueryResult` payload
  - [ ] Run `npm run typecheck`

- [ ] Task 5: Add `QueryResultMessage` component (AC: #6)
  - [ ] Create `src/renderer/src/components/AIAssistant/components/QueryResultMessage.tsx`
  - [ ] Render: query results as a list of contact/entity cards with name + type + link to contact profile
  - [ ] Empty state: "No contacts found matching your query"
  - [ ] All strings via `useTranslation()`; semantic list HTML; keyboard navigable
  - [ ] Add `en.json`/`fr.json` keys: `chat.query.*`
  - [ ] Add to `tests/setup/vitest.setup.ts` i18n resources
  - [ ] Update `ChatMessage.tsx` to render `<QueryResultMessage>` for `type === 'query-result'`
  - [ ] Unit test the component (empty state, populated state, entity link click)

- [ ] Task 6: Wire `ChatExtractionService` enhanced path into `ServiceManager` (AC: #1)
  - [ ] Check how services are instantiated in `src/electron/initialization/intelligence-services.ts` or `ServiceManager`
  - [ ] Pass `LLMProviderRegistry` instance to `ChatExtractionService` constructor if available
  - [ ] Add integration test (or extend unit test) verifying the service falls back gracefully when registry is undefined

- [ ] Task 7: Update IPC contract integrity snapshot and final verification (AC: #8)
  - [ ] Run `npm run test:unit -- --testPathPattern=ipc-contract-integrity` to update snapshot with `kg:chat:query`
  - [ ] Run full unit suite: `npm run test:unit`
  - [ ] Run `npm run typecheck` and `npm run lint`

## Dev Notes

### Architecture Constraints

- **Additive only** (NFR-AC6): Do NOT modify `NLQueryService`, `NLQueryExecutor`, `intelligenceHandlers.ts`, or any existing `kg:intelligence:nlQuery` handler. The chat query path reuses those services as-is.
- **No renderer → backend service imports**: The renderer `intentClassifier.ts` must be a self-contained utility (pure functions, no imports from `src/services/`). The backend `ChatIntentClassifier.ts` can live in `src/services/kg/chat/` and be called from handlers. Keep the two in sync manually.
- **LLMProviderRegistry interface**: The registry uses Vercel AI SDK. The key method is likely `getModel(featureKey)` or similar. Check `src/services/ai/LLMProviderRegistry.ts` for the exact method. Wrap the call in try/catch — if the registry throws (no provider configured), fall back silently.
- **Extraction prompt + LLM call pattern**: Use `buildExtractionPrompt(text)` from `src/services/kg/intelligence/extraction/prompts.ts` (already hardened in Story 38.1 Task 1). The response will be a JSON string — parse and validate with Zod before using.
- **Query intent is best-effort**: Intentionally conservative — only clear query patterns route to `nlQuery`. Ambiguous messages go to `extract`. This is correct: a false positive (routing a write to query) loses data; a false negative (routing a query to extract) just shows a "no contact extracted" preview which the user can dismiss.
- **`NLQueryResult` type**: Find the return type of `NLQueryService.query()` in `src/services/kg/intelligence/NLQueryService.ts` — use that type directly without re-defining it.

### Enhanced extraction prompt pattern

```typescript
// In ChatExtractionService.extractFromMessage() — enhanced path
import { buildExtractionPrompt } from '../intelligence/extraction/prompts';

const prompt = buildExtractionPrompt(message);
const model = await llmRegistry.getActiveModel(); // check exact method name in LLMProviderRegistry.ts
if (model) {
  try {
    const rawJson = await model.doGenerate({ prompt }); // verify exact API
    const parsed = JSON.parse(rawJson);
    // validate with Zod, convert to ChatExtractionResult
  } catch {
    // fall through to heuristic path
  }
}
// heuristic path (existing logic from 38.1)
```

### Intent classifier pattern

```typescript
// src/services/kg/chat/ChatIntentClassifier.ts (backend)
// src/renderer/src/components/AIAssistant/utils/intentClassifier.ts (renderer mirror)

const QUERY_PATTERNS = [
  /^(who|what|which|how many|show me|list|find|display)/i,
  /\?$/,
  /^(contacts?|people|companies?).*(at|from|in)/i,
];

export function classifyIntent(message: string): 'query' | 'write' {
  return QUERY_PATTERNS.some((p) => p.test(message.trim())) ? 'query' : 'write';
}
```

Note: The `'enrich'` intent is detected by the existing pronoun check in `useChatMessages` (Story 38.3) — `classifyIntent` only needs `'query'` vs `'write'` at this layer.

### Testing standards

- **`ChatIntentClassifier` tests**: exhaustive table-driven tests covering 20+ patterns (questions, commands, write intents, edge cases)
- **`ChatExtractionService` enhanced-path tests**: mock `LLMProviderRegistry`, assert JSON parse, assert fallback when model throws
- **`kg:chat:query` handler test**: assert it calls `kgIntelligenceService.nlQuery`, passes query param, returns result unchanged
- **`QueryResultMessage` tests**: empty state, list rendering, entity name truncation

### Source Tree Components to Touch

**New files:**

- `src/services/kg/chat/ChatIntentClassifier.ts`
- `src/renderer/src/components/AIAssistant/utils/intentClassifier.ts`
- `src/renderer/src/components/AIAssistant/components/QueryResultMessage.tsx`
- `tests/unit/services/kg/chat/ChatIntentClassifier.test.ts`

**Existing files to modify:**

- `src/services/kg/chat/ChatExtractionService.ts` — add LLMProviderRegistry constructor dep + enhanced path
- `src/electron/handlers/migrated/chatHandlers.ts` — add `kg:chat:query` handler
- `src/electron/validation/schemas.ts` — add `kg:chat:query` schema
- `src/electron/preload/index.ts` — expose `window.kg.chat.query`
- `src/electron/initialization/intelligence-services.ts` — pass LLMProviderRegistry to ChatExtractionService
- `src/renderer/src/components/AIAssistant/hooks/useChatMessages.ts` — add intent routing
- `src/renderer/src/components/AIAssistant/components/ChatMessage.tsx` — render QueryResultMessage
- `src/renderer/src/i18n/locales/en.json` — `chat.query.*`
- `src/renderer/src/i18n/locales/fr.json` — same keys
- `tests/setup/vitest.setup.ts` — add new i18n keys
- `tests/unit/services/kg/chat/ChatExtractionService.test.ts` — add enhanced path tests
- `tests/unit/electron/handlers/chatHandlers.test.ts` — extend with query handler
- `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap` — update

### References

- Epic spec: `_bmad-output/planning-artifacts/epics-ai-chat.md` (FR-AC13, FR-AC15, FR-AC16)
- Story 38.1: `_bmad-output/implementation-artifacts/38-1-extraction-engine-and-fast-confirmation.md`
- Story 38.2: `_bmad-output/implementation-artifacts/38-2-event-notes-and-tags-and-batch-extraction.md`
- Story 38.3: `_bmad-output/implementation-artifacts/38-3-multi-turn-conversation-and-enrichment.md`
- LLMProviderRegistry: `src/services/ai/LLMProviderRegistry.ts`
- NLQueryService: `src/services/kg/intelligence/NLQueryService.ts`
- NLQueryExecutor: `src/services/kg/intelligence/NLQueryExecutor.ts`
- Extraction prompts (hardened in 38.1): `src/services/kg/intelligence/extraction/prompts.ts`
- ChatExtractionService (38.1): `src/services/kg/chat/ChatExtractionService.ts`
- Intelligence service initialization: `src/electron/initialization/intelligence-services.ts`

## Dev Agent Record

### Agent Model Used

claude-sonnet-4-6

### Debug Log References

### Completion Notes List

### File List
