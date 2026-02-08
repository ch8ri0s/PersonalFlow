# Story 3.6: Explore 2nd and 3rd Degree Connections

Status: ready-for-dev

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

- [ ] Task 1: Create degree connection counting service (AC: #1)
  - [ ] 1.1 Add `getConnectionDegrees` method to NetworkService
  - [ ] 1.2 Count 1st degree: direct relations
  - [ ] 1.3 Count 2nd degree: entities 2 hops away
  - [ ] 1.4 Count 3rd degree: entities 3 hops away
  - [ ] 1.5 Cache counts for performance

- [ ] Task 2: Create degree connection listing service (AC: #2, #3)
  - [ ] 2.1 Add `getConnectionsByDegree` method
  - [ ] 2.2 Return entities with "via" intermediary info
  - [ ] 2.3 Support pagination parameters

- [ ] Task 3: Create ConnectionDegrees component (AC: #1)
  - [ ] 3.1 Display counts as badges or tabs
  - [ ] 3.2 Show loading states during count fetch
  - [ ] 3.3 Make counts clickable to expand

- [ ] Task 4: Create ConnectionList component (AC: #2, #3, #4)
  - [ ] 4.1 Display connections with avatar and name
  - [ ] 4.2 Show "via X" or full path for each connection
  - [ ] 4.3 Make intermediary entities clickable
  - [ ] 4.4 Use virtualization for large lists

- [ ] Task 5: Integrate into ContactDetail page
  - [ ] 5.1 Add Connections section to contact profile
  - [ ] 5.2 Default to collapsed state
  - [ ] 5.3 Lazy load connection data on expand

- [ ] Task 6: Write tests
  - [ ] 6.1 Test degree counting logic
  - [ ] 6.2 Test "via" path display
  - [ ] 6.3 Test virtualized list performance
  - [ ] 6.4 Test pagination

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

### Debug Log References

### Completion Notes List

### File List
