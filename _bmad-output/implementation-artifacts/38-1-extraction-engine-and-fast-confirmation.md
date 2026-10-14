# Story 38.1: Extraction Engine + Fast Confirmation

Status: done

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

- [x] Task 2: Create `ChatExtractionService` (AC: #1, #2, #3, #5)
  - [x] Create `src/services/kg/chat/ChatExtractionService.ts`
  - [x] Implement `extractFromMessage(message: string): Promise<ServiceResult<ChatExtractionResult>>` that delegates to `IntelligenceServiceFacade.extractEntities()`
  - [x] Implement dedup check: call `SearchServiceFacade` to find existing contacts by name/email after extraction
  - [x] Return `ChatExtractionResult` with `action: 'create' | 'link' | 'clarify'`, extracted fields, and optional `existingEntityId`
  - [x] Add unit test `tests/unit/services/kg/chat/ChatExtractionService.test.ts` (12 tests)

- [x] Task 3: Add `kg:chat:*` Zod schemas (AC: #6)
  - [x] Add `chatSchemas` block in new `src/electron/validation/chatSchemas.ts` barrel imported into `schemas.ts`
  - [x] Schema for `kg:chat:extract`: `{ message: z.string().min(1).max(2000) }`
  - [x] Schema for `kg:chat:confirm-suggestion`: `{ suggestion_id: z.string().uuid(), action: z.enum(['confirm', 'dismiss']) }`
  - [x] Export from `schemas` namespace so handlers can reference `schemas.chat.*`

- [x] Task 4: Add IPC handlers `chatHandlers.ts` (AC: #6, #7)
  - [x] Create `src/electron/handlers/migrated/chatHandlers.ts`
  - [x] Register `kg:chat:extract` — calls `ChatExtractionService.extractFromMessage()`, returns `ServiceResult<ChatExtractionResult>`
  - [x] Register `kg:chat:confirm-suggestion` — on `action: 'confirm'`, delegates to `SuggestionApprovalService.approveSuggestion()`; on `action: 'dismiss'`, calls dismiss
  - [x] Add `SERVICE_UNAVAILABLE` guard (return, not throw) for missing services
  - [x] Rate limit: extract = 30/min, confirm = 60/min
  - [x] Add unit test `tests/unit/electron/handlers/chatHandlers.test.ts` (9 tests)

- [x] Task 5: Register handlers in `registerHandlers.ts` and wire preload (AC: #6)
  - [x] Import `registerChatHandlers` in `src/electron/handlers/registerHandlers.ts` and call inside `registerFactoryHandlers()`
  - [x] Add `chat` namespace to `src/main/preload.ts` exposing `extract` and `confirmSuggestion`
  - [x] Add `ChatOperations` type to `src/renderer/src/types/window.d.ts`
  - [x] Verify TypeScript compiles: `npm run typecheck`

- [x] Task 6: Wire `useChatMessages` hook to real IPC (AC: #1, #3, #4, #5)
  - [x] Replace the `setTimeout` mock in `src/renderer/src/components/AIAssistant/hooks/useChatMessages.ts` with real `sendMessage` flow
  - [x] Call `window.kg.chat.extract({ message })` -> get `ChatExtractionResult`
  - [x] If `action === 'clarify'`, append assistant clarification message to chat
  - [x] If `action === 'create' | 'link'`, append a `PreviewCard` message to chat
  - [x] Add `type: 'preview-card'` to `ChatMessageData` union with `previewData` payload
  - [x] Added `handleConfirmSuggestion` and `handleDismissSuggestion` callbacks

- [x] Task 7: Implement `ExtractionPreviewCard` component (AC: #3, #4)
  - [x] Create `src/renderer/src/components/AIAssistant/components/ExtractionPreviewCard.tsx`
  - [x] Render proposed fields (name, title, company, action: create/link)
  - [x] Confirm button (calls `onConfirm(suggestionId)`), Dismiss button (calls `onDismiss(suggestionId)`)
  - [x] All strings via `useTranslation()`; `aria-label` on action buttons
  - [x] Add `en.json` and `fr.json` i18n keys: `chat.preview.*`, `chat.confirm`, `chat.dismiss`, `chat.clarifyDefault`, etc.
  - [x] Update `ChatMessage.tsx` to render `<ExtractionPreviewCard>` when `message.type === 'preview-card'`
  - [x] Unit test the component (9 tests)

- [x] Task 8: Update IPC contract integrity snapshot (AC: #6, #7)
  - [x] Snapshot updated to include new `kg:chat:extract` and `kg:chat:confirm-suggestion` channels
  - [x] All integrity tests pass (6/6)
  - [x] TypeScript passes
  - [x] ESLint passes on all new/modified files (pre-existing lint error in AIProvidersPanel.tsx not related)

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

- Epic spec: `_bmad-output/planning-artifacts/epics/epic-38-ai-chat.md`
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

claude-sonnet-4-6 (implementation) · claude-fable-5 (Epic 38 completion review pass, 2026-07-06)

### Debug Log References

Completion review found and fixed three runtime-blocking defects in the shipped code (all covered by updated unit tests + the ai-chat e2e spec):

### Completion Notes List

- FIXED (blocker): extraction returned throwaway `randomUUID()` suggestion ids that were never staged — `kg:chat:confirm-suggestion` always failed with "Suggestion not found". `create` proposals are now persisted via `SuggestionApprovalService.createSuggestion` at extract time; `link` proposals are staged in-memory (`src/services/kg/chat/ChatLinkStaging.ts`, TTL+LRU, mirrors enrichment staging) and confirm resolves them WITHOUT creating a duplicate entity.
- FIXED (blocker): dedup (AC #2) was dead code — `semanticSearch` was called without `use_embeddings` (always `[]`) and read `entity_id` off a hit whose real shape is `{ entity, score, similarity }`. Now uses `SearchServiceFacade.findDuplicates` (email→has_email resolution + fuzzy name matching, vector when available).
- FIXED (guardrail): confirm-suggestion now broadcasts `kg:change` for the created contact (+ email/company side entities) so list/detail/graph views refresh.
- Dev Note: `extractFromMessage` remains for direct use/tests; the handler now goes through `extractForChat` (see 38.2 record).

### File List

- src/services/kg/chat/ChatExtractionService.ts, ChatExtractionService.types.ts, ChatLinkStaging.ts (new)
- src/electron/handlers/migrated/chatHandlers.ts, chatHandlerHelpers.ts
- tests/unit/services/kg/chat/ChatExtractionService.test.ts, tests/unit/electron/handlers/chatHandlers.test.ts
