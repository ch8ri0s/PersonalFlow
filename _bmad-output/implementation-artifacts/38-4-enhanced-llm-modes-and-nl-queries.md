# Story 38.4: Enhanced LLM Modes + NL Queries

Status: done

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

- [x] Task 1: Add enhanced extraction path to `ChatExtractionService` (AC: #1, #4)
  - [x] Add constructor dependency: `private readonly llmRegistry?: LLMProviderRegistry`
  - [x] In `extractFromMessage()` and `extractBatchFromMessage()` (from 38.1/38.2), check if `llmRegistry` has an available provider via `llmRegistry.selectModel()`
  - [x] If provider available: build a structured extraction prompt, call LLM via AI SDK generateText, parse JSON output
  - [x] If provider unavailable or inference fails: fall through to existing heuristic extraction path (no error surfaced)
  - [x] Add unit tests: provider-available path (mock registry + model), provider-unavailable fallback, inference error fallback

- [x] Task 2: Add query intent detection (AC: #2, #5)
  - [x] Create `src/services/kg/chat/ChatIntentClassifier.ts`
  - [x] Implement `classifyIntent(message: string): 'query' | 'write'`
    - Query patterns: starts with "who", "show me", "list", "find", "what contacts", "which", "how many", question marks at end
    - Default: 'write' (conservative — false positive loses data)
  - [x] Keep classifier purely heuristic (no LLM call) — fast, deterministic, no latency
  - [x] Create renderer-side mirror at `src/renderer/src/components/AIAssistant/utils/intentClassifier.ts`
  - [x] Add exhaustive unit tests covering 78+ patterns (query and write)

- [x] Task 3: Add `kg:chat:query` IPC handler (AC: #2, #3, #6)
  - [x] Add Zod schema to `src/electron/validation/chatSchemas.ts`:
    ```
    kg:chat:query: {
      message: z.string().min(1).max(2000),
      session_id: z.string().uuid().optional(),
    }
    ```
  - [x] Add handler to `src/electron/handlers/migrated/chatHandlers.ts` — lazily constructs NLQueryService
  - [x] SERVICE_UNAVAILABLE guard + NL_QUERY_NO_PROVIDER error code, rate limit 30/min
  - [x] Add unit tests: SERVICE_UNAVAILABLE guard, NL_QUERY_NO_PROVIDER guard, rate limit

- [x] Task 4: Expose `kg:chat:query` in preload and update routing in hook (AC: #2, #5, #6)
  - [x] Add `window.kg.chat.query()` to `src/main/preload.ts`
  - [x] In `useChatMessages.ts` `sendMessage()`, intent classification via `classifyIntent()` routes query -> handleQueryFlow, enrichment -> handleEnrichmentFlow, write -> handleExtractionFlow
  - [x] Renderer-side intent classifier at `src/renderer/src/components/AIAssistant/utils/intentClassifier.ts`
  - [x] Add `type: 'query-result'` to `ChatMessageData` union with `queryResultData: QueryResultData` payload
  - [x] TypeScript check passes

- [x] Task 5: Add `QueryResultMessage` component (AC: #6)
  - [x] Create `src/renderer/src/components/AIAssistant/components/QueryResultMessage.tsx`
  - [x] Render: query results as a list of entity cards with name + type + entity-type icons
  - [x] Empty state: "No contacts found matching your query."
  - [x] All strings via `useTranslation()`; semantic `<ul>/<li>` HTML; keyboard navigable (tabindex=0)
  - [x] Add `en.json`/`fr.json` keys: `chat.query.*`
  - [x] Add to `tests/setup/i18n-setup.ts` i18n resources
  - [x] Update `ChatMessage.tsx` to render `<QueryResultMessage>` for `type === 'query-result'`
  - [x] Unit tests: empty state, populated state, semantic list, keyboard navigation, entity type labels (7 tests)

- [x] Task 6: Wire `ChatExtractionService` enhanced path (AC: #1)
  - [x] Updated `getExtractionService()` in `chatHandlers.ts` to pass `services.llmRegistry`
  - [x] `ChatExtractionService` constructor accepts optional `llmRegistry`
  - [x] Enhanced extraction extracted to `ChatEnhancedExtraction.ts` helper
  - [x] Graceful fallback verified by unit tests (6 tests)

- [x] Task 7: Update IPC contract integrity snapshot and final verification (AC: #8)
  - [x] Snapshot updated for `kg:chat:query`
  - [x] TypeScript check passes
  - [x] ESLint passes (--max-warnings=0)
  - [x] 244 tests pass across 18 test files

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

- Epic spec: `_bmad-output/planning-artifacts/archive/epics-ai-chat.md` (FR-AC13, FR-AC15, FR-AC16)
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

claude-sonnet-4-6 (implementation) · claude-fable-5 (Epic 38 completion review pass, 2026-07-06)

### Debug Log References

### Completion Notes List

- Verified: `kg:chat:query` genuinely reuses NLQueryService (FR-AC16, no duplicated query logic); enhanced extraction is registry-backed with never-throw silent fallback (AC #4); backend classifier is authoritative with redirect_to handling (IG-1).
- FIXED: restored NL-query results rendered as a raw JSON blob after session reopen (`{"results":[...]}` bubble) — query-result messages now persist a readable name-list summary (`summarizeQueryResultForPersistence`).
- FIXED: renderer classifier mirror drift — the bare trailing-`?` cue misrouted "Add Bob to contacts?" to the query channel (rescued only by the backend redirect at the cost of a round trip). The renderer now mirrors the backend's write-verb-opener guard.

### File List

- src/renderer/src/components/AIAssistant/utils/intentClassifier.ts
- src/renderer/src/components/AIAssistant/hooks/chatMessagePersistence.ts, useChatMessages.ts
