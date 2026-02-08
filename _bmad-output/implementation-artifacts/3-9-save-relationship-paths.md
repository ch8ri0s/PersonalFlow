# Story 3.9: Save Relationship Paths

Status: ready-for-dev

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

- [ ] Task 1: Design saved paths data model (AC: #1, #2)
  - [ ] 1.1 Create SavedPath entity type in Knowledge Graph
  - [ ] 1.2 Store path as JSON array of entity IDs
  - [ ] 1.3 Store metadata: name, date saved, notes
  - [ ] 1.4 Link to endpoint entities via relations

- [ ] Task 2: Create path bookmarking service (AC: #1, #4)
  - [ ] 2.1 Add `savePath` method to service
  - [ ] 2.2 Add `getSavedPaths` method
  - [ ] 2.3 Add `deleteSavedPath` method
  - [ ] 2.4 Add `validatePath` method for broken path detection

- [ ] Task 3: Create IPC handlers (AC: #1, #2, #4)
  - [ ] 3.1 Add `bookmark:savePath` IPC channel
  - [ ] 3.2 Add `bookmark:getPaths` IPC channel
  - [ ] 3.3 Add `bookmark:deletePath` IPC channel
  - [ ] 3.4 Add `bookmark:validatePath` IPC channel

- [ ] Task 4: Add save button to RelationshipChain (AC: #1)
  - [ ] 4.1 Add bookmark icon button to chain view
  - [ ] 4.2 Show save confirmation toast
  - [ ] 4.3 Allow optional name for saved path
  - [ ] 4.4 Disable save if path already bookmarked

- [ ] Task 5: Create SavedPathsList component (AC: #2, #3)
  - [ ] 5.1 Create `SavedPathsList.tsx` component
  - [ ] 5.2 Display endpoint entities with avatars
  - [ ] 5.3 Show date saved and path length
  - [ ] 5.4 Make items clickable to view full chain

- [ ] Task 6: Create BookmarksPage or section (AC: #2)
  - [ ] 6.1 Add bookmarks page/route or dashboard section
  - [ ] 6.2 Display saved paths list
  - [ ] 6.3 Add search/filter for saved paths

- [ ] Task 7: Implement broken path handling (AC: #4)
  - [ ] 7.1 Validate paths on display (check entity existence)
  - [ ] 7.2 Mark broken paths visually
  - [ ] 7.3 Show "Remove broken path" action
  - [ ] 7.4 Optionally auto-clean broken paths

- [ ] Task 8: Write tests
  - [ ] 8.1 Test path saving service
  - [ ] 8.2 Test path validation logic
  - [ ] 8.3 Test broken path detection
  - [ ] 8.4 Test UI components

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

### Debug Log References

### Completion Notes List

### File List
