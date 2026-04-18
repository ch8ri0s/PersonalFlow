# Story 38.1: Extraction Engine + Fast Confirmation

Status: ready-for-dev

## Story

As a PersonalFLOW user,
I want to type a natural language message in the right sidebar chat (e.g., "just met Olivier Schaer from Acme") and immediately see a structured preview card of the proposed KG actions,
so that I can confirm or dismiss the extraction with a single action and capture contacts faster than using the manual form flow.

## Acceptance Criteria

1. **[FR-AC1] Single-contact extraction**: Typing a message like "just met John Smith, CEO at Google" in the chat displays a preview card showing the proposed new Contact entity (name, title, company).
2. **[FR-AC3] Dedup detection**: If the extracted contact already exists in the KG (matched by name or email), the preview card shows a "link to existing" action instead of "create new".
3. **[FR-AC4] Fast confirmation UX**: Every extraction shows a structured preview card. The user can confirm with a single Enter/click or dismiss. No silent auto-execution ever occurs.
4. **[FR-AC12] Works with current AI stack**: V1 uses the existing `IntelligenceServiceFacade.extractEntities()` path (heuristic + flan-t5-base / Transformers.js). No dependency on Epics 23 or 29.
5. **[FR-AC14] Insufficient info fallback**: When the message lacks enough information to create a contact (e.g., "met someone from Google"), the system returns a clarification prompt rather than failing silently.
6. **New IPC channels wired**: `kg:chat:extract` and `kg:chat:confirm-suggestion` are registered through the factory pattern and accessible to the renderer via the `window.kg.chat.*` preload namespace.
7. **No regressions**: All existing `kg:intelligence:*` handlers, services, and tests continue to pass unmodified. The chat feature is purely additive (per NFR-AC6).
8. **i18n**: All new user-facing strings in the chat UI use `useTranslation()` keys in `en.json` and `fr.json`.
9. **Tech debt addressed** (TD-38-A, TD-38-B, TD-38-C, TD-38-D): Extraction prompt utilities hardened before being wired into production chat flow.

## Tasks / Subtasks

- [ ] Task 1: Harden extraction prompt utilities (TD-38-A, TD-38-B, TD-38-C, TD-38-D) (AC: #9)
  - [ ] Fix `truncateText` in `src/services/kg/intelligence/extraction/prompts.ts` to be grapheme-safe
  - [ ] Remove trailing `...` ellipsis from prompt body
  - [ ] Add Gemma-3 chat-template wrapping (or verify pipeline applies it automatically)
  - [ ] Rename "Prompt Quality Benchmark" → "Prompt Template Contract" in test file
  - [ ] Run affected unit tests to confirm green

- [ ] Task 2: Create `ChatExtractionService` (AC: #1, #2, #3, #5)
  - [ ] Create `src/services/kg/chat/ChatExtractionService.ts`
  - [ ] Implement `extractFromMessage(message: string): Promise<ServiceResult<ChatExtractionResult>>` that delegates to `IntelligenceServiceFacade.extractEntities()`
  - [ ] Implement dedup check: call `SearchServiceFacade` to find existing contacts by name/email after extraction
  - [ ] Return `ChatExtractionResult` with `action: 'create' | 'link' | 'clarify'`, extracted fields, and optional `existingEntityId`
  - [ ] Add unit test `tests/unit/services/kg/chat/ChatExtractionService.test.ts`

- [ ] Task 3: Add `kg:chat:*` Zod schemas (AC: #6)
  - [ ] Add `chatSchemas` block to `src/electron/validation/schemas.ts` (or a new `chatSchemas.ts` barrel imported there)
  - [ ] Schema for `kg:chat:extract`: `{ message: z.string().min(1).max(2000) }`
  - [ ] Schema for `kg:chat:confirm-suggestion`: `{ suggestion_id: z.string().uuid(), action: z.enum(['confirm', 'dismiss']) }`
  - [ ] Export from `schemas` namespace so handlers can reference `schemas.chat.*`

- [ ] Task 4: Add IPC handlers `chatHandlers.ts` (AC: #6, #7)
  - [ ] Create `src/electron/handlers/migrated/chatHandlers.ts`
  - [ ] Register `kg:chat:extract` — calls `ChatExtractionService.extractFromMessage()`, returns `ServiceResult<ChatExtractionResult>`
  - [ ] Register `kg:chat:confirm-suggestion` — on `action: 'confirm'`, delegates to `SuggestionApprovalService.approveSuggestion()`; on `action: 'dismiss'`, calls dismiss
  - [ ] Add `SERVICE_UNAVAILABLE` guard (return, not throw) for missing services
  - [ ] Rate limit: extract = 30/min, confirm = 60/min
  - [ ] Add unit test `tests/unit/electron/handlers/chatHandlers.test.ts` — test registration, extract delegation, confirm delegation, SERVICE_UNAVAILABLE guard

- [ ] Task 5: Register handlers in `registerHandlers.ts` and wire preload (AC: #6)
  - [ ] Import `registerChatHandlers` in `src/electron/handlers/registerHandlers.ts` and call inside `registerHandlersWithFactory()`
  - [ ] Add `chat` namespace to `src/electron/preload/index.ts` exposing `extract` and `confirmSuggestion`
  - [ ] Add channel entries to `src/types/ipc.ts` (or wherever IPC channel types are declared) if typed channel list exists
  - [ ] Verify TypeScript compiles: `npm run typecheck`

- [ ] Task 6: Wire `useChatMessages` hook to real IPC (AC: #1, #3, #4, #5)
  - [ ] Replace the `setTimeout` mock in `src/renderer/src/components/AIAssistant/hooks/useChatMessages.ts` with a real `sendMessage` flow:
    1. Call `window.kg.chat.extract({ message })` → get `ChatExtractionResult`
    2. If `action === 'clarify'`, append assistant clarification message to chat
    3. If `action === 'create' | 'link'`, append a `PreviewCard` message to chat
  - [ ] Add `type: 'preview-card'` to `ChatMessageData` union with `extractionResult` payload
  - [ ] Unit test the hook: mock `window.kg.chat.extract`, assert message types appended correctly

- [ ] Task 7: Implement `ExtractionPreviewCard` component (AC: #3, #4)
  - [ ] Create `src/renderer/src/components/AIAssistant/components/ExtractionPreviewCard.tsx`
  - [ ] Render proposed fields (name, title, company, action: create/link)
  - [ ] Confirm button (calls `window.kg.chat.confirmSuggestion({ suggestion_id, action: 'confirm' })`), Dismiss button
  - [ ] On confirm → append success message to chat; on dismiss → append dismissal message
  - [ ] All strings via `useTranslation()`; include `DialogDescription` equivalent if card is modal-style; `aria-label` on icon buttons
  - [ ] Add `en.json` and `fr.json` i18n keys: `chat.preview.*`, `chat.confirm`, `chat.dismiss`, `chat.clarify.*`
  - [ ] Update `ChatMessage.tsx` to render `<ExtractionPreviewCard>` when `message.type === 'preview-card'`
  - [ ] Unit test the component

- [ ] Task 8: Update IPC contract integrity snapshot (AC: #6, #7)
  - [ ] Run `npm run test:unit -- --testPathPattern=ipc-contract-integrity` and update snapshot to include new `kg:chat:*` channels
  - [ ] Verify all tests pass: `npm run test:unit`

## Dev Notes

### Architecture Constraints

- **Additive only** (NFR-AC6): Do NOT modify existing `kg:intelligence:*` handlers, `IntelligenceServiceFacade`, `SuggestionApprovalService`, or the 3 KG core tables. New files only, plus wiring in `registerHandlers.ts` and `preload/index.ts`.
- **Naming conventions**: Backend files use `snake_case` for IPC params (`message`, `suggestion_id`, `action`). Frontend hooks/components use `camelCase` (`extractionResult`, `suggestionId`). The handler layer converts between.
- **ServiceResult pattern**: All handlers return `ServiceResult<T>` — `{ success: true, data: T }` or `{ success: false, error: string, code?: string }`. Never `throw` from handlers.
- **Rate limiting**: Use `factory.register({ rateLimit: { maxRequests: N, windowMs: 60000 } })` — see existing `intelligenceHandlers.ts` for examples.
- **i18n test setup**: When adding keys to `en.json`/`fr.json`, also add them to `tests/setup/vitest.setup.ts` resources block to avoid "missing translation" failures.

### Source Tree Components to Touch

**New files to create:**

- `src/services/kg/chat/ChatExtractionService.ts`
- `src/electron/handlers/migrated/chatHandlers.ts`
- `src/renderer/src/components/AIAssistant/components/ExtractionPreviewCard.tsx`
- `tests/unit/services/kg/chat/ChatExtractionService.test.ts`
- `tests/unit/electron/handlers/chatHandlers.test.ts`

**Existing files to modify:**

- `src/services/kg/intelligence/extraction/prompts.ts` — TD-38-A, TD-38-B, TD-38-C fixes
- `tests/unit/services/kg/intelligence/extraction/prompts.test.ts` — TD-38-D rename + contract tests
- `src/electron/validation/schemas.ts` — add `chat` schema block
- `src/electron/handlers/registerHandlers.ts` — import + call `registerChatHandlers`
- `src/electron/preload/index.ts` — expose `window.kg.chat.*`
- `src/renderer/src/components/AIAssistant/hooks/useChatMessages.ts` — replace mock with real IPC
- `src/renderer/src/components/AIAssistant/components/ChatMessage.tsx` — render `ExtractionPreviewCard`
- `src/renderer/src/i18n/locales/en.json` — add `chat.*` keys
- `src/renderer/src/i18n/locales/fr.json` — add `chat.*` keys
- `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap` — update channel list

### `ChatExtractionResult` type

```typescript
// src/services/kg/chat/ChatExtractionService.ts
export interface ExtractedField {
  first_name?: string;
  last_name?: string;
  title?: string;
  company?: string;
  email?: string;
  phone?: string;
}

export interface ChatExtractionResult {
  action: 'create' | 'link' | 'clarify';
  fields: ExtractedField;
  existing_entity_id?: string; // set when action === 'link'
  suggestion_id?: string; // set after staging via SuggestionApprovalService
  clarification_prompt?: string; // set when action === 'clarify'
}
```

### IPC handler registration pattern (copy from `intelligenceHandlers.ts`)

```typescript
// src/electron/handlers/migrated/chatHandlers.ts
factory.register({
  channel: 'kg:chat:extract',
  schema: schemas.chat.extract,
  rateLimit: { maxRequests: 30, windowMs: 60000 },
  handler: async (params) => {
    if (!services.kgIntelligenceService || !services.kgChatExtractionService) {
      return {
        success: false,
        error: 'Chat extraction service not available',
        code: 'SERVICE_UNAVAILABLE' as const,
      };
    }
    return await services.kgChatExtractionService.extractFromMessage(
      params.message
    );
  },
});
```

### Dedup check approach

After `extractEntities()` returns a name, call `SearchServiceFacade.findDuplicates()` or `SearchServiceFacade.searchByName()` to check if the contact exists. If a match exceeds 0.8 confidence, set `action: 'link'` and populate `existing_entity_id`.

### TD-38-C verification approach

Check whether `src/services/ai/AIProviderManager.ts` or the Transformers.js pipeline runner applies `apply_chat_template`. If it does, no change needed in `prompts.ts`. If not, wrap the prompt:

```typescript
// Gemma-3 chat template format
function wrapGemmaPrompt(instruction: string): string {
  return `<start_of_turn>user\n${instruction}<end_of_turn>\n<start_of_turn>model\n`;
}
```

### Testing standards

- **Unit tests only** for this story (no integration tests needed — services are mocked)
- Mock `IntelligenceServiceFacade` and `SearchServiceFacade` in `ChatExtractionService.test.ts`
- Test `chatHandlers.test.ts` using the `IPCHandlerFactory` mock pattern from `activityHandlers.test.ts` (registeredHandlers Map + `mockFactory.register`)
- Test `ExtractionPreviewCard.tsx` with React Testing Library: assert confirm/dismiss buttons call the right IPC mock

### Project Structure Notes

- `ChatExtractionService` lives in `src/services/kg/chat/` (new subdirectory under kg services — consistent with `src/services/kg/workflows/`, `src/services/kg/intelligence/`)
- Handler file lives in `src/electron/handlers/migrated/` (consistent with all other handler files)
- Component lives in existing `src/renderer/src/components/AIAssistant/components/` (already the right place)
- No new top-level service facade needed for V1 — `ChatExtractionService` is a utility, not a full facade

### References

- Epic spec: `_bmad-output/planning-artifacts/epics-ai-chat.md`
- Extraction service: `src/services/kg/intelligence/EntityExtractionService.ts`
- Suggestion approval: `src/services/kg/workflows/SuggestionApprovalService.ts`
- Intelligence handlers pattern: `src/electron/handlers/migrated/intelligenceHandlers.ts`
- Existing chat UI: `src/renderer/src/components/AIAssistant/components/AIContextualChat.tsx`
- Chat hook (mock): `src/renderer/src/components/AIAssistant/hooks/useChatMessages.ts`
- Prompt utilities (TD items): `src/services/kg/intelligence/extraction/prompts.ts`
- Schema pattern: `src/electron/validation/schemas.ts`
- IPC contract test: `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap`
- Handler registration: `src/electron/handlers/registerHandlers.ts`
- Preload: `src/electron/preload/index.ts`

## Dev Agent Record

### Agent Model Used

claude-sonnet-4-6

### Debug Log References

### Completion Notes List

### File List
