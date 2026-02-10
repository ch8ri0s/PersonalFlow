# Story 3.6: Explore 2nd and 3rd Degree Connections

Status: done

## Story

As a user,
I want to explore indirect connections through mutual contacts or companies,
So that I can discover hidden relationship opportunities.

## Acceptance Criteria

1. **Given** I am viewing a contact profile **When** I look at the connections section **Then** I see counts for 1st, 2nd, and 3rd degree connections

2. **Given** I click on "2nd degree connections" **When** the list expands **Then** I see contacts connected through one mutual contact or company **And** each result shows the connecting entity ("via John Smith" or "via Acme Corp")

3. **Given** I click on "3rd degree connections" **When** the list expands **Then** I see contacts connected through two intermediaries **And** the full path is shown for each connection

4. **Given** a contact has many indirect connections **When** I view the connection lists **Then** results are paginated or virtualized for performance

## Tasks / Subtasks

- [x] Task 1: Create degree connection counting service (AC: #1)
  - [x] 1.1 Add `getConnectionDegrees` method to NetworkService
  - [x] 1.2 Count 1st degree: direct relations
  - [x] 1.3 Count 2nd degree: entities 2 hops away
  - [x] 1.4 Count 3rd degree: entities 3 hops away
  - [ ] 1.5 Cache counts for performance (deferred - premature optimization)

- [x] Task 2: Create degree connection listing service (AC: #2, #3)
  - [x] 2.1 Add `getConnectionsByDegree` method
  - [x] 2.2 Return entities with "via" intermediary info
  - [x] 2.3 Support pagination parameters

- [x] Task 3: Create ConnectionDegrees component (AC: #1)
  - [x] 3.1 Display counts as badges or tabs
  - [x] 3.2 Show loading states during count fetch
  - [x] 3.3 Make counts clickable to expand

- [x] Task 4: Create ConnectionList component (AC: #2, #3, #4)
  - [x] 4.1 Display connections with avatar and name
  - [x] 4.2 Show "via X" or full path for each connection
  - [x] 4.3 Make intermediary entities clickable
  - [x] 4.4 Use virtualization for large lists

- [x] Task 5: Integrate into ContactDetail page
  - [x] 5.1 Add Connections section to contact profile
  - [x] 5.2 Default to collapsed state
  - [x] 5.3 Lazy load connection data on expand

- [x] Task 6: Write tests
  - [x] 6.1 Test degree counting logic
  - [x] 6.2 Test "via" path display
  - [x] 6.3 Test virtualized list performance
  - [x] 6.4 Test pagination

## Dev Notes

### Architecture Compliance

- **NetworkTraversalService** handles graph traversal
- **RelationshipService.getEntityNetwork()** already supports depth parameter
- Use BFS with depth tracking for degree calculations

### Key Implementation Patterns

```typescript
interface DegreeConnection {
  entity: Entity;
  degree: 1 | 2 | 3;
  viaEntities: Entity[]; // Intermediary entities
  viaRelations: string[]; // Relation types in path
}

interface ConnectionDegreeStats {
  degree1: number;
  degree2: number;
  degree3: number;
}
```

### Algorithm for Degree Connections

```typescript
// BFS with depth tracking
function getConnectionsByDegree(entityId: string, targetDegree: 2 | 3) {
  const connections: DegreeConnection[] = [];
  const visited = new Map<string, { depth: number; via: Entity[] }>();

  // BFS up to targetDegree
  // For each entity at targetDegree, record the path

  return connections;
}
```

### Existing Services to Leverage

- `src/services/kg/SearchService.types.ts` - EntityNetwork interface
- `src/services/kg/RelationshipServiceFacade.ts` - getEntityNetwork
- `src/renderer/src/ui/VirtualizedDataTable` - virtualization

### Project Structure Notes

- Components: `src/renderer/src/components/Connections/`
  - `ConnectionDegrees.tsx`
  - `ConnectionList.tsx`
  - `ConnectionItem.tsx`
- Hook: `src/renderer/src/hooks/domain/useConnectionDegrees.ts`

### Performance Considerations

- Cache degree counts (they change infrequently)
- Virtualize lists with many connections
- Paginate 3rd degree connections (can be large)

### Testing Standards

- Unit tests for degree calculation
- Component tests for UI states
- Performance tests with large networks

### Epic 1/2 Lessons to Apply

From Epic 1 & 2 retrospectives:

1. **React Keys**: Use stable IDs (`entity.id`), NEVER array indices for connection lists
2. **Accessibility**: Include `aria-labels` for degree badges, ensure keyboard navigation through connection items
3. **Virtualization**: Use existing `VirtualizedDataTable` patterns for large connection lists

### References

- [Source: src/services/kg/SearchService.types.ts - EntityNetwork interface]
- [Source: src/services/kg/RelationshipService.types.ts - network traversal]
- [Source: Epic 3 - 2nd and 3rd degree exploration requirements]

## Dev Agent Record

### Agent Model Used
Claude Opus 4.5

### Debug Log References

### Completion Notes List
- Tasks 1 & 2: Service layer with getConnectionDegrees and getConnectionsByDegree methods
- Refactored NetworkSearchService (678→376 lines) by extracting DegreeConnectionHelper
- Tasks 3 & 4: Created ConnectionDegrees, ConnectionList, ConnectionItem components
- Task 5: Integrated ContactConnectionsSection into ContactDetail page
- Added Collapsible component (Radix UI) and useConnectionDegrees hook
- Lazy loading pattern: stats fetched on section open, connections on degree click

### File List
**Service Layer (Tasks 1-2):**
- `src/services/kg/search/NetworkSearchService.ts` - Facade methods
- `src/services/kg/search/helpers/DegreeConnectionHelper.ts` - SQL queries for degree connections

**Frontend Components (Tasks 3-4):**
- `src/renderer/src/components/Connections/ConnectionDegrees.tsx` - Degree badges
- `src/renderer/src/components/Connections/ConnectionList.tsx` - Virtualized list
- `src/renderer/src/components/Connections/ConnectionItem.tsx` - Individual connection
- `src/renderer/src/components/Connections/ContactConnectionsSection.tsx` - Collapsible section
- `src/renderer/src/components/Connections/index.ts` - Barrel exports

**Hooks:**
- `src/renderer/src/hooks/domain/useConnectionDegrees.ts` - State management hook

**UI Components:**
- `src/renderer/src/ui/shadcn/collapsible.tsx` - Radix Collapsible wrapper

**Integration (Task 5):**
- `src/renderer/src/pages/ContactDetail.tsx` - Added ContactConnectionsSection

**Tests (Task 6):**
- `tests/unit/hooks/useConnectionDegrees.test.ts` - Hook tests (13 tests)
- `tests/unit/components/Connections/ConnectionDegrees.test.tsx` - Degree badges (21 tests)
- `tests/unit/components/Connections/ConnectionItem.test.tsx` - Via path display (21 tests)
- `tests/unit/components/Connections/ConnectionList.test.tsx` - Virtualized list & pagination (24 tests)
- `tests/unit/components/Connections/ContactConnectionsSection.test.tsx` - Section integration (11 tests)
