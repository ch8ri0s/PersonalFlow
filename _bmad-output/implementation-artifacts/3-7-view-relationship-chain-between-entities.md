# Story 3.7: View Relationship Chain Between Entities

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want to see the complete relationship chain between any two entities,
So that I can understand how they're connected and the nature of each link.

## Acceptance Criteria

1. **Given** I have found a connection path between two entities **When** I view the relationship chain **Then** I see each entity in the path displayed visually **And** each relationship is labeled with its type (works_at, knows, etc.)

2. **Given** I am viewing a relationship chain **When** I click on any entity in the chain **Then** I navigate to that entity's profile

3. **Given** multiple paths exist between two entities **When** I view connections **Then** I see the shortest path first with option to view alternate paths

## Tasks / Subtasks

- [ ] Task 1: Enhance findPath to return multiple paths (AC: #3)
  - [ ] 1.1: Add `maxPaths` parameter to findPath
  - [ ] 1.2: Modify BFS to continue after first path found
  - [ ] 1.3: Return paths sorted by length (shortest first)
  - [ ] 1.4: Limit to reasonable max (e.g., 5 alternate paths)

- [ ] Task 2: Create RelationshipChainView component (AC: #1)
  - [ ] 2.1: Design horizontal chain layout with nodes and edges
  - [ ] 2.2: Display entity avatar, name, type for each node
  - [ ] 2.3: Display relationship type label on each edge
  - [ ] 2.4: Add visual connectors (arrows or lines)
  - [ ] 2.5: Support responsive layout for long chains

- [ ] Task 3: Add entity navigation from chain (AC: #2)
  - [ ] 3.1: Make each entity node clickable
  - [ ] 3.2: Navigate to appropriate profile (contact/company)
  - [ ] 3.3: Add hover state showing "Click to view"
  - [ ] 3.4: Support keyboard navigation through chain

- [ ] Task 4: Implement alternate paths UI (AC: #3)
  - [ ] 4.1: Add "More paths" section below primary chain
  - [ ] 4.2: Show path count badge ("1 of 3 paths")
  - [ ] 4.3: Allow switching between alternate paths
  - [ ] 4.4: Highlight differences between paths

- [ ] Task 5: Relationship type formatting
  - [ ] 5.1: Create relation type display name mapping
  - [ ] 5.2: Add icons for common relation types
  - [ ] 5.3: Handle custom/unknown relation types
  - [ ] 5.4: Add tooltip with relation details

- [ ] Task 6: Integration with Story 3.5
  - [ ] 6.1: Display chain in FindConnectionModal result
  - [ ] 6.2: Add "View full chain" action
  - [ ] 6.3: Support chain in CommandPalette results

## Dev Notes

### DO NOT REINVENT - These Already Exist

| What               | Location                                         | Use Instead Of         |
| ------------------ | ------------------------------------------------ | ---------------------- |
| findPath           | `src/services/kg/search/NetworkSearchService.ts` | New path algorithm     |
| ConnectionPathView | Story 3.5 component                              | Separate visualization |
| Avatar             | `src/renderer/src/components/ui/Avatar.tsx`      | Custom avatar          |
| Badge              | `src/renderer/src/components/ui/badge.tsx`       | Custom badge           |

### CRITICAL: Architecture Understanding

**Building on Story 3.5:**

Story 3.5 implements basic path finding and visualization. This story enhances:

1. Multiple path support
2. Rich relationship type display
3. Alternate path navigation

**Existing Path Result:**

```typescript
interface FindPathResult {
  path: string[]; // entity IDs
  relations: Relation[]; // relation objects
  found: boolean;
}
```

### Enhanced Path Finding

```typescript
interface EnhancedPathResult {
  paths: RelationshipChain[];
  totalPathsFound: number;
  shortestLength: number;
}

interface RelationshipChain {
  nodes: ChainNode[];
  edges: ChainEdge[];
  length: number;
  isShortestPath: boolean;
}

interface ChainNode {
  entity: Entity;
  position: number; // 0-indexed position in chain
}

interface ChainEdge {
  fromEntityId: string;
  toEntityId: string;
  relationType: string;
  relationProperties: Record<string, any>;
  direction: 'outgoing' | 'incoming';
}
```

### Multi-Path BFS Algorithm

```typescript
async findAllPaths(
  fromId: string,
  toId: string,
  maxDepth: number = 6,
  maxPaths: number = 5
): Promise<EnhancedPathResult> {
  const results: RelationshipChain[] = [];
  const visited = new Set<string>();
  const queue: { id: string; path: ChainNode[]; edges: ChainEdge[] }[] = [
    { id: fromId, path: [await this.getNode(fromId, 0)], edges: [] }
  ];

  let shortestLength = Infinity;

  while (queue.length > 0 && results.length < maxPaths) {
    const { id, path, edges } = queue.shift()!;

    // Don't explore paths longer than shortest + 2
    if (path.length > shortestLength + 2) continue;

    if (id === toId) {
      const chain: RelationshipChain = {
        nodes: path,
        edges,
        length: path.length - 1,
        isShortestPath: path.length - 1 <= shortestLength,
      };
      results.push(chain);
      shortestLength = Math.min(shortestLength, chain.length);
      continue;
    }

    if (path.length > maxDepth) continue;

    // Temporary visited for this path to allow alternate routes
    const pathVisited = new Set(path.map(n => n.entity.id));

    const connections = await this.getConnections(id);
    for (const conn of connections) {
      const nextId = conn.from_entity_id === id ? conn.to_entity_id : conn.from_entity_id;

      if (!pathVisited.has(nextId)) {
        queue.push({
          id: nextId,
          path: [...path, await this.getNode(nextId, path.length)],
          edges: [...edges, {
            fromEntityId: id,
            toEntityId: nextId,
            relationType: conn.relation_type,
            relationProperties: conn.properties,
            direction: conn.from_entity_id === id ? 'outgoing' : 'incoming',
          }],
        });
      }
    }
  }

  return {
    paths: results.sort((a, b) => a.length - b.length),
    totalPathsFound: results.length,
    shortestLength,
  };
}
```

### Relationship Chain View Component

```tsx
// src/renderer/src/components/RelationshipChainView.tsx
interface RelationshipChainViewProps {
  chain: RelationshipChain;
  onEntityClick: (entityId: string) => void;
}

export function RelationshipChainView({
  chain,
  onEntityClick,
}: RelationshipChainViewProps) {
  return (
    <div className="relative flex items-center justify-center p-6 overflow-x-auto">
      <div className="flex items-center gap-0">
        {chain.nodes.map((node, index) => {
          const edge = chain.edges[index]; // edge after this node

          return (
            <React.Fragment key={node.entity.id}>
              {/* Entity Node */}
              <ChainEntityNode
                entity={node.entity}
                onClick={() => onEntityClick(node.entity.id)}
                isFirst={index === 0}
                isLast={index === chain.nodes.length - 1}
              />

              {/* Relationship Edge */}
              {edge && (
                <ChainRelationshipEdge
                  relation={edge}
                  isLast={index === chain.nodes.length - 2}
                />
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}
```

**ChainEntityNode:**

```tsx
interface ChainEntityNodeProps {
  entity: Entity;
  onClick: () => void;
  isFirst: boolean;
  isLast: boolean;
}

function ChainEntityNode({
  entity,
  onClick,
  isFirst,
  isLast,
}: ChainEntityNodeProps) {
  const isContact = entity.entity_type === 'Contact';

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          onClick={onClick}
          className={cn(
            'flex flex-col items-center p-4 rounded-xl border-2 transition-all',
            'hover:border-primary hover:shadow-lg hover:scale-105',
            isFirst && 'border-green-500 bg-green-50',
            isLast && 'border-blue-500 bg-blue-50',
            !isFirst && !isLast && 'border-gray-200 bg-white'
          )}
        >
          <Avatar
            src={entity.properties.avatar}
            fallback={getInitials(entity)}
            size="lg"
            className="ring-2 ring-offset-2 ring-primary/20"
          />
          <span className="mt-2 font-medium text-sm max-w-[100px] truncate">
            {getEntityName(entity)}
          </span>
          <Badge variant="outline" className="mt-1 text-xs">
            {isContact ? (
              <User className="h-3 w-3 mr-1" />
            ) : (
              <Building className="h-3 w-3 mr-1" />
            )}
            {entity.entity_type}
          </Badge>
        </button>
      </TooltipTrigger>
      <TooltipContent>
        Click to view {entity.entity_type.toLowerCase()} profile
      </TooltipContent>
    </Tooltip>
  );
}
```

**ChainRelationshipEdge:**

```tsx
interface ChainRelationshipEdgeProps {
  relation: ChainEdge;
}

function ChainRelationshipEdge({ relation }: ChainRelationshipEdgeProps) {
  return (
    <div className="flex flex-col items-center mx-2">
      {/* Arrow line */}
      <div className="flex items-center">
        <div className="w-8 h-0.5 bg-gray-300" />
        <ArrowRight className="h-4 w-4 text-gray-400 -ml-1" />
      </div>

      {/* Relation type badge */}
      <Badge variant="secondary" className="mt-1 text-xs whitespace-nowrap">
        {getRelationIcon(relation.relationType)}
        {formatRelationType(relation.relationType)}
      </Badge>
    </div>
  );
}
```

### Relation Type Display

```typescript
// src/renderer/src/utils/relationTypes.ts
const RELATION_DISPLAY: Record<string, { label: string; icon: React.ComponentType }> = {
  works_at: { label: 'works at', icon: Briefcase },
  worked_at: { label: 'worked at', icon: History },
  knows: { label: 'knows', icon: Users },
  reports_to: { label: 'reports to', icon: UserCheck },
  manages: { label: 'manages', icon: UserCog },
  invested_in: { label: 'invested in', icon: TrendingUp },
  founded: { label: 'founded', icon: Lightbulb },
  has_email: { label: 'email', icon: Mail },
  has_phone: { label: 'phone', icon: Phone },
};

export function formatRelationType(type: string): string {
  return RELATION_DISPLAY[type]?.label || type.replace(/_/g, ' ');
}

export function getRelationIcon(type: string): React.ReactNode {
  const Icon = RELATION_DISPLAY[type]?.icon || Link2;
  return <Icon className="h-3 w-3 mr-1" />;
}
```

### Alternate Paths UI

```tsx
// src/renderer/src/components/AlternatePathsView.tsx
interface AlternatePathsViewProps {
  paths: RelationshipChain[];
  selectedIndex: number;
  onPathSelect: (index: number) => void;
  onEntityClick: (entityId: string) => void;
}

export function AlternatePathsView({
  paths,
  selectedIndex,
  onPathSelect,
  onEntityClick,
}: AlternatePathsViewProps) {
  const selectedPath = paths[selectedIndex];

  return (
    <div className="space-y-4">
      {/* Path selector */}
      {paths.length > 1 && (
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">
            Path {selectedIndex + 1} of {paths.length}
            {selectedPath.isShortestPath && (
              <Badge className="ml-2" variant="secondary">
                Shortest
              </Badge>
            )}
          </span>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={selectedIndex === 0}
              onClick={() => onPathSelect(selectedIndex - 1)}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={selectedIndex === paths.length - 1}
              onClick={() => onPathSelect(selectedIndex + 1)}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Chain visualization */}
      <RelationshipChainView
        chain={selectedPath}
        onEntityClick={onEntityClick}
      />

      {/* Path summary */}
      <div className="text-center text-sm text-muted-foreground">
        {selectedPath.length} degree{selectedPath.length !== 1 && 's'} of
        separation
      </div>
    </div>
  );
}
```

### Architecture Compliance

**Naming Conventions:**

- Backend: `relation_type`, `from_entity_id`, `to_entity_id`
- Frontend: `relationType`, `fromEntityId`, `toEntityId`

### Files to Create

```
src/renderer/src/components/RelationshipChain/
├── RelationshipChainView.tsx
├── ChainEntityNode.tsx
├── ChainRelationshipEdge.tsx
├── AlternatePathsView.tsx
└── index.ts

src/renderer/src/utils/relationTypes.ts
tests/unit/components/RelationshipChain/
tests/unit/services/search/NetworkSearchService.allPaths.test.ts
```

### Files to Modify

```
src/services/kg/search/NetworkSearchService.ts     # Add findAllPaths
src/electron/handlers/migrated/searchHandlers.ts   # Enhance findPath handler
src/renderer/src/components/FindConnectionModal.tsx  # Use new chain view
```

### Testing Requirements

**Required Tests:**

1. findAllPaths returns multiple paths when they exist
2. Shortest path is marked correctly
3. Paths are sorted by length
4. Entity nodes are clickable and navigate
5. Relationship types are formatted correctly
6. Alternate path navigation works
7. Icons display for known relation types
8. Unknown relation types handled gracefully

### API Contract

**Request:**

```typescript
interface FindAllPathsRequest {
  fromEntityId: string;
  toEntityId: string;
  maxDepth?: number;
  maxPaths?: number;
}
```

**Response:**

```typescript
interface FindAllPathsResponse {
  paths: RelationshipChain[];
  totalPathsFound: number;
  shortestLength: number;
  queryTime: number;
}
```

### Dependencies

- **Story 3.5:** Basic path finding (builds on this)
- **Story 1.6:** Link contact to company (relationships exist)

### Pre-mortem Risk Analysis

| Risk                       | Severity | Mitigation                           |
| -------------------------- | -------- | ------------------------------------ |
| Too many paths slow query  | High     | Limit maxPaths, early termination    |
| Complex chains overflow UI | Medium   | Horizontal scroll, responsive design |
| Unknown relation types     | Low      | Graceful fallback formatting         |
| Path comparison complexity | Low      | Use entity ID sets for comparison    |

### Edge Cases to Handle

1. **Single entity path (same source/dest)** → Show "Same entity" message
2. **No paths found** → Show "No connection within X degrees"
3. **Only one path exists** → Hide path selector
4. **Very long chain (>6)** → Compact layout or scrolling
5. **Relation with no type** → Show generic "connected to"

### References

- [Source: src/services/kg/search/NetworkSearchService.ts] - findPath
- [Source: _bmad-output/planning-artifacts/epics.md#Story 3.7] - Requirements
- [FR22] - View relationship chain between entities
- [FR23] - Graph traversal results with paths

## Dev Agent Record

### Agent Model Used

{{agent_model_name_version}}

### Debug Log References

### Completion Notes List

### File List
