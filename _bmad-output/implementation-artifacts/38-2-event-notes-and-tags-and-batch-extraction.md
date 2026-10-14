# Story 38.2: Event Notes + Tags + Batch Extraction

Status: done

## Story

As a PersonalFLOW user,
I want to type a single message like "Met Sarah Chen from Acme and Tom Liu from Databricks at YC dinner — tag them both #investor" and have PersonalFLOW extract both contacts, apply tags, and create a shared event note in my notes directory,
so that I can capture an entire networking event in one message rather than creating contacts one-by-one.

## Acceptance Criteria

1. **[FR-AC2] Batch extraction**: A single chat message mentioning multiple contacts (e.g., "Met Sarah and Tom at YC dinner") extracts all contacts and shows a single preview card listing all proposed actions.
2. **[FR-AC6] Tag suggestion**: When the user mentions tags (e.g., "#investor" or "tag them VIP"), the preview card shows existing matching tags as suggestions. New tags are proposed with a "Create tag" option requiring explicit user approval — never auto-created.
3. **[FR-AC7] Event note creation**: On confirmation, a standalone markdown note is written to `{userData}/notes/chat-events/{date}-{slug}.md` in Obsidian-compatible format with date, event name, and linked contacts.
4. **[FR-AC8] KG note reference**: After the note is written, a `noted_in` relation is created between each confirmed contact entity and the note's file path (stored as an observation or a dedicated relation property).
5. **Preview card for batch**: The preview card shows all contacts (with their proposed action: create/link), the tag(s) to apply, and the event note title. User can confirm all at once or dismiss individual items.
6. **All-or-nothing is not required**: Individual items in the batch preview can be dismissed; the rest still get confirmed.
7. **i18n**: All new user-facing strings use `useTranslation()` keys in `en.json` and `fr.json`.
8. **No regressions**: Builds on Story 38.1 output without modifying any of its handlers, services, or tests.

## Tasks / Subtasks

- [ ] Task 1: Extend `ChatExtractionService` for batch and tags (AC: #1, #2)
  - [ ] Add `extractBatchFromMessage(message: string): Promise<ServiceResult<BatchExtractionResult>>` to `src/services/kg/chat/ChatExtractionService.ts`
  - [ ] `BatchExtractionResult` includes `contacts: ChatExtractionResult[]`, `tags: TagProposal[]`, `event_title?: string`
  - [ ] Implement `TagProposal`: `{ name: string; existing_entity_id?: string; action: 'apply-existing' | 'create-new' }`
  - [ ] After extracting contacts, query existing tags via `tag:list` semantics (call `EntityRepository.getTagsWithUsageCount()` through SearchServiceFacade or directly) and match proposed tag names case-insensitively
  - [ ] Parse event context from message (look for "at X dinner/event/meeting" patterns or fallback to date + "event")
  - [ ] Add unit tests: batch with 2 contacts, tag matching (existing vs new), no-tag messages

- [ ] Task 2: Create `ChatNoteService` (AC: #3, #4)
  - [ ] Create `src/services/kg/chat/ChatNoteService.ts`
  - [ ] Inject `NoteFileService` (already exists at `src/services/kg/NoteFileService.ts`)
  - [ ] Implement `createEventNote(params: EventNoteParams): Promise<ServiceResult<EventNoteResult>>`:
    - Writes to `{notesPath}/chat-events/{YYYY-MM-DD}-{slug}.md`
    - Frontmatter: `id`, `title`, `createdAt`, `type: 'chat-event'`, `tags`, `contacts: [{ name, entityId }]`
    - Body: `# {event_title}\n\n**Date:** {date}\n**Contacts:** [[{name1}]], [[{name2}]]\n\n---\n`
  - [ ] Implement `appendContactToNote(relativePath, contact): Promise<ServiceResult<void>>` — used by Story 38.3 (FR-AC9)
  - [ ] Return `EventNoteResult` with `relative_path: string` and `note_id: string`
  - [ ] Add unit tests: note creation (path, content, frontmatter), append, invalid path handling

- [ ] Task 3: Add `kg:chat:confirm-batch` IPC handler (AC: #5, #6)
  - [ ] Add Zod schema to `src/electron/validation/schemas.ts`:
    ```
    kg:chat:confirm-batch: {
      items: z.array(z.object({
        suggestion_id: z.string().uuid(),
        action: z.enum(['confirm', 'dismiss']),
      })),
      tags: z.array(z.object({
        name: z.string().min(1).max(100),
        action: z.enum(['apply-existing', 'create-new', 'dismiss']),
        existing_entity_id: z.string().uuid().optional(),
      })).optional(),
      create_event_note: z.boolean().optional(),
      event_title: z.string().max(200).optional(),
    }
    ```
  - [ ] Add `kg:chat:confirm-batch` to `src/electron/handlers/migrated/chatHandlers.ts`:
    - Iterate `items` — delegate each `confirm` to `SuggestionApprovalService.approveSuggestion()`, each `dismiss` to dismiss
    - For each `create-new` tag: create Tag entity via `EntityServiceFacade.createEntity('Tag', { name })`
    - For each `apply-existing` or `create-new` tag (after creation): create `tagged_with` relation for each confirmed contact
    - If `create_event_note`: call `ChatNoteService.createEventNote()`, then create `noted_in` relations
    - Return `BatchConfirmResult` with per-item outcomes and note path
  - [ ] Add rate limit: 30/min
  - [ ] Add unit tests covering: partial confirm (some dismissed), tag creation, note creation, SERVICE_UNAVAILABLE guard

- [ ] Task 4: Update preload and renderer for batch preview (AC: #5, #6)
  - [ ] Expose `window.kg.chat.confirmBatch` in `src/electron/preload/index.ts`
  - [ ] Create `src/renderer/src/components/AIAssistant/components/BatchPreviewCard.tsx`:
    - List each contact with individual confirm/dismiss toggle
    - Tag chips: existing tags (filled) vs new tags (outline) with dismiss option
    - Event note title (editable input) with toggle to disable note creation
    - "Confirm all" and "Dismiss all" buttons + per-item toggles
    - All strings via `useTranslation()`; keyboard-navigable; `aria-label` on all icon buttons
  - [ ] Extend `useChatMessages.ts`: when `extractBatch` returns `contacts.length > 1` or tags/event, use `type: 'batch-preview-card'`
  - [ ] Update `ChatMessage.tsx` to render `<BatchPreviewCard>` when `message.type === 'batch-preview-card'`
  - [ ] Add `en.json`/`fr.json` keys: `chat.batch.*`, `chat.tag.*`, `chat.note.*`
  - [ ] Add to `tests/setup/vitest.setup.ts` i18n resources

- [ ] Task 5: Update IPC contract integrity snapshot (AC: #8)
  - [ ] Run `npm run test:unit -- --testPathPattern=ipc-contract-integrity` to update snapshot with `kg:chat:confirm-batch`
  - [ ] Run full unit suite: `npm run test:unit`
  - [ ] Run typecheck: `npm run typecheck`

## Dev Notes

### Architecture Constraints

- **Additive only** (NFR-AC6): Do NOT modify `NoteFileService`, `EntityServiceFacade`, tag handlers, or any existing IPC handler. Extend `ChatExtractionService` (which was created in 38.1) and add new files only.
- **Tag entities are first-class KG entities**: Tags are stored as `entities` rows with `type='Tag'`. They are related via `tagged_with` relations. Do NOT store tags as plain strings or custom properties. See migration `20260222000000-normalize-tag-entities.ts`.
- **Tag creation**: Create Tag entities via `EntityServiceFacade.createEntity('Tag', { name, color })`. Use `generateTagColor(name)` from `src/services/kg/utils/tagUtils.ts` for deterministic color.
- **NoteFileService path**: Notes stored at `{notesPath}/chat-events/{slug}.md`. `notesPath` comes from `appSetup.ts` paths object injected at startup. For the service, accept `notesPath: string` as constructor param.
- **`noted_in` relation**: Create a `noted_in` relation from contact entity to a Note entity. However, since the Note lives on disk (not in the KG), store the note's `relative_path` as an observation on the contact entity with `type: 'note_reference'` and `value: relative_path`. This avoids adding a new entity type.

### `BatchExtractionResult` type

```typescript
// Extension to src/services/kg/chat/ChatExtractionService.ts
export interface TagProposal {
  name: string;
  action: 'apply-existing' | 'create-new';
  existing_entity_id?: string; // set when action === 'apply-existing'
}

export interface BatchExtractionResult {
  contacts: ChatExtractionResult[]; // from Story 38.1
  tags: TagProposal[];
  event_title?: string;
  event_date: string; // ISO 8601 date, default: today
}
```

### Event note markdown format

```markdown
---
id: <uuid>
title: 'YC Dinner'
createdAt: '2026-04-16T19:00:00Z'
type: chat-event
tags: [investor, networking]
contacts:
  - name: 'Sarah Chen'
    entityId: 'abc-123'
  - name: 'Tom Liu'
    entityId: 'def-456'
---

# YC Dinner

**Date:** 2026-04-16
**Contacts:** [[Sarah Chen]], [[Tom Liu]]

---
```

### Tag matching logic

```typescript
// In ChatExtractionService.extractBatchFromMessage()
const existingTags = await entityRepository.getTagsWithUsageCount();
const matched = existingTags.find(
  (t) => t.name.toLowerCase() === proposedName.toLowerCase()
);
return matched
  ? {
      name: matched.name,
      action: 'apply-existing',
      existing_entity_id: matched.id,
    }
  : { name: proposedName, action: 'create-new' };
```

### Testing standards

- **Unit tests only**: mock `NoteFileService`, `EntityServiceFacade`, `SuggestionApprovalService`
- `BatchPreviewCard.tsx` tests: assert individual item toggles, "Confirm all" calls `confirmBatch` with all items confirmed, tag dismiss excludes tag from call
- i18n: add `chat.batch.*`, `chat.tag.*`, `chat.note.*` keys to `tests/setup/vitest.setup.ts`

### Source Tree Components to Touch

**New files:**

- `src/services/kg/chat/ChatNoteService.ts`
- `src/renderer/src/components/AIAssistant/components/BatchPreviewCard.tsx`
- `tests/unit/services/kg/chat/ChatNoteService.test.ts`

**Existing files to modify:**

- `src/services/kg/chat/ChatExtractionService.ts` — add `extractBatchFromMessage`, `BatchExtractionResult`, `TagProposal` types
- `src/electron/validation/schemas.ts` — add `kg:chat:confirm-batch` schema
- `src/electron/handlers/migrated/chatHandlers.ts` — add `kg:chat:confirm-batch` handler
- `src/electron/preload/index.ts` — expose `window.kg.chat.confirmBatch`
- `src/renderer/src/components/AIAssistant/hooks/useChatMessages.ts` — batch detection logic
- `src/renderer/src/components/AIAssistant/components/ChatMessage.tsx` — render `BatchPreviewCard`
- `src/renderer/src/i18n/locales/en.json` — add `chat.batch.*`, `chat.tag.*`, `chat.note.*`
- `src/renderer/src/i18n/locales/fr.json` — same keys
- `tests/setup/vitest.setup.ts` — add new i18n keys
- `tests/unit/electron/handlers/chatHandlers.test.ts` — extend with confirm-batch tests
- `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap` — update channel list

### References

- Epic spec: `_bmad-output/planning-artifacts/archive/epics-ai-chat.md` (FR-AC2, FR-AC6, FR-AC7, FR-AC8)
- Story 38.1: `_bmad-output/implementation-artifacts/38-1-extraction-engine-and-fast-confirmation.md`
- NoteFileService: `src/services/kg/NoteFileService.ts`
- Notes path config: `src/electron/appSetup.ts`
- Tag utilities: `src/services/kg/utils/tagUtils.ts`
- Tag handler: `src/electron/handlers/migrated/tagHandlers.ts`
- EntityRepository tag method: `src/repositories/EntityRepository.ts` (`getTagsWithUsageCount`)
- SuggestionApprovalService: `src/services/kg/workflows/SuggestionApprovalService.ts`

## Dev Agent Record

### Agent Model Used

claude-sonnet-4-6 (implementation) · claude-fable-5 (Epic 38 completion review pass, 2026-07-06)

### Debug Log References

### Completion Notes List

- FIXED (blocker): `extractBatchFromMessage` had zero production callers — the extract handler only ran the single path, so multi-contact messages silently dropped every contact after the first (AC #1 unreachable). New `ChatExtractionService.extractForChat` runs extraction once and returns a single- or batch-shaped result matching the renderer's detection in chatFlowHandlers.
- FIXED: tag matching (AC #2) called `entityService.getByType`, which does not exist on EntityServiceFacade — the swallowed TypeError made every tag `create-new`. Now uses `queryEntities({ type: 'Tag' })`.
- FIXED: event-note contacts (AC #3) — the renderer never sent `params.contacts`, so notes had an empty Contacts line and pronoun cohorts were all named "Contact". Contact names are now derived server-side from approval results / staged links.
- FIXED: all-failed batches no longer create Tag entities or an orphan note before returning `success:false`; batch extraction failure surfaces as `success:false` (P-10 parity); BatchPreviewCard filters items without a suggestion id (one empty id used to Zod-reject the whole batch); batch confirms broadcast `kg:change` per created contact/tag.
- FIXED (FR-AC9 hook): batch confirms in a session with a registered event note now APPEND confirmed contacts to that note instead of doing nothing.

### File List

- src/services/kg/chat/ChatExtractionService.ts (extractForChat, queryEntities, bare-name fallback in batch)
- src/electron/handlers/migrated/chatHandlers.ts, chatHandlerHelpers.ts
- src/renderer/src/components/AIAssistant/components/BatchPreviewCard.tsx
- tests/unit/services/kg/chat/ChatExtractionService.batch.test.ts, tests/unit/electron/handlers/chatHandlers.batch.test.ts
