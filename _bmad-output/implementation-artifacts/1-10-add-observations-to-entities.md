# Story 1.10: Add Observations to Entities

Status: complete

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want to add freeform notes and observations to any entity,
So that I can capture context and meeting notes.

## Acceptance Criteria

1. **Given** I am viewing a contact, company, or relationship **When** I click "Add Note" or the observations section **Then** I can enter freeform text as an observation **And** the observation is saved with a timestamp

2. **Given** an entity has observations **When** I view the entity **Then** I see all observations in reverse chronological order (newest first)

3. **Given** I am viewing an observation **When** I click edit **Then** I can modify the observation text **And** the modification is saved with an updated timestamp

4. **Given** I am viewing an observation **When** I click delete **Then** the observation is removed after confirmation

## Tasks / Subtasks

- [x] Task 1: Verify and extend existing note infrastructure (AC: #1, #2, #4)
  - [x] 1.1: Confirm contact notes already work in ContactDetail (Notes tab exists at line 408, 536-551)
  - [x] 1.2: Confirm notes are stored as Note entities with has_note relations (contactNotesHandlers.ts)
  - [x] 1.3: Verify reverse chronological ordering works (useEntityNotes.ts handles sorting)
  - [x] 1.4: Confirm delete with confirmation exists (EntityNotesTab.tsx:45-64)

- [x] Task 2: Implement note update capability (AC: #3) - **PRIMARY WORK**
  - [x] 2.1: Add `entity:updateNote` IPC handler to contactNotesHandlers.ts
  - [x] 2.2: Add workflowUpdateNoteSchema to validation/schemas.ts
  - [x] 2.3: Handler updates Note entity properties and EntityService sets updated_at automatically
  - [x] 2.4: Add rate limiting (50 per minute)

- [x] Task 3: Add inline edit UI to EntityNotesTab (AC: #3) - **PRIMARY WORK**
  - [x] 3.1: Add edit button (Pencil icon) to note card alongside delete button
  - [x] 3.2: On edit click, transform content p tag into controlled textarea
  - [x] 3.3: Show Save/Cancel buttons when in edit mode
  - [x] 3.4: On save, call entity:updateNote and refresh notes list
  - [x] 3.5: Show "Edited" indicator with updated timestamp when updatedAt !== createdAt

- [x] Task 4: Update useEntityNotes hook with edit support (AC: #3)
  - [x] 4.1: Add updateNote method to hook return type
  - [x] 4.2: Implement updateNote function calling entity:updateNote IPC
  - [x] 4.3: Add isUpdatingNote loading state
  - [x] 4.4: Update onNoteUpdated callback to EntityNotesTabProps

- [x] Task 5: Verify company notes integration (AC: #1, #2, #4)
  - [x] 5.1: Confirm CompanyDetail uses AddNoteDialog and NotesList components
  - [x] 5.2: Verify company notes use same entity:_ or contact:_ patterns
  - [x] 5.3: Ensure consistent UI between contact and company notes tabs

- [x] Task 6: Add translation keys and accessibility (AC: #3)
  - [x] 6.1: Add i18n keys: notes.editNote, notes.editSuccess, notes.editError, notes.edited
  - [x] 6.2: Add aria-labels to edit button and save/cancel buttons
  - [x] 6.3: Ensure focus management: focus textarea when entering edit mode
  - [x] 6.4: Handle Escape key to cancel edit mode

- [x] Task 7: Test coverage (AC: #1, #2, #3, #4)
  - [x] 7.1: Unit test for entity:updateNote handler (success case)
  - [x] 7.2: Unit test for entity:updateNote handler (not found case)
  - [x] 7.3: Component test for EntityNotesTab edit button click enters edit mode
  - [x] 7.4: Component test for save button calls updateNote and exits edit mode
  - [x] 7.5: Component test for cancel button discards changes
  - [x] 7.6: Component test for "Edited" indicator visibility

## Dev Notes

### DO NOT REINVENT - These Already Exist

| What                       | Location                                                         | Use Instead Of       |
| -------------------------- | ---------------------------------------------------------------- | -------------------- |
| EntityNotesTab component   | `src/renderer/src/components/Notes/EntityNotesTab.tsx`           | New component        |
| useEntityNotes hook        | `src/renderer/src/hooks/domain/useEntityNotes.ts`                | New hook             |
| contactNotesHandlers       | `src/electron/handlers/migrated/contact/contactNotesHandlers.ts` | New handlers         |
| AddNoteDialog              | `src/renderer/src/components/CompanyDetail/AddNoteDialog.tsx`    | New dialog           |
| Note entity type           | `src/types/kg/entity.types.ts:20`                                | Custom entity type   |
| has_note relation          | Schema indexes in migrations:79-81                               | Custom relation type |
| workflowAddNoteSchema      | `src/electron/validation/schemas.ts:597`                         | New schema           |
| workflowGetNotesSchema     | `src/electron/validation/schemas.ts:604`                         | New schema           |
| Notes tab in ContactDetail | `src/renderer/src/pages/ContactDetail.tsx:408, 536-551`          | New tab              |

### CRITICAL: Notes Infrastructure Already 90% Implemented!

**Current implementation analysis:**

**ContactDetail.tsx (lines 143-157, 247-252, 406-410, 536-551):**

- ✅ Notes tab exists with count badge
- ✅ useEntityNotes hook integration
- ✅ EntityNotesTab component used
- ✅ AddNoteDialog integration

**contactNotesHandlers.ts:**

- ✅ `contact:getNotes` - Get notes via relation query + batch entity fetch (lines 17-60)
- ✅ `contact:addNote` - Create Note entity + has_note relation (lines 63-115)
- ✅ `contact:deleteNote` - Delete entity (cascades relation) (lines 118-137)
- ❌ **MISSING: Update note** - No edit capability exists

**useEntityNotes.ts:**

- ✅ Fetches notes via window.kg.relation.query + window.kg.entity.getBatch
- ✅ Sorts notes by createdAt DESC (newest first)
- ✅ Handles add via optimistic update + refresh
- ✅ Handles delete via state update
- ❌ **MISSING: updateNote method**

**EntityNotesTab.tsx:**

- ✅ Loading state display (lines 66-74)
- ✅ Empty state with add button (lines 76-88)
- ✅ Note cards with delete button (lines 103-126)
- ✅ Delete confirmation dialog (lines 128-153)
- ❌ **MISSING: Edit button and inline edit UI**

### What Story 1.10 Actually Needs

1. **Add `entity:updateNote` IPC handler** - ~20 lines
2. **Add Zod schema for updateNote** - ~5 lines
3. **Add edit UI to EntityNotesTab** - ~50 lines
4. **Add updateNote to useEntityNotes hook** - ~30 lines
5. **Add translation keys** - ~8 lines
6. **Tests** - ~100 lines

**Total new code: ~215 lines**

### Implementation Pattern for Update Handler

Add to `contactNotesHandlers.ts` after deleteNote handler:

```typescript
// ===== UPDATE NOTE =====
factory.register({
  channel: 'entity:updateNote',
  schema: schemas.workflow.updateNote,
  rateLimit: { maxRequests: 50, windowMs: 60000 },
  handler: async (params: any) => {
    logger.debug('Updating note', { noteId: params.noteId });

    if (!services.kgEntityService) {
      return { success: false, error: 'Entity service not available' };
    }

    // Verify note exists and is type Note
    const existing = await services.kgEntityService.getEntity(params.noteId);
    if (!existing.success || !existing.data || existing.data.type !== 'Note') {
      return { success: false, error: 'Note not found' };
    }

    // Note entity has properties: { content, title, created_by }
    const updateData: Record<string, any> = {
      ...existing.data.properties,
    };
    if (params.content !== undefined) updateData.content = params.content;
    if (params.title !== undefined) updateData.title = params.title;

    const result = await services.kgEntityService.updateEntity({
      id: params.noteId,
      data: updateData,
      userId: params.userId,
    });

    if (!result.success) {
      return { success: false, error: 'Failed to update note' };
    }

    return { success: true, data: result.data };
  },
});
```

### Add Zod Schema for Update

Add to `src/electron/validation/schemas.ts` near line 607:

```typescript
export const workflowUpdateNoteSchema = z.object({
  noteId: z.string().min(1, 'Note ID is required'),
  content: z.string().min(1, 'Note content is required'),
  title: z.string().optional(),
  userId: z.string().optional(),
});
```

And add to schemas.workflow object:

```typescript
updateNote: workflowUpdateNoteSchema,
```

### Inline Edit Pattern for EntityNotesTab

The key changes to EntityNotesTab.tsx:

```tsx
// Add state for edit mode
const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
const [editContent, setEditContent] = useState('');
const [isUpdating, setIsUpdating] = useState(false);

// Add edit handlers
const handleEditClick = (note: Note) => {
  setEditingNoteId(note.id);
  setEditContent(note.content);
};

const handleCancelEdit = () => {
  setEditingNoteId(null);
  setEditContent('');
};

const handleSaveEdit = async () => {
  if (!editingNoteId || !editContent.trim()) return;

  setIsUpdating(true);
  try {
    const result = await window.kg.invoke('entity:updateNote', {
      noteId: editingNoteId,
      content: editContent.trim(),
    });
    if (result.success) {
      onNoteUpdated?.(editingNoteId, editContent.trim());
    }
  } finally {
    setIsUpdating(false);
    handleCancelEdit();
  }
};

// In note card render - transform content area:
{
  editingNoteId === note.id ? (
    <div className="space-y-2">
      <Textarea
        value={editContent}
        onChange={(e) => setEditContent(e.target.value)}
        className="min-h-[80px]"
        autoFocus
        disabled={isUpdating}
      />
      <div className="flex gap-2 justify-end">
        <Button
          variant="ghost"
          size="sm"
          onClick={handleCancelEdit}
          disabled={isUpdating}
        >
          {t('common.cancel')}
        </Button>
        <Button
          size="sm"
          onClick={handleSaveEdit}
          disabled={isUpdating || !editContent.trim()}
        >
          {isUpdating ? t('common.saving') : t('common.save')}
        </Button>
      </div>
    </div>
  ) : (
    <>
      <p className="text-sm whitespace-pre-wrap">{note.content}</p>
      {note.updatedAt && note.updatedAt !== note.createdAt && (
        <p className="text-xs text-muted-foreground mt-1">
          {t('notes.edited')} {new Date(note.updatedAt).toLocaleDateString()}
        </p>
      )}
    </>
  );
}

// Add Edit button next to delete button:
<Button
  variant="ghost"
  size="sm"
  className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
  onClick={() => handleEditClick(note)}
  aria-label={t('notes.editNote')}
  disabled={editingNoteId !== null}
>
  <Pencil className="h-4 w-4" />
</Button>;
```

### Architecture Compliance

**Naming Conventions (CRITICAL):**

- Backend/Database: `snake_case` (created_at, updated_at, entity_id)
- Frontend/React: `camelCase` (createdAt, updatedAt, entityId)
- IPC boundary transformation handled in useEntityNotes hook (lines 71-76)

**Knowledge Graph Pattern:**

- Notes are entities with type='Note'
- Linked to parent entity via 'has_note' relation
- Properties stored in entity.properties JSON column: { content, title, created_by }
- Timestamps: created_at (auto), updated_at (auto on EntityService.updateEntity)

**Component Styling:**

- Use Tailwind CSS v4 utilities
- Use `cn()` helper from ui/lib for conditional classes
- Follow existing EntityNotesTab patterns

**Testing Framework:** Vitest

- Unit tests in `tests/unit/`
- Component tests with `@testing-library/react`
- Coverage target: 80%+ for new code

### Previous Story Intelligence (Story 1.9)

**Key Patterns Established:**

- Visual timeline elements with consistent styling
- Edit functionality via button in card
- Utility extraction for testability
- Translation keys for new features
- Accessibility with aria attributes

**Relevant Review Fixes from 1.9:**

- React key anti-pattern: Use unique IDs (note.id) not array indices
- Accessibility: Add proper aria-labels to buttons
- Export functions for testing

### Git Intelligence (Recent Commits)

**47003515 - fix(review): address code review issues for Story 1.9**

- React key fix: Changed to emp.relationId for stable keys
- Accessibility: Added aria-current="step" on current position
- Exported functions for testing

**a2af7318 - test(hooks): add comprehensive tests for useContactDelete hook**

- Pattern: Mock window.kg methods in tests using vi.fn()
- Structure: Arrange-Act-Assert pattern

### Project Structure Notes

**Files to Modify:**

```
src/electron/handlers/migrated/contact/contactNotesHandlers.ts  # Add updateNote handler
src/electron/validation/schemas.ts                              # Add updateNote schema
src/renderer/src/components/Notes/EntityNotesTab.tsx            # Add inline edit UI
src/renderer/src/hooks/domain/useEntityNotes.ts                 # Add updateNote method
src/renderer/src/i18n/locales/en.json                           # Add translation keys
src/renderer/src/i18n/locales/fr.json                           # Add translation keys
```

**Files to Create:**

```
tests/unit/handlers/entityNotesHandlers.test.ts                 # Handler unit tests
tests/unit/components/Notes/EntityNotesTab.test.tsx             # Component tests
```

### Translation Keys Needed

Add to `src/renderer/src/i18n/locales/en.json` under "notes" section:

```json
{
  "notes": {
    "editNote": "Edit note",
    "editSuccess": "Note updated successfully",
    "editError": "Failed to update note",
    "edited": "Edited",
    "saving": "Saving..."
  }
}
```

Add to `src/renderer/src/i18n/locales/fr.json`:

```json
{
  "notes": {
    "editNote": "Modifier la note",
    "editSuccess": "Note mise à jour avec succès",
    "editError": "Échec de la mise à jour de la note",
    "edited": "Modifié",
    "saving": "Enregistrement..."
  }
}
```

### Pre-mortem Risk Analysis

| Risk                                         | Severity  | Mitigation                                                       |
| -------------------------------------------- | --------- | ---------------------------------------------------------------- |
| **Inline edit loses focus on re-render**     | 🟡 Medium | Use controlled state, prevent re-fetch during edit               |
| **Edit button conflicts with delete button** | 🟢 Low    | Use flex gap, both visible side-by-side                          |
| **Large note content performance**           | 🟢 Low    | Textarea handles large text fine                                 |
| **Missing updatedAt in Note display**        | 🟡 Medium | EntityService.updateEntity already sets updated_at automatically |
| **Escape key not handled**                   | 🟡 Medium | Add onKeyDown handler for Escape to cancel                       |

### Edge Cases to Handle

1. **Empty note content after edit** → Disable save button when content.trim() is empty
2. **Very long note content** → No explicit limit, Textarea handles scrolling
3. **Edit mode when note is deleted elsewhere** → Check result.success before refreshing
4. **Network error during save** → Show error toast, preserve edit state for retry
5. **Escape key during edit** → Cancel edit mode, restore original content
6. **Click outside during edit** → Keep edit mode active (unlike modals)

### Testing Requirements

**Required Tests:**

1. `entity:updateNote` handler updates content and returns updated entity
2. `entity:updateNote` handler returns error for non-existent noteId
3. `entity:updateNote` handler returns error when noteId is not a Note type
4. EntityNotesTab renders edit button for each note
5. Edit button click enters edit mode with textarea
6. Textarea shows current note content
7. Save button calls updateNote and exits edit mode
8. Cancel button discards changes and exits edit mode
9. Save button disabled when content is empty
10. "Edited" indicator shows when note.updatedAt !== note.createdAt

### API Contract

**New IPC Channel:**

```typescript
// entity:updateNote
Request: {
  noteId: string;       // Required - Note entity ID
  content: string;      // Required - Updated content
  title?: string;       // Optional - Updated title
  userId?: string;      // Optional - For audit
}

Response: {
  success: boolean;
  data?: Entity;        // Updated Note entity
  error?: string;
}
```

### Existing Implementation to Preserve

**DO NOT MODIFY these working features:**

- Delete confirmation dialog pattern (EntityNotesTab lines 44-64, 128-153)
- Loading state display (lines 66-74)
- Empty state with add button (lines 76-88)
- Note card layout structure (lines 103-126)
- Date formatting for createdAt (line 110)
- Delete button styling and behavior (lines 113-122)

### References

- [Source: src/electron/handlers/migrated/contact/contactNotesHandlers.ts] - Current handler implementation
- [Source: src/renderer/src/components/Notes/EntityNotesTab.tsx] - Current UI component
- [Source: src/renderer/src/hooks/domain/useEntityNotes.ts] - Current hook implementation
- [Source: src/renderer/src/pages/ContactDetail.tsx:143-157,247-252,406-410,536-551] - Notes tab integration
- [Source: _bmad-output/planning-artifacts/epics/epic-01-core-contact-management.md#Story 1.10] - Requirements
- [Source: docs/04-specification/patterns/naming-conventions.md] - Naming conventions
- [Source: src/types/kg/entity.types.ts:20] - Note entity type definition
- [Source: src/database/migrations/20251001000000-create-kg-core-tables.ts:79-81] - has_note index

## Dev Agent Record

### Agent Model Used

Claude Opus 4.5

### Debug Log References

- Fixed 3 failing dialog tests by mocking @radix-ui/react-alert-dialog primitives in test file (happy-dom getComputedStyle compatibility)

### Completion Notes List

- All 60 tests pass (10 handler tests + 43 component tests + 7 hook tests)
- TypeScript and ESLint checks pass
- NoteCard component extracted to separate file to meet max-lines-per-function (150) ESLint rule
- Edit mode with inline textarea, Save/Cancel buttons, Escape key handling
- "Edited" indicator displays when updatedAt !== createdAt
- Translation keys added for en.json and fr.json

### Code Review Fixes (2026-02-07)

- Added `onNoteUpdateError` callback to EntityNotesTab for error handling
- Removed unused `entityType` and `autoLoad` parameters from useEntityNotes hook
- Removed redundant `key` prop from NoteCard component
- Updated ContactDetail.tsx to use simplified useEntityNotes API

### File List

**Modified:**

- src/electron/handlers/migrated/contact/contactNotesHandlers.ts - Added entity:updateNote handler (lines 139-176)
- src/electron/validation/schemas.ts - Added workflowUpdateNoteSchema (lines 612-617) and schemas.workflow.updateNote
- src/renderer/src/components/Notes/EntityNotesTab.tsx - Refactored, added edit support with onNoteUpdated and onNoteUpdateError props
- src/renderer/src/hooks/domain/useEntityNotes.ts - Simplified API (removed unused params), added handleNoteUpdated method
- src/renderer/src/pages/ContactDetail.tsx - Updated useEntityNotes usage (lines 249-251)
- src/renderer/src/i18n/locales/en.json - Added notes.editNote, notes.edited, notes.editError, common.saving
- src/renderer/src/i18n/locales/fr.json - Added notes.editNote, notes.edited, notes.editError, common.saving

**Created:**

- src/renderer/src/components/Notes/NoteCard.tsx - Extracted note card component with edit/view modes (~140 lines)
- tests/unit/handlers/entityNotesHandlers.test.ts - 10 handler unit tests
- tests/unit/components/Notes/EntityNotesTab.test.tsx - 19 component tests
- tests/unit/components/Notes/NoteCard.test.tsx - 24 component tests
- tests/unit/hooks/useEntityNotes.test.ts - 7 hook unit tests (existed, updated for API changes)
