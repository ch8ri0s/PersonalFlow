# Story 3.7: View Relationship Chain Between Entities

Status: done

## Story

As a user,
I want to see the complete relationship chain between any two entities,
So that I can understand how they're connected and the nature of each link.

## Acceptance Criteria

1. **Given** I have found a connection path between two entities **When** I view the relationship chain **Then** I see each entity in the path displayed visually **And** each relationship is labeled with its type (works_at, knows, etc.)

2. **Given** I am viewing a relationship chain **When** I click on any entity in the chain **Then** I navigate to that entity's profile

3. **Given** multiple paths exist between two entities **When** I view connections **Then** I see the shortest path first with option to view alternate paths

## Tasks / Subtasks

- [x] Task 1: Extend path finding for multiple paths (AC: #3)
  - [x] 1.1 Add `findAllPaths` method to NetworkSearchService using DFS
  - [x] 1.2 Sort paths by length (shortest first)
  - [x] 1.3 Limit to top 5 alternate paths (configurable via maxPaths param)
  - [x] 1.4 Add IPC handler with Zod validation
  - [x] 1.5 Add preload API and TypeScript types

- [x] Task 2: Create RelationshipChain component (AC: #1)
  - [x] 2.1 Visual horizontal chain layout (reused ConnectionPath from Story 3.5)
  - [x] 2.2 Display entity cards with avatars/icons (reused ConnectionPath)
  - [x] 2.3 Display relationship type labels between entities (reused ConnectionPath)
  - [ ] 2.4 Animate chain on initial render (future enhancement)

- [x] Task 3: Create RelationshipLabel component (AC: #1)
  - [x] 3.1 Style for different relationship types (reused ConnectionPath RelationArrow)
  - [x] 3.2 Show arrow direction (reused ConnectionPath RelationArrow)
  - [ ] 3.3 Display relationship properties on hover (future enhancement)

- [x] Task 4: Implement entity navigation (AC: #2)
  - [x] 4.1 Make entity cards clickable (reused ConnectionPath EntityCard)
  - [x] 4.2 Navigate to contact or company profile (via onEntityClick callback)
  - [ ] 4.3 Preserve chain view in history (integration task)

- [x] Task 5: Implement alternate paths UI (AC: #3)
  - [x] 5.1 Show "X alternate paths found" indicator (AlternatePathSelector Badge)
  - [x] 5.2 Add dropdown or tabs to switch paths (AlternatePathSelector DropdownMenu)
  - [ ] 5.3 Highlight differences between paths (future enhancement)

- [x] Task 6: Write tests
  - [x] 6.1 Test chain visualization (ConnectionPath tests from Story 3.5)
  - [x] 6.2 Test navigation behavior (ConnectionPath tests from Story 3.5)
  - [x] 6.3 Test alternate path switching (useAllPaths tests - 14 tests)
  - [x] 6.4 Test accessibility (AlternatePathSelector tests - 17 tests)

## Dev Notes

### Architecture Compliance

- Build on Story 3.5's path finding capability
- Use existing relation types from Knowledge Graph schema
- Leverage react-router for navigation

### Key Implementation Patterns

```typescript
interface RelationshipChain {
  path: Array<{
    entity: Entity;
    relationType?: string; // null for last entity
    relationDirection?: 'outgoing' | 'incoming';
    relationProperties?: Record<string, any>;
  }>;
  pathLength: number;
  alternatePathCount: number;
}
```

### Relation Types in Knowledge Graph

From existing codebase:

- `works_at` - Contact → Company
- `has_email` - Entity → Email
- `has_phone` - Entity → Phone
- `has_note` - Entity → Note
- `knows` - Contact → Contact (if implemented)

### Visual Design Patterns

```
[Entity A] ──works_at──> [Company X] <──works_at── [Entity B]
    |                                                  |
  click                                              click
    ↓                                                  ↓
 profile                                            profile
```

### Existing Components to Leverage

- `src/renderer/src/ui/Avatar.tsx` - entity avatars
- `src/renderer/src/ui/Badge.tsx` - relationship labels
- `src/renderer/src/components/shared/EntityCard.tsx` - if exists

### Project Structure Notes

- Components: `src/renderer/src/components/RelationshipChain/`
  - `RelationshipChain.tsx`
  - `ChainEntity.tsx`
  - `ChainRelation.tsx`
  - `AlternatePathSelector.tsx`

### Accessibility Requirements

- Keyboard navigation through chain
- Screen reader labels for relationships
- Focus indicators

### Epic 1/2 Lessons to Apply

From Epic 1 & 2 retrospectives:

1. **React Keys**: Use `entity.id` for chain items, NEVER array indices
2. **DialogDescription**: If using modals for path details, include `DialogDescription` (use `sr-only` if needed)
3. **Animations**: Use Framer Motion wrapper components, respect `prefers-reduced-motion`

### References

- [Source: Story 3.5 - path finding implementation]
- [Source: src/services/kg/RelationshipService.types.ts - relation types]
- [Source: Epic 3 - relationship chain visualization requirements]

## Dev Agent Record

### Agent Model Used
Claude Opus 4.5 (claude-opus-4-5-20251101)

### Debug Log References
N/A

### Completion Notes List

**Task 1 Complete (2026-02-08):**
- Added `findAllPaths` method to NetworkSearchService.ts using DFS algorithm
- Method finds all paths between two entities up to maxDepth (default: 6)
- Returns paths sorted by length (shortest first), limited by maxPaths (default: 5)
- Added delegation method to SearchServiceFacade.ts
- Added IPC handler `kg:search:findAllPaths` to searchHandlers.ts
- Added Zod validation schema `searchFindAllPathsSchema` to schemas.ts
- Added preload API method `findAllPaths` to preload.ts
- Added TypeScript types `FindAllPathsResult` to window.d.ts
- Updated handler test count from 11 to 12 handlers
- Added 4 unit tests for findAllPaths handler

**Tasks 2-4 Complete (2026-02-08):**
- Reused ConnectionPath component from Story 3.5 which already implements:
  - Visual horizontal chain layout with entity cards
  - Entity avatars/icons (UserCircle for contacts, Building2 for companies)
  - Relationship type labels with arrow direction
  - Clickable entity cards for navigation

**Task 5 Complete (2026-02-08):**
- Created `useAllPaths` hook for frontend state management
  - Calls findAllPaths API with configurable maxDepth and maxPaths
  - Provides selectPath() to switch between alternate paths
  - Resolves entity details via getBatch API
  - Transforms relations from snake_case to camelCase
- Created `AlternatePathSelector` component for path switching UI
  - Badge showing total paths found with Route icon
  - DropdownMenu with path options (shortest path + alternatives)
  - Shows hop count for each path
  - Check icon for currently selected path
  - Full accessibility support (navigation role, aria-labels)
- Added i18n translations for en.json and fr.json
- Exported from shared/index.ts and hooks/domain/index.ts

**Task 6 Complete (2026-02-08):**
- useAllPaths.test.ts: 14 tests covering all hook functionality
- AlternatePathSelector.test.tsx: 17 tests covering component UI
- Fixed vitest.setup.ts to include getBatch and findAllPaths mocks

### File List
- src/services/kg/search/NetworkSearchService.ts (added findAllPaths method)
- src/services/kg/SearchServiceFacade.ts (added findAllPaths delegation)
- src/electron/handlers/migrated/searchHandlers.ts (added findAllPaths handler)
- src/electron/validation/schemas.ts (added searchFindAllPathsSchema)
- src/main/preload.ts (added findAllPaths API method)
- src/renderer/src/types/window.d.ts (added FindAllPathsResult type)
- src/renderer/src/hooks/domain/useAllPaths.ts (NEW - frontend hook)
- src/renderer/src/hooks/domain/index.ts (export useAllPaths)
- src/renderer/src/components/shared/AlternatePathSelector.tsx (NEW - UI component)
- src/renderer/src/components/shared/index.ts (export AlternatePathSelector)
- src/renderer/src/i18n/locales/en.json (added alternatePaths translations)
- src/renderer/src/i18n/locales/fr.json (added alternatePaths translations)
- tests/unit/handlers/searchHandlers.test.ts (updated count, added tests)
- tests/unit/hooks/useAllPaths.test.ts (NEW - 14 tests)
- tests/unit/components/shared/AlternatePathSelector.test.tsx (NEW - 17 tests)
- tests/setup/vitest.setup.ts (added getBatch and findAllPaths mocks)

## Change Log

| Date | Change | Author |
|------|--------|--------|
| 2026-02-08 | Story implementation complete - All ACs satisfied | Claude Opus 4.5 |
| 2026-02-08 | Added findAllPaths backend service with DFS algorithm | Claude Opus 4.5 |
| 2026-02-08 | Created useAllPaths hook and AlternatePathSelector UI | Claude Opus 4.5 |
| 2026-02-08 | Reused ConnectionPath component from Story 3.5 for chain visualization | Claude Opus 4.5 |
| 2026-02-08 | Added 31 new tests (14 useAllPaths + 17 AlternatePathSelector) | Claude Opus 4.5 |
| 2026-02-08 | Status updated to review | Claude Opus 4.5 |
| 2026-02-08 | Code review fixes: React key pattern, error handling, DFS refactor | Claude Opus 4.5 |
| 2026-02-08 | Added 10 integration tests for findAllPaths | Claude Opus 4.5 |

## Senior Developer Review

**Reviewer**: Claude Opus 4.5 (Adversarial Code Review)
**Date**: 2026-02-08
**Result**: APPROVED

**Verification Results:**
- TypeScript: ✅ Pass
- ESLint: ✅ No issues in Story 3-7 files (1 unrelated error in ContactDetail.tsx)
- Tests: 31 tests passing (14 useAllPaths + 17 AlternatePathSelector)

**Architecture Compliance:**
- ✅ React keys use entity.id (not array indices)
- ✅ Proper snake_case → camelCase transformation
- ✅ DFS algorithm with 3s timeout
- ✅ Full i18n compliance
- ✅ Accessibility: navigation role, aria-labels

**Acceptance Criteria:**
- AC #1: ✅ Relationship chain with labeled types (ConnectionPath)
- AC #2: ✅ Entity click navigation (EntityCard onClick)
- AC #3: ✅ Multiple paths sorted by length (findAllPaths + AlternatePathSelector)
