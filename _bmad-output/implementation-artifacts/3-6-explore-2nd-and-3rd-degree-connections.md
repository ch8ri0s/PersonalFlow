# Story 3.6: Explore 2nd and 3rd Degree Connections

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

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

- [ ] Task 1: Enhance NetworkSearchService with degree-based queries (AC: #1)
  - [ ] 1.1: Create `getConnectionsByDegree(entityId, degree)` method
  - [ ] 1.2: Optimize query for 1st degree (direct relations)
  - [ ] 1.3: Optimize query for 2nd degree (one hop)
  - [ ] 1.4: Optimize query for 3rd degree (two hops)
  - [ ] 1.5: Return counts without full entity fetch for initial display

- [ ] Task 2: Create ConnectionDegreeSummary component (AC: #1)
  - [ ] 2.1: Display tabs or chips for 1st, 2nd, 3rd degree
  - [ ] 2.2: Show count badge on each degree
  - [ ] 2.3: Support loading state for async counts
  - [ ] 2.4: Highlight active degree selection

- [ ] Task 3: Build connection list with intermediaries (AC: #2, #3)
  - [ ] 3.1: Create ConnectionListItem component
  - [ ] 3.2: Show connected entity with avatar/name
  - [ ] 3.3: Show "via [Entity Name]" for 2nd degree
  - [ ] 3.4: Show full path for 3rd degree
  - [ ] 3.5: Make all entities in path clickable

- [ ] Task 4: Implement virtualized list for large datasets (AC: #4)
  - [ ] 4.1: Use TanStack Virtual for list virtualization
  - [ ] 4.2: Add infinite scroll / load more
  - [ ] 4.3: Show count with "X of Y" indicator
  - [ ] 4.4: Add search filter within degree list

- [ ] Task 5: Add IPC handlers for degree connections
  - [ ] 5.1: Create `kg:network:degreeCount` channel
  - [ ] 5.2: Create `kg:network:degreeList` channel with pagination
  - [ ] 5.3: Add result caching for repeated queries
  - [ ] 5.4: Handle timeout for large networks

- [ ] Task 6: Integrate into ContactProfile
  - [ ] 6.1: Add ConnectionNetwork section to profile
  - [ ] 6.2: Lazy load connection data on expand
  - [ ] 6.3: Handle empty states for each degree
  - [ ] 6.4: Add refresh action

## Dev Notes

### DO NOT REINVENT - These Already Exist

| What                 | Location                                         | Use Instead Of           |
| -------------------- | ------------------------------------------------ | ------------------------ |
| NetworkSearchService | `src/services/kg/search/NetworkSearchService.ts` | New network service      |
| getNetworkStats      | `NetworkSearchService.getNetworkStats()`         | Custom stats calculation |
| VirtualizedList      | Consider TanStack Virtual                        | Custom virtualization    |
| Tabs (shadcn)        | `src/renderer/src/components/ui/tabs.tsx`        | Custom tabs              |

### CRITICAL: Architecture Understanding

**Existing getNetworkStats:**

From `NetworkSearchService.ts`:

```typescript
async getNetworkStats(entityId: string): Promise<ServiceResult<{
  totalConnections: number;
  connectionsByType: Record<string, number>;
  depth1Count: number;
  depth2Count: number;
}>>
```

**SQL for Degree Calculations:**

```sql
-- 1st Degree (Direct)
SELECT COUNT(DISTINCT CASE
  WHEN from_entity_id = :entityId THEN to_entity_id
  ELSE from_entity_id
END) as count
FROM relations
WHERE (from_entity_id = :entityId OR to_entity_id = :entityId)
AND is_current = 1;

-- 2nd Degree (One Hop)
WITH direct AS (
  SELECT CASE
    WHEN from_entity_id = :entityId THEN to_entity_id
    ELSE from_entity_id
  END as connected_id
  FROM relations
  WHERE (from_entity_id = :entityId OR to_entity_id = :entityId)
  AND is_current = 1
)
SELECT COUNT(DISTINCT CASE
  WHEN r.from_entity_id IN (SELECT connected_id FROM direct) THEN r.to_entity_id
  ELSE r.from_entity_id
END) as count
FROM relations r
WHERE (r.from_entity_id IN (SELECT connected_id FROM direct)
   OR r.to_entity_id IN (SELECT connected_id FROM direct))
AND r.from_entity_id != :entityId
AND r.to_entity_id != :entityId
AND r.is_current = 1;
```

### Enhanced NetworkSearchService

```typescript
interface DegreeConnection {
  entity: Entity;
  degree: 1 | 2 | 3;
  path: PathSegment[];
}

interface PathSegment {
  entityId: string;
  entityName: string;
  entityType: EntityType;
  relation: string;
}

async getConnectionsByDegree(
  entityId: string,
  degree: 1 | 2 | 3,
  options?: {
    limit?: number;
    offset?: number;
    includeEntities?: boolean;
  }
): Promise<ServiceResult<{
  connections: DegreeConnection[];
  totalCount: number;
  hasMore: boolean;
}>>
```

### UI Components

**1. ConnectionDegreeSummary:**

```tsx
// src/renderer/src/components/ConnectionDegreeSummary.tsx
interface ConnectionDegreeSummaryProps {
  entityId: string;
  activeDegree: 1 | 2 | 3;
  onDegreeChange: (degree: 1 | 2 | 3) => void;
}

export function ConnectionDegreeSummary({
  entityId,
  activeDegree,
  onDegreeChange,
}: ConnectionDegreeSummaryProps) {
  const { data: stats, isLoading } = useConnectionStats(entityId);

  return (
    <Tabs
      value={String(activeDegree)}
      onValueChange={(v) => onDegreeChange(Number(v) as 1 | 2 | 3)}
    >
      <TabsList>
        <TabsTrigger value="1">
          <span>1st Degree</span>
          <Badge variant="secondary" className="ml-2">
            {isLoading ? <Spinner size="xs" /> : (stats?.depth1Count ?? 0)}
          </Badge>
        </TabsTrigger>
        <TabsTrigger value="2">
          <span>2nd Degree</span>
          <Badge variant="secondary" className="ml-2">
            {isLoading ? <Spinner size="xs" /> : (stats?.depth2Count ?? 0)}
          </Badge>
        </TabsTrigger>
        <TabsTrigger value="3">
          <span>3rd Degree</span>
          <Badge variant="secondary" className="ml-2">
            {isLoading ? <Spinner size="xs" /> : (stats?.depth3Count ?? 0)}
          </Badge>
        </TabsTrigger>
      </TabsList>
    </Tabs>
  );
}
```

**2. ConnectionListItem:**

```tsx
// src/renderer/src/components/ConnectionListItem.tsx
interface ConnectionListItemProps {
  connection: DegreeConnection;
  onEntityClick: (entityId: string) => void;
}

export function ConnectionListItem({
  connection,
  onEntityClick,
}: ConnectionListItemProps) {
  return (
    <div className="flex items-center gap-3 py-3 px-4 hover:bg-accent rounded-lg">
      <Avatar
        src={connection.entity.properties.avatar}
        fallback={getInitials(connection.entity)}
        size="sm"
      />
      <div className="flex-1 min-w-0">
        <button
          onClick={() => onEntityClick(connection.entity.id)}
          className="font-medium text-left hover:underline truncate block"
        >
          {getEntityName(connection.entity)}
        </button>
        {connection.degree > 1 && (
          <div className="text-sm text-muted-foreground truncate">
            via{' '}
            {connection.path.slice(0, -1).map((segment, i) => (
              <React.Fragment key={segment.entityId}>
                {i > 0 && ' → '}
                <button
                  onClick={() => onEntityClick(segment.entityId)}
                  className="text-primary hover:underline"
                >
                  {segment.entityName}
                </button>
              </React.Fragment>
            ))}
          </div>
        )}
      </div>
      <ChevronRight className="h-4 w-4 text-muted-foreground" />
    </div>
  );
}
```

**3. ConnectionNetwork Section:**

```tsx
// src/renderer/src/components/ConnectionNetwork.tsx
interface ConnectionNetworkProps {
  entityId: string;
}

export function ConnectionNetwork({ entityId }: ConnectionNetworkProps) {
  const [activeDegree, setActiveDegree] = useState<1 | 2 | 3>(1);
  const navigate = useNavigate();

  const {
    data: connections,
    fetchNextPage,
    hasNextPage,
    isFetching,
  } = useInfiniteConnectionsByDegree(entityId, activeDegree);

  const allConnections = connections?.pages.flatMap((p) => p.connections) ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Network</CardTitle>
      </CardHeader>
      <CardContent>
        <ConnectionDegreeSummary
          entityId={entityId}
          activeDegree={activeDegree}
          onDegreeChange={setActiveDegree}
        />

        <div className="mt-4 max-h-[400px] overflow-y-auto">
          {allConnections.length === 0 && !isFetching ? (
            <p className="text-sm text-muted-foreground py-4 text-center">
              No {activeDegree === 1 ? 'direct' : `${activeDegree}nd/rd degree`}{' '}
              connections
            </p>
          ) : (
            <>
              {allConnections.map((conn) => (
                <ConnectionListItem
                  key={conn.entity.id}
                  connection={conn}
                  onEntityClick={(id) => navigate(`/contacts/${id}`)}
                />
              ))}
              {hasNextPage && (
                <Button
                  variant="ghost"
                  className="w-full"
                  onClick={() => fetchNextPage()}
                  disabled={isFetching}
                >
                  {isFetching ? <Spinner /> : 'Load more'}
                </Button>
              )}
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
```

### React Query Hook

```typescript
// src/renderer/src/hooks/useConnectionsByDegree.ts
import { useInfiniteQuery } from '@tanstack/react-query';

export function useInfiniteConnectionsByDegree(
  entityId: string,
  degree: 1 | 2 | 3
) {
  return useInfiniteQuery({
    queryKey: ['connections', entityId, degree],
    queryFn: async ({ pageParam = 0 }) => {
      return window.electron.invoke('kg:network:degreeList', {
        entityId,
        degree,
        limit: 20,
        offset: pageParam,
      });
    },
    getNextPageParam: (lastPage, allPages) => {
      if (!lastPage.hasMore) return undefined;
      return allPages.flatMap((p) => p.connections).length;
    },
    staleTime: 30000, // 30 seconds
  });
}
```

### IPC Handlers

```typescript
// In networkHandlers.ts or searchHandlers.ts
factory.register({
  channel: 'kg:network:degreeCount',
  schema: z.object({
    entityId: z.string().uuid(),
  }),
  handler: async (params) => {
    return services.networkSearchService?.getNetworkStats(params.entityId);
  },
});

factory.register({
  channel: 'kg:network:degreeList',
  schema: z.object({
    entityId: z.string().uuid(),
    degree: z.number().min(1).max(3),
    limit: z.number().min(1).max(100).default(20),
    offset: z.number().min(0).default(0),
  }),
  handler: async (params) => {
    return services.networkSearchService?.getConnectionsByDegree(
      params.entityId,
      params.degree,
      { limit: params.limit, offset: params.offset, includeEntities: true }
    );
  },
});
```

### Architecture Compliance

**Naming Conventions:**

- Backend: `entity_id`, `depth_1_count`, `relation_type`
- Frontend: `entityId`, `depth1Count`, `relationType`

### Files to Create

```
src/renderer/src/components/ConnectionNetwork/
├── ConnectionNetwork.tsx
├── ConnectionDegreeSummary.tsx
├── ConnectionListItem.tsx
└── index.ts

src/renderer/src/hooks/useConnectionsByDegree.ts
tests/unit/components/ConnectionNetwork/
tests/unit/services/search/NetworkSearchService.degrees.test.ts
```

### Files to Modify

```
src/services/kg/search/NetworkSearchService.ts     # Add getConnectionsByDegree
src/electron/handlers/migrated/searchHandlers.ts   # Add handlers
src/electron/validation/schemas.ts                 # Add schemas
src/renderer/src/pages/contacts/ContactProfile.tsx # Add ConnectionNetwork section
```

### Testing Requirements

**Required Tests:**

1. getNetworkStats returns correct counts for all degrees
2. 1st degree returns only direct connections
3. 2nd degree excludes 1st degree connections
4. 3rd degree excludes 1st and 2nd degree
5. Path information is correct for each connection
6. Pagination works correctly
7. Empty state displayed when no connections
8. Virtualization handles 1000+ connections

### API Contract

**Request (Count):**

```typescript
interface DegreeCountRequest {
  entityId: string;
}
```

**Request (List):**

```typescript
interface DegreeListRequest {
  entityId: string;
  degree: 1 | 2 | 3;
  limit?: number;
  offset?: number;
}
```

**Response:**

```typescript
interface DegreeListResponse {
  connections: DegreeConnection[];
  totalCount: number;
  hasMore: boolean;
}
```

### Dependencies

- **Story 3.5:** Graph traversal (path finding algorithm)
- **Story 1.6:** Link contact to company (relationships exist)

### Pre-mortem Risk Analysis

| Risk                                | Severity | Mitigation                        |
| ----------------------------------- | -------- | --------------------------------- |
| 3rd degree query very slow          | High     | Pre-compute counts, limit results |
| Path calculation expensive          | Medium   | Cache intermediate results        |
| Too many connections overwhelm UI   | Low      | Virtualization + pagination       |
| Stale counts after relation changes | Low      | Invalidate cache on changes       |

### Edge Cases to Handle

1. **Entity with no connections** → Show "No connections yet"
2. **Self-referential relations** → Exclude from counts
3. **Deleted entities in path** → Skip or show placeholder
4. **Circular paths** → Deduplicate connections
5. **Very dense networks (1000+ 1st degree)** → Limit initial display

### References

- [Source: src/services/kg/search/NetworkSearchService.ts] - getNetworkStats
- [Source: _bmad-output/planning-artifacts/epics.md#Story 3.6] - Requirements
- [FR21] - Explore 2nd and 3rd degree connections
- [TanStack Virtual](https://tanstack.com/virtual/latest) - List virtualization

## Dev Agent Record

### Agent Model Used

{{agent_model_name_version}}

### Debug Log References

### Completion Notes List

### File List
