# Story 3.7: View Relationship Chain Between Entities

Status: ready-for-dev

## Story

As a user,
I want to see the complete relationship chain between any two entities,
So that I can understand how they're connected and the nature of each link.

## Acceptance Criteria

1. **Given** I have found a connection path between two entities **When** I view the relationship chain **Then** I see each entity in the path displayed visually **And** each relationship is labeled with its type (works_at, knows, etc.)

2. **Given** I am viewing a relationship chain **When** I click on any entity in the chain **Then** I navigate to that entity's profile

3. **Given** multiple paths exist between two entities **When** I view connections **Then** I see the shortest path first with option to view alternate paths

## Tasks / Subtasks

- [ ] Task 1: Extend path finding for multiple paths (AC: #3)
  - [ ] 1.1 Modify findPath to return multiple paths
  - [ ] 1.2 Sort paths by length (shortest first)
  - [ ] 1.3 Limit to top 5 alternate paths

- [ ] Task 2: Create RelationshipChain component (AC: #1)
  - [ ] 2.1 Visual horizontal chain layout
  - [ ] 2.2 Display entity cards with avatars/icons
  - [ ] 2.3 Display relationship type labels between entities
  - [ ] 2.4 Animate chain on initial render

- [ ] Task 3: Create RelationshipLabel component (AC: #1)
  - [ ] 3.1 Style for different relationship types
  - [ ] 3.2 Show arrow direction
  - [ ] 3.3 Display relationship properties on hover

- [ ] Task 4: Implement entity navigation (AC: #2)
  - [ ] 4.1 Make entity cards clickable
  - [ ] 4.2 Navigate to contact or company profile
  - [ ] 4.3 Preserve chain view in history

- [ ] Task 5: Implement alternate paths UI (AC: #3)
  - [ ] 5.1 Show "X alternate paths found" indicator
  - [ ] 5.2 Add dropdown or tabs to switch paths
  - [ ] 5.3 Highlight differences between paths

- [ ] Task 6: Write tests
  - [ ] 6.1 Test chain visualization
  - [ ] 6.2 Test navigation behavior
  - [ ] 6.3 Test alternate path switching
  - [ ] 6.4 Test accessibility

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

### Debug Log References

### Completion Notes List

### File List
