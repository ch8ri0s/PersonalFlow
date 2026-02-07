# Story 3.5: Traverse Knowledge Graph for Connections

Status: ready-for-dev

## Story

As a user,
I want to discover how two entities are connected in the graph,
So that I can find introduction paths and understand relationships.

## Acceptance Criteria

1. **Given** I select two entities (contacts or companies) **When** I request to find connections between them **Then** the system traverses the Knowledge Graph to find paths **And** traversal completes within 3 seconds for up to 10,000 entities

2. **Given** a connection path exists between two entities **When** the traversal completes **Then** I see the shortest path with each relationship type labeled **And** intermediate entities are displayed as clickable links

3. **Given** no connection path exists within 3 degrees **When** the traversal completes **Then** I see "No direct connection found within 3 degrees"

## Tasks / Subtasks

- [ ] Task 1: Implement path finding service method (AC: #1, #2, #3)
  - [ ] 1.1 Extend SearchService or RelationshipService with `findPath` method
  - [ ] 1.2 Implement BFS algorithm for shortest path
  - [ ] 1.3 Limit traversal to 3 degrees (max depth)
  - [ ] 1.4 Return path with entities and relationship types

- [ ] Task 2: Create IPC handler for path finding (AC: #1)
  - [ ] 2.1 Add `search:findPath` or `relation:findPath` IPC channel
  - [ ] 2.2 Accept fromId, toId, maxDepth parameters
  - [ ] 2.3 Return path array with entity and relation details

- [ ] Task 3: Create frontend connection finder UI (AC: #1, #2)
  - [ ] 3.1 Create `ConnectionFinder` component
  - [ ] 3.2 Add entity selection (source and target)
  - [ ] 3.3 Display loading state during traversal
  - [ ] 3.4 Render path visualization

- [ ] Task 4: Create path visualization component (AC: #2)
  - [ ] 4.1 Create `ConnectionPath` component
  - [ ] 4.2 Display entities as cards with avatars
  - [ ] 4.3 Display relationship types as labeled arrows
  - [ ] 4.4 Make entities clickable to navigate

- [ ] Task 5: Handle no path found (AC: #3)
  - [ ] 5.1 Display "No direct connection found within 3 degrees"
  - [ ] 5.2 Suggest increasing depth or checking entity names
  - [ ] 5.3 Offer to create a relationship

- [ ] Task 6: Performance optimization (AC: #1)
  - [ ] 6.1 Add timeout for 3-second limit
  - [ ] 6.2 Use indexed queries for relation traversal
  - [ ] 6.3 Cache frequently accessed paths

- [ ] Task 7: Write tests
  - [ ] 7.1 Test BFS path finding algorithm
  - [ ] 7.2 Test various path lengths
  - [ ] 7.3 Test no-path scenario
  - [ ] 7.4 Performance test with large dataset

## Dev Notes

### Architecture Compliance

- **SearchService.findPath()** exists in types but may need implementation
- **RelationshipService** has network traversal capabilities
- **3 Tables**: entities, relations, observations - use relations for traversal

### Key Implementation Patterns

```typescript
// Path finding interface from SearchService.types.ts
findPath(
  fromId: string,
  toId: string,
  maxDepth?: number
): Promise<ServiceResult<string[]>>;

// Enhanced return type for UI
interface ConnectionPath {
  entities: Entity[];
  relations: {
    from: string;
    to: string;
    type: string;
    properties?: Record<string, any>;
  }[];
  pathLength: number;
}
```

### BFS Algorithm

```typescript
function findShortestPath(fromId: string, toId: string, maxDepth: number = 3) {
  const queue: Array<{ entityId: string; path: string[] }> = [
    { entityId: fromId, path: [fromId] },
  ];
  const visited = new Set<string>();

  while (queue.length > 0) {
    const { entityId, path } = queue.shift()!;
    if (path.length > maxDepth + 1) continue;
    if (entityId === toId) return path;
    if (visited.has(entityId)) continue;
    visited.add(entityId);

    const neighbors = await getRelatedEntities(entityId);
    for (const neighbor of neighbors) {
      queue.push({ entityId: neighbor.id, path: [...path, neighbor.id] });
    }
  }
  return null;
}
```

### Existing Services to Leverage

- `src/services/kg/SearchServiceFacade.ts` - findPath method
- `src/services/kg/RelationshipServiceFacade.ts` - relation traversal
- `src/services/kg/specialized/NetworkTraversalService.ts` - if exists

### Project Structure Notes

- Component: `src/renderer/src/components/ConnectionFinder/`
- Hook: `src/renderer/src/hooks/domain/useConnectionPath.ts`

### Testing Standards

- Unit tests for BFS algorithm
- Integration tests with real graph data
- Performance benchmarks

### References

- [Source: src/services/kg/SearchService.types.ts - findPath interface]
- [Source: CLAUDE.md - 3 core tables: entities, relations, observations]
- [Source: Epic 3 - graph traversal requirements]

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List
