# Story 3.9: Save Relationship Paths

Status: complete

## Story

As a user,
I want to bookmark discovered connection paths,
So that I can reference important introduction routes later.

## Acceptance Criteria

1. **Given** I am viewing a relationship chain between two entities **When** I click "Save Path" or bookmark icon **Then** the path is saved to my bookmarked paths list

2. **Given** I have saved relationship paths **When** I access my bookmarks section **Then** I see all saved paths with the two endpoint entities and date saved

3. **Given** I am viewing a saved path **When** I click on it **Then** the full relationship chain is displayed **And** I can navigate to any entity in the chain

4. **Given** a saved path becomes invalid (entity deleted) **When** I view my bookmarks **Then** the path is marked as "broken" with option to remove it

## Tasks / Subtasks

- [x] Task 1: Design saved paths data model (AC: #1, #2)
  - [x] 1.1 Create SavedPath entity type in Knowledge Graph
  - [x] 1.2 Store path as JSON array of entity IDs
  - [x] 1.3 Store metadata: name, date saved, notes
  - [x] 1.4 Link to endpoint entities via relations

- [x] Task 2: Create path bookmarking service (AC: #1, #4)
  - [x] 2.1 Add `savePath` method to service
  - [x] 2.2 Add `getSavedPaths` method
  - [x] 2.3 Add `deleteSavedPath` method
  - [x] 2.4 Add `validatePath` method for broken path detection

- [x] Task 3: Create IPC handlers (AC: #1, #2, #4)
  - [x] 3.1 Add `bookmark:savePath` IPC channel
  - [x] 3.2 Add `bookmark:getPaths` IPC channel
  - [x] 3.3 Add `bookmark:deletePath` IPC channel
  - [x] 3.4 Add `bookmark:validatePath` IPC channel
  - [x] 3.5 Add `bookmark:getPath` IPC channel
  - [x] 3.6 Add `bookmark:updatePath` IPC channel
  - [x] 3.7 Add preload API and window type definitions

- [x] Task 4: Add save button to ConnectionPath (AC: #1)
  - [x] 4.1 Add bookmark icon button to ConnectionPath component
  - [x] 4.2 Show save confirmation toast via useSavedPaths hook
  - [x] 4.3 Created useSavedPaths hook for path management
  - [x] 4.4 Disable save if path already bookmarked (isBookmarked prop)

- [x] Task 5: Create SavedPathsList component (AC: #2, #3)
  - [x] 5.1 Create `SavedPathsList.tsx` component
  - [x] 5.2 Display endpoint entities with avatars
  - [x] 5.3 Show date saved and path length
  - [x] 5.4 Make items clickable to view full chain

- [x] Task 6: Create BookmarksPage or section (AC: #2)
  - [x] 6.1 Add bookmarks page/route or dashboard section
  - [x] 6.2 Display saved paths list
  - [x] 6.3 Add search/filter for saved paths

- [x] Task 7: Implement broken path handling (AC: #4)
  - [x] 7.1 Validate paths on display (check entity existence)
  - [x] 7.2 Mark broken paths visually (BrokenPathIndicator component)
  - [x] 7.3 Show "Remove broken path" action
  - [x] 7.4 Filter to show broken paths only

- [x] Task 8: Write tests
  - [x] 8.1 Test path saving service (16 tests)
  - [x] 8.2 Test path validation logic
  - [x] 8.3 Test broken path detection
  - [x] 8.4 Test useSavedPaths hook (15 tests)
  - [x] 8.5 Test Bookmarks components (46 tests: SavedPathItem, SavedPathsList, BrokenPathIndicator)

## Dev Notes

### Architecture Compliance

- **Knowledge Graph**: Store SavedPath as entity type with relations to endpoints
- **Pattern**: Use existing bookmark/favorite patterns if available
- **Integration**: Build on Story 3.7's RelationshipChain component

### Key Implementation Patterns

```typescript
interface SavedPath {
  id: string;
  name?: string;
  path: string[]; // Array of entity IDs in order
  startEntityId: string;
  endEntityId: string;
  savedAt: string; // ISO timestamp
  isValid: boolean; // Set to false if any entity deleted
}

interface PathBookmarkService {
  savePath(path: string[], name?: string): Promise<ServiceResult<SavedPath>>;
  getSavedPaths(): Promise<ServiceResult<SavedPath[]>>;
  deletePath(pathId: string): Promise<ServiceResult<void>>;
  validatePath(pathId: string): Promise<ServiceResult<boolean>>;
}
```

### Knowledge Graph Storage

```typescript
// SavedPath as entity
const savedPath = await entityService.createEntity('SavedPath', {
  name: 'Path to CEO',
  path_json: JSON.stringify(['id1', 'id2', 'id3']),
  saved_at: new Date().toISOString(),
});

// Relations to endpoints
await relationshipService.createRelation(
  savedPath.id,
  startEntityId,
  'path_starts_at'
);
await relationshipService.createRelation(
  savedPath.id,
  endEntityId,
  'path_ends_at'
);
```

### Broken Path Detection

```typescript
async function validatePath(savedPath: SavedPath): Promise<boolean> {
  for (const entityId of savedPath.path) {
    const entity = await entityService.getEntity(entityId);
    if (!entity.success || !entity.data) {
      return false; // Entity deleted
    }
  }
  return true;
}
```

### Existing Components to Leverage

- `src/renderer/src/components/RelationshipChain/` - From Story 3.7
- `src/renderer/src/ui/Button.tsx` - Bookmark button
- `src/renderer/src/ui/Badge.tsx` - "Broken" indicator

### Project Structure Notes

- Service: `src/services/kg/PathBookmarkService.ts`
- Handler: `src/electron/handlers/migrated/bookmarkHandlers.ts`
- Components: `src/renderer/src/components/Bookmarks/`
  - `SavedPathsList.tsx`
  - `SavedPathItem.tsx`
  - `BrokenPathIndicator.tsx`
- Hook: `src/renderer/src/hooks/domain/useSavedPaths.ts`

### Performance Considerations

- Validate paths lazily (on view, not on list load)
- Cache validation results
- Batch validate multiple paths in single query

### Epic 2 Story Sizing Lesson

From Epic 2 retrospective: **Stories with new migrations should be evaluated for splitting.**

This story involves:

- New entity type (SavedPath) → migration
- New service (PathBookmarkService)
- New IPC handlers
- UI components

Consider splitting:

- **Story 3-9a**: SavedPath entity + PathBookmarkService (data layer)
- **Story 3-9b**: UI components + integration with Story 3-7's RelationshipChain

This avoids the overloading issue seen in Story 2-6.

### Testing Standards

- Unit tests for validation logic
- Component tests for bookmark UI
- Integration tests for save/load cycle
- Edge case tests for broken paths

### References

- [Source: Story 3.7 - RelationshipChain component integration]
- [Source: Epic 3 - FR58 Save relationship paths]
- [Source: CLAUDE.md - Entity creation patterns]

## Dev Agent Record

### Agent Model Used
Claude Opus 4.5

### Debug Log References

### Completion Notes List
- Tasks 1-5, 7-8 completed with full test coverage
- PathBookmarkService: 16 unit tests passing
- useSavedPaths hook: 15 unit tests passing
- Bookmarks components: 46 tests (SavedPathItem, SavedPathsList, BrokenPathIndicator)
- ConnectionPath component updated with bookmark button
- IPC handlers registered and preload API exposed
- Translation keys added for EN and FR
- **Task 6 Completed**: Added Bookmarks page with routes, sidebar navigation, search/filter functionality
  - Created `Bookmarks.tsx` page with header, search input, broken path filter, and SavedPathsList integration
  - Created `BookmarkDetail.tsx` page with full path visualization, validate/delete actions
  - Added routes `/bookmarks` and `/bookmarks/:id` to AppRoutes.tsx
  - Added Bookmark navigation item to both Expanded and Collapsed sidebar components
  - Added comprehensive translation keys for EN and FR

### File List
**New Files:**
- `src/services/kg/PathBookmarkService.ts` - Core bookmarking service
- `src/renderer/src/types/domain/savedPath.ts` - Domain types
- `src/renderer/src/hooks/domain/useSavedPaths.ts` - React hook
- `src/electron/handlers/migrated/bookmarkHandlers.ts` - IPC handlers
- `src/renderer/src/components/Bookmarks/index.ts` - Exports
- `src/renderer/src/components/Bookmarks/SavedPathItem.tsx` - Single path item display
- `src/renderer/src/components/Bookmarks/SavedPathsList.tsx` - List of saved paths
- `src/renderer/src/components/Bookmarks/BrokenPathIndicator.tsx` - Broken path UI
- `tests/unit/services/kg/PathBookmarkService.test.ts` - Service tests
- `tests/unit/hooks/useSavedPaths.test.ts` - Hook tests
- `tests/unit/components/Bookmarks/SavedPathItem.test.tsx` - Item component tests
- `tests/unit/components/Bookmarks/SavedPathsList.test.tsx` - List component tests
- `tests/unit/components/Bookmarks/BrokenPathIndicator.test.tsx` - Indicator tests

**Modified Files:**
- `src/types/kg/entity.types.ts` - Added SavedPath entity type
- `src/renderer/src/types/domain/index.ts` - Export savedPath types
- `src/utils/entityTextUtils.ts` - Added SavedPath searchable fields
- `src/electron/validation/schemas.ts` - Added bookmark validation schemas
- `src/electron/handlers/registerHandlers.ts` - Register bookmark handlers
- `src/main/preload.ts` - Added bookmarkAPI and channel prefix
- `src/renderer/src/types/window.d.ts` - Added BookmarkOperations types
- `src/renderer/src/hooks/domain/index.ts` - Export useSavedPaths
- `src/renderer/src/components/shared/ConnectionPath.tsx` - Added bookmark button
- `src/renderer/src/i18n/locales/en.json` - Added translation keys
- `src/renderer/src/i18n/locales/fr.json` - Added French translations
- `src/renderer/src/layout/AppRoutes.tsx` - Added /bookmarks and /bookmarks/:id routes
- `src/renderer/src/components/sidebar/Expanded.tsx` - Added Bookmarks nav item
- `src/renderer/src/components/sidebar/Collapsed.tsx` - Added Bookmarks nav item

**Task 6 New Files:**
- `src/renderer/src/pages/Bookmarks.tsx` - Bookmarks list page
- `src/renderer/src/pages/BookmarkDetail.tsx` - Single bookmark detail page
