# Story 38.3: Multi-Turn Conversation + Enrichment

Status: done

## Story

As a PersonalFLOW user,
I want to continue a chat conversation after confirming a contact — adding more details like "He's the CEO of NewCo, add his email olivier@newco.com" — and have PersonalFLOW update the same contact from the ongoing session,
so that I can iteratively enrich a contact in natural conversation without navigating to the contact form.

## Acceptance Criteria

1. **[FR-AC5] Enrich existing contacts via follow-up**: After a contact is confirmed in the current session, a follow-up message like "He's the CEO of NewCo" updates that contact (sets `title=CEO`, creates/updates company relation) and shows a confirmation preview card.
2. **[FR-AC10] Multi-turn session context**: The chat maintains a list of confirmed entity IDs from the current session. Follow-up messages resolve "he", "she", "they", "the person" pronouns against the most recently confirmed contact.
3. **[FR-AC11] Chat session history persistence**: Chat messages (user + assistant + preview cards) are persisted to SQLite so the user can close and reopen the panel without losing their conversation.
4. **[FR-AC9] Append to existing event note**: If the user adds more contacts to the same event via follow-up ("also met James at the dinner"), the system appends the new contact to the existing event note rather than creating a new one.
5. **Session is scoped to application runtime**: Session context resets on app restart. Persisted message history is display-only; the session entity map is rebuilt from confirmed message events, not stored separately.
6. **Preview card for enrichment**: Shows the field(s) being updated (e.g., "Update title: CEO") with confirm/dismiss, same single-action flow as creation.
7. **i18n**: All new user-facing strings use `useTranslation()` keys.
8. **No regressions**: Builds on Stories 38.1 and 38.2 without modifying any of their handlers or tests.

## Tasks / Subtasks

- [x] Task 1: Create chat session persistence (migration + repository) (AC: #3, #5)
  - [ ] Create migration: `npm run migration:create chat-session-messages`
  - [ ] Schema for `chat_messages` table:
    ```sql
    CREATE TABLE chat_messages (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('user','assistant','preview-card','batch-preview-card')),
      content TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      confirmed_entity_ids TEXT,
      is_current INTEGER NOT NULL DEFAULT 1
    );
    CREATE INDEX idx_chat_messages_session ON chat_messages(session_id, created_at);
    ```
  - [ ] Create `src/repositories/ChatMessageRepository.ts` extending `BaseRepository`
    - `saveMessage(message: ChatMessageRow): Promise<void>`
    - `getSessionMessages(sessionId: string, limit?: number): Promise<ChatMessageRow[]>`
    - `getLatestSessionId(): Promise<string | null>`
    - `pruneOldSessions(keepCount?: number): Promise<void>` (keep last 10 sessions max)
  - [ ] Add unit tests: save, retrieve, prune

- [x] Task 2: Create `ChatSessionService` (AC: #2, #3, #5)
  - [ ] Create `src/services/kg/chat/ChatSessionService.ts`
  - [ ] In-memory session map: `Map<sessionId, { confirmedEntities: Array<{ entityId: string, entityType: string, entityName: string, confirmedAt: Date }> }>`
  - [ ] `getCurrentSessionId(): string` — returns active session ID (UUID, generated once per runtime)
  - [ ] `recordConfirmation(sessionId, entityId, entityType, entityName): void`
  - [ ] `resolveTarget(sessionId, message): string | null` — resolves pronoun references ("he", "she", "the person", "them") to the most recently confirmed entity ID in this session
  - [ ] `loadSessionHistory(sessionId): Promise<ChatMessageData[]>` — loads from `ChatMessageRepository` and deserializes `content` JSON
  - [ ] `saveMessage(sessionId, message: ChatMessageData): Promise<void>` — persists via `ChatMessageRepository`
  - [ ] Add unit tests: pronoun resolution, recordConfirmation, session isolation

- [x] Task 3: Create `ChatEnrichmentService` (AC: #1, #4)
  - [ ] Create `src/services/kg/chat/ChatEnrichmentService.ts`
  - [ ] `extractEnrichment(message: string, targetEntityId: string): Promise<ServiceResult<EnrichmentResult>>`
    - Parse fields from message: title, company, email, phone, URL
    - For company: search for existing company entity — if found, propose `works_at` relation update; if not, propose creating company entity + relation
    - For email/phone/title: propose direct property updates via entity update
    - Return `EnrichmentResult` with `updates: FieldUpdate[]` and `relations: RelationProposal[]`
  - [ ] `applyEnrichment(enrichmentResult: EnrichmentResult, targetEntityId: string): Promise<ServiceResult<void>>`
    - Apply `updates` via `EntityServiceFacade.updateEntity()`
    - Apply `relations` via `RelationshipServiceFacade.createRelation()`
  - [ ] For FR-AC9: if session has a recent `event_note_path`, call `ChatNoteService.appendContactToNote()` for newly added contacts
  - [ ] Add unit tests: field extraction, company dedup, relation creation, note append

- [x] Task 4: Add `kg:chat:enrich` and session IPC handlers (AC: #1, #3, #6)
  - [ ] Add Zod schemas to `src/electron/validation/schemas.ts`:
    ```
    kg:chat:enrich: {
      message: z.string().min(1).max(2000),
      target_entity_id: z.string().uuid(),
      session_id: z.string().uuid(),
    }
    kg:chat:confirm-enrichment: {
      enrichment_id: z.string().uuid(),
      action: z.enum(['confirm', 'dismiss']),
    }
    kg:chat:session:save-message: {
      session_id: z.string().uuid(),
      message: z.object({ id: z.string(), type: z.string(), content: z.string(), created_at: z.string() }),
    }
    kg:chat:session:load-history: {
      session_id: z.string().uuid(),
    }
    ```
  - [ ] Add all four handlers to `src/electron/handlers/migrated/chatHandlers.ts`
    - `kg:chat:enrich`: calls `ChatEnrichmentService.extractEnrichment()`, stages result, returns `EnrichmentPreviewData`
    - `kg:chat:confirm-enrichment`: calls `ChatEnrichmentService.applyEnrichment()` on confirm
    - `kg:chat:session:save-message`: delegates to `ChatSessionService.saveMessage()`
    - `kg:chat:session:load-history`: delegates to `ChatSessionService.loadSessionHistory()`
  - [ ] Add `SERVICE_UNAVAILABLE` guard (return, not throw) for all handlers
  - [ ] Rate limits: 30/min for enrich, 60/min for confirm-enrichment, 120/min for session operations
  - [ ] Add unit tests for all four handlers

- [x] Task 5: Expose new IPC channels in preload (AC: #3)
  - [ ] Add to `src/electron/preload/index.ts`:
    - `window.kg.chat.enrich()`
    - `window.kg.chat.confirmEnrichment()`
    - `window.kg.chat.session.saveMessage()`
    - `window.kg.chat.session.loadHistory()`
  - [ ] Run `npm run typecheck`

- [x] Task 6: Wire multi-turn context in `useChatMessages` hook (AC: #1, #2, #3)
  - [ ] Add `sessionId` to hook state (generated once with `globalThis.crypto.randomUUID()` on mount — NOT `crypto.randomUUID()`, which causes ESLint `no-undef`)
  - [ ] On mount, call `window.kg.chat.session.loadHistory({ session_id })` and restore messages
  - [ ] After every message send/receive, call `window.kg.chat.session.saveMessage()` to persist
  - [ ] After confirmation (from `ExtractionPreviewCard` or `BatchPreviewCard`), record confirmed entities in local `confirmedEntities` ref
  - [ ] In `sendMessage`: check for pronoun patterns (`/\b(he|she|him|her|them|they|the person|the contact)\b/i`) — if match AND `confirmedEntities` non-empty, route to `window.kg.chat.enrich()` with most recent entity ID; otherwise use `extract()` / `extractBatch()` flow
  - [ ] Add `type: 'enrichment-preview-card'` to `ChatMessageData` union
  - [ ] Unit tests: pronoun routing, history restore, session persistence

- [x] Task 7: Add `EnrichmentPreviewCard` component (AC: #1, #6)
  - [ ] Create `src/renderer/src/components/AIAssistant/components/EnrichmentPreviewCard.tsx`
  - [ ] Show: contact name being updated, list of field updates (label + proposed value), relation proposals
  - [ ] Confirm/Dismiss buttons — same pattern as `ExtractionPreviewCard` from 38.1
  - [ ] On confirm: call `window.kg.chat.confirmEnrichment({ enrichment_id, action: 'confirm' })`
  - [ ] All strings via `useTranslation()`; `aria-label` on icon buttons; accessible keyboard nav
  - [ ] Add `en.json`/`fr.json` keys: `chat.enrichment.*`
  - [ ] Add to `tests/setup/vitest.setup.ts` i18n resources
  - [ ] Update `ChatMessage.tsx` to render `<EnrichmentPreviewCard>` for `type === 'enrichment-preview-card'`
  - [ ] Unit test the component

- [x] Task 8: Update IPC contract integrity snapshot (AC: #8)
  - [ ] Run `npm run test:unit -- --testPathPattern=ipc-contract-integrity` and update snapshot
  - [ ] Run full unit suite: `npm run test:unit`
  - [ ] Run `npm run typecheck` and `npm run lint`

## Dev Notes

### Architecture Constraints

- **Additive only** (NFR-AC6): Do NOT modify `EntityServiceFacade`, `RelationshipServiceFacade`, or existing chat handlers from 38.1/38.2. Only add new services and extend `chatHandlers.ts`.
- **Migration file format**: Use `import type Database from 'better-sqlite3-multiple-ciphers'` and `db.exec()` (synchronous). Do NOT use `DatabaseService` or `await db.run()`. See any existing file in `src/database/migrations/` for the pattern.
- **BaseRepository**: `(this.db as any).db.prepare()` to get the raw SQLite prepare method. Unit tests with real SQLite must add `vi.unmock('better-sqlite3-multiple-ciphers')` at the top — the global vitest setup mocks it by default.
- **globalThis.crypto.randomUUID()**: Always use `globalThis.crypto.randomUUID()` in renderer code, NOT `crypto.randomUUID()` — the latter triggers ESLint `no-undef`.
- **Session scoping**: The in-memory `confirmedEntities` ref is per-mount. `sessionId` is stable per mount (use `React.useRef` not `React.useState` to avoid re-renders). History is loaded once on mount.
- **Pronoun resolution is best-effort**: Resolve to most recently confirmed entity for singular pronouns. "them/they" resolves to all entities confirmed in the last batch. If no context, fall through to `extract()`.

### `EnrichmentResult` type

```typescript
// src/services/kg/chat/ChatEnrichmentService.ts
export interface FieldUpdate {
  field: string; // snake_case: 'title', 'email', 'phone'
  current_value?: string;
  proposed_value: string;
}

export interface RelationProposal {
  relation_type: string; // e.g. 'works_at'
  target_entity_type: string;
  target_entity_name: string;
  target_entity_id?: string; // set if existing entity found
  action: 'create-relation' | 'update-relation';
}

export interface EnrichmentResult {
  enrichment_id: string; // UUID for confirm-enrichment call
  target_entity_id: string;
  updates: FieldUpdate[];
  relations: RelationProposal[];
}
```

### Session context in `useChatMessages`

```typescript
const sessionId = React.useRef(globalThis.crypto.randomUUID());
const confirmedEntities = React.useRef<
  Array<{
    entityId: string;
    entityType: string;
    entityName: string;
  }>
>([]);

const PRONOUN_RE = /\b(he|she|him|her|them|they|the person|the contact)\b/i;

// In sendMessage:
const hasPronouns = PRONOUN_RE.test(messageText);
const hasContext = confirmedEntities.current.length > 0;
if (hasPronouns && hasContext) {
  const target =
    confirmedEntities.current[confirmedEntities.current.length - 1];
  // call window.kg.chat.enrich(...)
} else {
  // call window.kg.chat.extract(...) or batch logic
}
```

### Testing standards

- **ChatMessageRepository tests**: unmock `better-sqlite3-multiple-ciphers`, use real in-memory SQLite
- **ChatSessionService tests**: mock `ChatMessageRepository`, test pronoun resolution for multiple confirmed entities
- **useChatMessages tests**: mock all `window.kg.chat.*`, assert routing (pronoun detection), assert `saveMessage` called after each exchange, assert history loaded on mount
- **EnrichmentPreviewCard tests**: assert confirm/dismiss call correct IPC methods, field updates rendered correctly

### Source Tree Components to Touch

**New files:**

- `src/database/migrations/{timestamp}-chat-session-messages.ts`
- `src/repositories/ChatMessageRepository.ts`
- `src/services/kg/chat/ChatSessionService.ts`
- `src/services/kg/chat/ChatEnrichmentService.ts`
- `src/renderer/src/components/AIAssistant/components/EnrichmentPreviewCard.tsx`
- `tests/unit/repositories/ChatMessageRepository.test.ts`
- `tests/unit/services/kg/chat/ChatSessionService.test.ts`
- `tests/unit/services/kg/chat/ChatEnrichmentService.test.ts`

**Existing files to modify:**

- `src/electron/handlers/migrated/chatHandlers.ts` — add enrich + session handlers
- `src/electron/validation/schemas.ts` — add new schemas
- `src/electron/preload/index.ts` — expose new IPC channels
- `src/renderer/src/components/AIAssistant/hooks/useChatMessages.ts` — session + pronoun routing
- `src/renderer/src/components/AIAssistant/components/ChatMessage.tsx` — EnrichmentPreviewCard
- `src/renderer/src/i18n/locales/en.json` — `chat.enrichment.*`
- `src/renderer/src/i18n/locales/fr.json` — same keys
- `tests/setup/vitest.setup.ts` — add new i18n keys
- `tests/unit/electron/handlers/chatHandlers.test.ts` — extend
- `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap` — update

### References

- Epic spec: `_bmad-output/planning-artifacts/archive/epics-ai-chat.md` (FR-AC5, FR-AC9, FR-AC10, FR-AC11)
- Story 38.1: `_bmad-output/implementation-artifacts/38-1-extraction-engine-and-fast-confirmation.md`
- Story 38.2: `_bmad-output/implementation-artifacts/38-2-event-notes-and-tags-and-batch-extraction.md`
- BaseRepository: `src/repositories/BaseRepository.ts`
- Migration examples: `src/database/migrations/`
- ChatNoteService (appendContactToNote): `src/services/kg/chat/ChatNoteService.ts` (created in 38.2)
- EntityServiceFacade: `src/services/kg/EntityServiceFacade.ts`
- RelationshipServiceFacade: `src/services/kg/RelationshipServiceFacade.ts`

## Dev Agent Record

### Agent Model Used

claude-sonnet-4-6 (implementation) · claude-fable-5 (Epic 38 completion review pass, 2026-07-06)

### Debug Log References

### Completion Notes List

- FIXED (guardrail): `kg:chat:confirm-enrichment` never broadcast `kg:change` after mutating the contact / creating a company — views stayed stale. `applyEnrichment` now surfaces `created_entities` and the handler broadcasts contact `updated` + company `created`.
- FIXED: history restore kept the OLDEST 200 messages (`ORDER BY ASC LIMIT`) — long sessions silently lost their newest messages on reopen. Now newest-N re-ordered ASC.
- FIXED: `chat_messages` retention was dead code — `pruneOldSessions` (keep 10) is now fired (fire-and-forget) from the `kg:chat:session:latest` handler.
- FIXED: `saveMessage` swallowed repository errors and the handler returned `success:true` for failed writes — it now returns boolean and the handler surfaces an honest failure.
- FIXED: renderer pronoun routing lacked the French pronouns the backend resolves ("Il est le CEO…" created a duplicate instead of enriching) — PRONOUN_RE widened.
- FIXED (38.5 overlap): window-lifetime session id + restore-race fix + state-based welcome gate in `useChatMessages` (see 38.5 record).
- Known limitations (documented, not fixed — feature-level): backend `ChatSessionService.resolveTarget` plural/batch-cohort resolution has no production caller (renderer resolution is single-entity); restored enrichment preview cards keep live Confirm buttons although staged enrichments are memory-only (confirm after restart fails gracefully); drift details from `applyEnrichment` are not re-presented in the UI.

### File List

- src/services/kg/chat/ChatSessionService.ts, ChatEnrichmentService.ts
- src/repositories/ChatMessageRepository.ts
- src/electron/handlers/migrated/chatHandlers.ts
- src/renderer/src/components/AIAssistant/hooks/useChatMessages.ts
- tests/unit/services/kg/chat/ChatSessionService.test.ts, tests/unit/electron/handlers/chatHandlers.test.ts
