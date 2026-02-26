# Story 17.1: Rich Notes with Markdown and Obsidian-Style Backlinks

Status: review
Plan: ~/.claude/plans/snazzy-beaming-sifakis.md

## Story

As a **user**,
I want to **write and edit notes on any contact or company with markdown support and Obsidian-style `[[ ]]` backlinks**,
so that **I can capture rich, interconnected context about my relationships and easily navigate between linked entities**.

## Acceptance Criteria

1. **Markdown Editing** — Notes support full markdown syntax (headings, bold, italic, lists, code blocks, blockquotes, links) via a WYSIWYG editor with a prominent formatting toolbar (bold, list buttons easily discoverable)
2. **Markdown Rendering** — Saved notes render markdown correctly in read mode (not raw text)
3. **Backlink Autocomplete** — Typing `[[` in the editor triggers an autocomplete popup listing contacts, companies, and other notes from the Knowledge Graph, filterable by typing; results appear within 200ms
4. **Backlink Rendering** — `[[Display Name]]` renders as a clickable link that navigates to the linked entity's detail page
5. **Backlink Storage** — Backlinks are stored in markdown as clean `[[Display Name]]` (Obsidian-compatible); entity resolution uses KG `references` relations (which store the entity UUID) for disambiguation and graph traversal
6. **Note CRUD** — Each note can be created, read, updated, and deleted (existing functionality preserved)
7. **Note Title** — Each note has a `title` field displayed prominently in the notes list; if left blank, auto-generated from the first line of content (truncated to 60 chars); plus `id`, `content`, `createdAt`, `updatedAt`
8. **Notes Tab** — Notes are accessible from the "Notes" tab on both Contact Detail and Company Detail views (existing tabs preserved)
9. **Backward Compatibility** — Existing plain-text notes render correctly (treated as plain text or auto-detected as markdown)
10. **i18n** — All new UI strings use translation keys
11. **Backlink Resilience** — Backlinks are resolved via `references` relations (which store entity UUIDs), not by name matching alone; on entity rename, the backend updates `[[Old Name]]` → `[[New Name]]` in referencing notes and updates the relation's `display_name` property
12. **Note Ordering** — Notes display most-recent-first by default (sorted by `updatedAt` descending)
13. **Note Format Flag** — Each note entity stores a `format` property: `"plain"` (legacy) or `"markdown"` (new). Legacy notes without the flag default to `"plain"` and render with `whitespace-pre-wrap`. New notes default to `"markdown"`. A "Convert to rich text" action allows one-way upgrade of legacy notes

## Tasks / Subtasks

- [ ] **Task 1: Install and configure TipTap editor** (AC: #1, #2)
  - [ ] 1.1 Install TipTap core packages: `@tiptap/react`, `@tiptap/starter-kit`, `@tiptap/markdown`
  - [ ] 1.2 Create `NoteEditor` component wrapping TipTap with markdown serialization/deserialization
  - [ ] 1.3 Add formatting toolbar (bold, italic, heading, list, code, blockquote, link)
  - [ ] 1.4 Configure editor to load existing note content (markdown string → TipTap JSON)
  - [ ] 1.5 Configure editor to serialize back to markdown on save
  - [ ] 1.6 Style editor to match PersonalFlow design system (Tailwind + shadcn/ui)

- [ ] **Task 2: Implement WikiLink extension for TipTap** (AC: #3, #4, #11)
  - [ ] 2.1 Create custom `WikiLink` TipTap Node extension based on Mention pattern, storing `entityId`, `entityName`, `entityType` attributes
  - [ ] 2.2 Configure `Suggestion` utility to trigger on `[[` input
  - [ ] 2.3 Build `WikiLinkSuggestionList` component showing filtered KG entities (contacts, companies, notes) with debounced search (<200ms perceived latency); max 8 results; sort by: (1) entities related to parent contact/company, (2) recently linked, (3) alphabetical
  - [ ] 2.9 Add "Link entity" button to the formatting toolbar that inserts `[[` at cursor position (discoverability)
  - [ ] 2.10 Add placeholder text in empty editor: "Start typing or use [[ to link to a contact or company"
  - [ ] 2.4 Query entities via existing `search:fullText` IPC channel for autocomplete results
  - [ ] 2.5 Render WikiLink nodes as styled clickable chips/links in the editor
  - [ ] 2.6 Handle WikiLink click to navigate to entity detail page (contact, company, or note)
  - [ ] 2.7 Add custom markdown tokenizer for `[[Display Name]]` syntax (serialize: wikiLink node → `[[name]]`; deserialize: `[[name]]` → wikiLink node with entityId resolved from `references` relations)
  - [ ] 2.8 On render, resolve wikiLink nodes using `references` relations for entity ID lookup; fall back to KG name search if no relation exists

- [ ] **Task 3: Backend handler for atomic `references` relation sync** (AC: #5, #11)
  - [ ] 3.1 Create/extend backend note handler to accept note content + resolve `[[Display Name]]` patterns to entity IDs via KG search
  - [ ] 3.2 In a single SQLite transaction: save note content AND create/update `references` relations (atomic consistency)
  - [ ] 3.3 Store `display_name` property on each `references` relation for fast rendering without re-querying
  - [ ] 3.4 On note update, diff old vs new `[[...]]` entries and add/remove `references` relations within the same transaction
  - [ ] 3.5 On note delete, cascade-remove `references` relations
  - [ ] 3.6 On entity rename, find all `references` relations pointing to the renamed entity, update `display_name` property, and find-replace `[[Old Name]]` → `[[New Name]]` in referencing note content (exact `[[...]]` pattern match only — never bare text; test with substring traps e.g. "Acme Corp" vs "Acme Corporate")

- [ ] **Task 4: Integrate NoteEditor into existing Notes components** (AC: #6, #7, #8, #9, #12, #13)
  - [ ] 4.1 Add optional `title` field to `AddNoteDialog` (text input above editor); auto-generate from first line of content if left blank (truncated to 60 chars)
  - [ ] 4.2 Replace `Textarea` in `AddNoteDialog` with `NoteEditor` component; new notes default to `format: "markdown"`
  - [ ] 4.3 Replace `Textarea` in `NoteCard` edit mode with `NoteEditor` component
  - [ ] 4.4 Display note title prominently in `NoteCard` list view (title as heading, content as preview)
  - [ ] 4.5 In read mode, check `properties.format`: render `"markdown"` notes with markdown renderer, render `"plain"` (or absent) notes with `whitespace-pre-wrap`
  - [ ] 4.6 Add "Convert to rich text" button on legacy plain-text notes (one-way upgrade: sets `format: "markdown"`)
  - [ ] 4.7 Treat titleless legacy notes gracefully (show first 50 chars of content as fallback title)
  - [ ] 4.8 Preserve all existing CRUD behavior and optimistic updates in `useEntityNotes`
  - [ ] 4.9 Update `AddNoteDialog` for Company notes as well (same editor)
  - [ ] 4.10 Sort notes by `updatedAt` descending (most recent first) in `useEntityNotes` fetch

- [ ] **Task 5: Backlink navigation and rendering in read mode** (AC: #4, #6)
  - [ ] 5.1 In note read mode, render `[[Display Name]]` as clickable links using `references` relations for entity ID resolution
  - [ ] 5.2 On click, navigate to entity detail (`/contacts/:id` or `/companies/:id` or note detail)
  - [ ] 5.3 Handle broken links gracefully (entity deleted → show display name with strikethrough/warning style)

- [ ] **Task 6: i18n and accessibility** (AC: #10)
  - [ ] 6.1 Add translation keys for new UI: editor toolbar labels, backlink suggestions, placeholder text
  - [ ] 6.2 Ensure editor has proper `aria-label`, keyboard navigation for toolbar
  - [ ] 6.3 Ensure WikiLink suggestion popup is keyboard-navigable (arrow keys + Enter)
  - [ ] 6.4 Add `DialogDescription` to any new/modified dialogs

- [ ] **Task 7: Tests** (AC: all)
  - [ ] 7.1 Unit tests for `WikiLink` TipTap extension (serialize/deserialize `[[Display Name]]` format)
  - [ ] 7.2 **Markdown round-trip tests**: write markdown → deserialize to TipTap → serialize back → assert identical; cover edge cases: nested lists, code blocks containing `[[`, URLs with brackets, empty notes, long notes (5000+ chars)
  - [ ] 7.3 Unit tests for backend `references` relation sync (atomic transaction, diffing logic)
  - [ ] 7.4 Unit tests for backlink resilience: entity rename propagates to note content and relation `display_name`; test with substring traps ("Acme Corp" vs "Acme Corporate")
  - [ ] 7.5 Component tests for `NoteEditor` (render, edit, toolbar actions, "Link entity" toolbar button)
  - [ ] 7.6 Component tests for `WikiLinkSuggestionList` (filter, select, keyboard nav, <200ms response)
  - [ ] 7.7 Component tests for note title (auto-generation from first line, display in list)
  - [ ] 7.8 Integration tests for note CRUD with markdown content
  - [ ] 7.9 Backward compatibility tests: `format: "plain"` notes render with `whitespace-pre-wrap`; `format: "markdown"` notes render with markdown; notes with accidental markdown chars (`*asterisks*`) in plain mode stay as-is; "Convert to rich text" button works
  - [ ] 7.10 Note ordering tests (most recent first by updatedAt)
  - [ ] 7.11 WikiLink tokenizer MUST NOT match `[[...]]` inside fenced code blocks or inline code

## Dev Notes

### Architecture Context

PersonalFlow uses a **Knowledge Graph-first architecture** with 3 core tables: `entities`, `relations`, `observations`. Notes are already implemented as KG entities with `type = 'Note'`, linked via `has_note` relations. The enhancement adds:

1. **Rich markdown editing** via TipTap (replacing plain `Textarea`)
2. **WikiLink nodes** via custom TipTap extension (based on Mention pattern)
3. **`references` relations** for graph-traversable backlinks

### Existing Notes Infrastructure (ALREADY IN CODEBASE)

The following components/services **already exist** and should be **enhanced, not rewritten**:

| Component               | File                                                              | Current State                                           |
| ----------------------- | ----------------------------------------------------------------- | ------------------------------------------------------- |
| Note types              | `src/renderer/src/types/domain/note.ts`                           | `Note`, `CreateNoteInput`, `UpdateNoteInput` interfaces |
| useEntityNotes hook     | `src/renderer/src/hooks/domain/useEntityNotes.ts`                 | Full CRUD with optimistic updates                       |
| NoteCard                | `src/renderer/src/components/Notes/NoteCard.tsx`                  | Plain text display + inline edit                        |
| EntityNotesTab          | `src/renderer/src/components/Notes/EntityNotesTab.tsx`            | Tab wrapper component                                   |
| AddNoteDialog (Company) | `src/renderer/src/components/CompanyDetail/AddNoteDialog.tsx`     | Dialog with Textarea                                    |
| NotesList (Company)     | `src/renderer/src/components/CompanyDetail/NotesList.tsx`         | List display                                            |
| Contact Notes handler   | `src/electron/handlers/migrated/contact/contactNotesHandlers.ts`  | IPC: getNotes, addNote, deleteNote                      |
| Contact Detail          | `src/renderer/src/pages/ContactDetail.tsx`                        | 3-tab layout with Notes tab                             |
| CompanyDetailView       | `src/renderer/src/components/CompanyDetail/CompanyDetailView.tsx` | 3-tab layout with Notes tab                             |

### Technology Choice: TipTap

**Why TipTap** (not Milkdown, MDXEditor, or CodeMirror):

- **Wikilink path**: Mention extension + Suggestion utility provide the exact pattern needed (`[[` trigger → autocomplete → custom node)
- **Markdown round-trip**: `@tiptap/markdown` v3 with custom tokenizers for `[[ ]]` syntax
- **React-first**: `@tiptap/react` hooks integrate cleanly with existing component patterns
- **Headless**: No design system conflicts with shadcn/ui + Tailwind
- **Bundle**: ~50-80 kB gzipped (acceptable for Electron)
- **Community**: 28k+ stars, company-backed, MIT license

**Required packages**:

```
@tiptap/react
@tiptap/starter-kit
@tiptap/markdown
@tiptap/extension-link
@tiptap/extension-placeholder
```

### WikiLink Extension Design

The WikiLink extension should follow TipTap's [Mention pattern](https://tiptap.dev/docs/editor/extensions/nodes/mention):

```typescript
// Custom WikiLink node
const WikiLink = Node.create({
  name: 'wikiLink',
  group: 'inline',
  inline: true,
  atom: true,

  addAttributes() {
    return {
      entityId: { default: null },
      entityName: { default: null },
      entityType: { default: null }, // 'Contact' | 'Company' | 'Note'
    };
  },

  // Suggestion trigger: [[
  addProseMirrorPlugins() {
    return [
      Suggestion({
        char: '[[',
        // ... autocomplete configuration
      }),
    ];
  },
});
```

**Markdown tokenizer** for `[[Display Name]]` (Obsidian-compatible):

```typescript
// Custom tokenizer for @tiptap/markdown
{
  parse: {
    // [[John Doe]] → wikiLink node
    pattern: /\[\[([^\]]+)\]\]/g,
    node: 'wikiLink',
    getAttrs: (match) => ({
      entityName: match[1],
      // entityId resolved at render time via `references` relations
    }),
  },
  serialize: (state, node) => {
    // wikiLink node → [[John Doe]]
    state.write(`[[${node.attrs.entityName}]]`);
  },
}
```

### Backlink Format & Storage (ADR-2: Option D — Obsidian-Compatible)

**Markdown format**: `[[Display Name]]` — clean, Obsidian-compatible, human-readable

- NO UUIDs in markdown content
- Fully exportable to Obsidian or other markdown tools

**Resolution strategy** (how `[[John Doe]]` maps to an entity):

1. **Primary**: Look up `references` relations from this Note entity — each relation stores the target entity UUID + `display_name` property → exact match
2. **Fallback**: If no `references` relation matches (e.g., first render after paste), search KG by name → create `references` relation on save
3. **Ambiguity**: If two entities share a name, the `references` relation disambiguates (it stores the specific UUID chosen during autocomplete)

**Storage**: Note content stored as **plain markdown string** in entity `properties.content` (NOT ProseMirror JSON). This preserves data portability — notes are greppable, exportable, and editor-agnostic.

**KG Relations**: When a note contains `[[John Doe]]` and user selects Contact(abc-123):

```
Note --references--> Contact(abc-123) { display_name: "John Doe" }
```

**Entity rename handling** (ADR-2 / AC #11):
When entity name changes from "John Doe" to "Jonathan Doe":

1. Backend finds all `references` relations pointing to this entity
2. Updates `display_name` property on each relation
3. Finds-and-replaces `[[John Doe]]` → `[[Jonathan Doe]]` in each referencing note's content
4. All within a single transaction for atomicity

This enables:

- "What notes reference this contact?" via reverse relation traversal
- Graph visualization of note → entity connections
- Future "backlinks panel" showing all notes that link to an entity

### References Relation Sync — Backend Handler (ADR-3)

The `references` relation sync MUST happen in the **backend handler**, NOT the frontend hook. Reasons:

- **Atomicity**: Note content save + relation sync wrapped in a single SQLite transaction
- **Consistency**: No partial state if app closes mid-save
- **Single IPC call**: Frontend sends note content; backend handles parsing + relations
- **Pattern alignment**: Matches PersonalFlow's existing pattern of backend services owning data integrity

**Flow**:

1. Frontend calls `note:save` IPC with `{ noteId, content, title }`
2. Backend handler parses `[[...]]` patterns from content
3. Backend resolves names to entity IDs (via existing `references` relations or KG search)
4. Backend diffs current vs previous `references` relations
5. In one SQLite transaction: update note entity + add/remove `references` relations
6. Returns updated note to frontend

### Note Title & Ordering (ADR-4)

- **Title field is optional** in the UI but always populated on save
- If user leaves title blank: **auto-generate from first line** of markdown content (strip markdown syntax, truncate to 60 chars)
- **Legacy notes** without titles: display first 50 characters of content as fallback title
- **Sort order**: `updatedAt DESC` (most recently modified first)
- Title stored in entity `properties.title`

### Pre-mortem Guardrails

**WikiLink tokenizer code block exclusion**: The `[[...]]` tokenizer MUST NOT match inside fenced code blocks (` ``` `) or inline code (`` ` ``). TipTap's code node isolation should handle this, but verify with explicit tests.

**Rename concurrency**: If a note is currently being edited in the frontend (editor has unsaved changes) when an entity rename occurs, the backend rename handler should skip that note's content update. The frontend will apply the rename on next save. Use `last_modified` timestamp check to detect stale content.

**Scalability notes**:

- For contacts with >20 notes, consider paginating the notes list ("Show more" button) — not required for this story but keep the query structured for easy pagination
- `references` relations should be toggleable in the graph view (default: hidden) to avoid overwhelming the visualization
- Autocomplete should use existing full-text search index; consider a lightweight in-memory entity name cache if IPC round-trip exceeds 200ms target

### Naming Conventions

- **Backend** (services, handlers, DB): `snake_case` — `entity_name`, `relation_type`, `from_entity_id`
- **Frontend** (components, hooks): `camelCase` — `entityName`, `relationType`, `fromEntityId`
- **New components**: Place in `src/renderer/src/components/Notes/` directory

### Project Structure Notes

New files to create:

```
src/renderer/src/components/Notes/
├── NoteEditor.tsx              # TipTap editor wrapper
├── NoteEditorToolbar.tsx       # Formatting toolbar
├── WikiLinkExtension.ts        # Custom TipTap node
├── WikiLinkSuggestionList.tsx  # Autocomplete popup component
└── WikiLinkRenderer.tsx        # Read-mode backlink renderer
```

Modified files:

```
src/renderer/src/components/Notes/NoteCard.tsx           # Replace textarea with NoteEditor
src/renderer/src/components/Notes/EntityNotesTab.tsx     # Minor updates if needed
src/renderer/src/components/CompanyDetail/AddNoteDialog.tsx  # Replace textarea with NoteEditor
src/renderer/src/components/CompanyDetail/NotesList.tsx  # Markdown rendering in read mode
src/renderer/src/hooks/domain/useEntityNotes.ts          # Add sort order, title auto-generation
src/electron/handlers/migrated/contact/contactNotesHandlers.ts  # Atomic references relation sync
src/renderer/src/i18n/locales/en.json                    # New translation keys
src/renderer/src/i18n/locales/fr.json                    # New translation keys
```

### Testing Standards

- **Vitest** with happy-dom for renderer tests
- Mock i18n returns key as value; add explicit translations in `vitest.setup.ts` for new keys
- TipTap editor can be tested via `@tiptap/react` test utilities or by mocking the editor instance
- WikiLink extension should have standalone unit tests for serialization/deserialization
- All new components need `data-testid` attributes for test selectors
- Accessibility: All new dialogs must have `DialogDescription`

### References

- [Source: src/renderer/src/components/Notes/NoteCard.tsx] — Existing note card with inline editing
- [Source: src/renderer/src/components/Notes/EntityNotesTab.tsx] — Existing notes tab component
- [Source: src/renderer/src/hooks/domain/useEntityNotes.ts] — Notes state management hook
- [Source: src/electron/handlers/migrated/contact/contactNotesHandlers.ts] — IPC handlers
- [Source: src/renderer/src/pages/ContactDetail.tsx] — Contact detail 3-tab layout
- [Source: src/renderer/src/components/CompanyDetail/CompanyDetailView.tsx] — Company detail layout
- [Source: src/renderer/src/types/domain/note.ts] — Note type definitions
- [Source: src/database/migrations/20251001000000-create-kg-core-tables.ts] — KG schema
- [TipTap Mention Extension](https://tiptap.dev/docs/editor/extensions/nodes/mention)
- [TipTap Markdown Custom Tokenizers](https://tiptap.dev/docs/editor/markdown/advanced-usage/custom-tokenizer)
- [TipTap Suggestion Utility](https://tiptap.dev/docs/editor/api/utilities/suggestion)

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List
