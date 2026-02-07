# Story 3.9: Save Relationship Paths

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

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

- [ ] Task 1: Create saved_paths database table (AC: #1, #2)
  - [ ] 1.1: Design schema with path endpoints and serialized chain
  - [ ] 1.2: Add columns: from_entity_id, to_entity_id, path_data, created_at
  - [ ] 1.3: Create indexes for listing and lookup
  - [ ] 1.4: Create migration file

- [ ] Task 2: Implement SavedPathsService (AC: #1, #2, #4)
  - [ ] 2.1: Create `savePath(fromId, toId, chain)` method
  - [ ] 2.2: Implement `getSavedPaths()` method
  - [ ] 2.3: Implement `deletePath(pathId)` method
  - [ ] 2.4: Add `validatePaths()` to check for broken paths

- [ ] Task 3: Add save button to relationship chain (AC: #1)
  - [ ] 3.1: Add "Save Path" button to RelationshipChainView (Story 3.7)
  - [ ] 3.2: Show bookmark icon (filled when saved)
  - [ ] 3.3: Handle save/unsave toggle
  - [ ] 3.4: Show success toast on save

- [ ] Task 4: Create SavedPathsList component (AC: #2)
  - [ ] 4.1: Design list layout showing path summaries
  - [ ] 4.2: Display endpoint entities with avatars
  - [ ] 4.3: Show saved date and path length
  - [ ] 4.4: Add optional name/label field

- [ ] Task 5: Display saved path details (AC: #3)
  - [ ] 5.1: Clicking saved path opens full chain view
  - [ ] 5.2: Reuse RelationshipChainView component
  - [ ] 5.3: All entities in chain are clickable
  - [ ] 5.4: Add "Re-calculate" option to update path

- [ ] Task 6: Handle broken paths (AC: #4)
  - [ ] 6.1: Validate entities exist on path load
  - [ ] 6.2: Mark path as "broken" if entity missing
  - [ ] 6.3: Show visual indicator (warning icon)
  - [ ] 6.4: Offer "Remove" action for broken paths
  - [ ] 6.5: Optional: Offer to find new path between endpoints

## Dev Notes

### DO NOT REINVENT - These Already Exist

| What                  | Location                                         | Use Instead Of       |
| --------------------- | ------------------------------------------------ | -------------------- |
| RelationshipChainView | Story 3.7 component                              | New chain display    |
| findPath              | `src/services/kg/search/NetworkSearchService.ts` | Custom path finding  |
| toast notifications   | shadcn toast                                     | Custom notifications |
| Bookmark icon         | lucide-react Bookmark                            | Custom icon          |

### CRITICAL: Architecture Understanding

**Building on Story 3.7:**

Story 3.7 provides `RelationshipChainView` component and `findAllPaths` service. This story adds:

1. Persistence of discovered paths
2. Bookmarks management UI
3. Path validation and broken path handling

### Database Schema

```sql
-- Migration: create_saved_paths
CREATE TABLE saved_paths (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  name TEXT,  -- Optional user-provided name
  from_entity_id TEXT NOT NULL,
  to_entity_id TEXT NOT NULL,
  path_data TEXT NOT NULL,  -- JSON serialized RelationshipChain
  path_length INTEGER NOT NULL,
  is_valid INTEGER DEFAULT 1,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (from_entity_id) REFERENCES entities(id) ON DELETE SET NULL,
  FOREIGN KEY (to_entity_id) REFERENCES entities(id) ON DELETE SET NULL
);

-- Index for listing paths
CREATE INDEX idx_saved_paths_created ON saved_paths(created_at DESC);

-- Index for checking existing saves
CREATE INDEX idx_saved_paths_endpoints ON saved_paths(from_entity_id, to_entity_id);
```

Note: ON DELETE SET NULL allows detecting when endpoint entities are deleted (path becomes broken).

### SavedPathsService

```typescript
// src/services/kg/SavedPathsService.ts
import { BaseService } from '../BaseService';
import type { ServiceResult, DatabaseService } from '../../types/services';
import type { RelationshipChain } from './search/NetworkSearchService';

interface SavedPath {
  id: string;
  name: string | null;
  from_entity_id: string | null;
  to_entity_id: string | null;
  path_data: RelationshipChain;
  path_length: number;
  is_valid: boolean;
  created_at: string;
}

interface SavedPathSummary {
  id: string;
  name: string | null;
  fromEntity: Entity | null;
  toEntity: Entity | null;
  pathLength: number;
  isValid: boolean;
  createdAt: string;
}

export class SavedPathsService extends BaseService {
  constructor(db: DatabaseService) {
    super('SavedPathsService', db);
  }

  protected async initializeService(): Promise<void> {}

  async savePath(
    fromEntityId: string,
    toEntityId: string,
    chain: RelationshipChain,
    name?: string
  ): Promise<ServiceResult<string>> {
    const id = crypto.randomUUID();
    const pathData = JSON.stringify(chain);

    const sql = `
      INSERT INTO saved_paths (id, name, from_entity_id, to_entity_id, path_data, path_length)
      VALUES (?, ?, ?, ?, ?, ?)
    `;

    this.db!.db.prepare(sql).run(
      id,
      name || null,
      fromEntityId,
      toEntityId,
      pathData,
      chain.length
    );

    return { success: true, data: id };
  }

  async getSavedPaths(): Promise<ServiceResult<SavedPathSummary[]>> {
    const sql = `
      SELECT
        sp.*,
        e1.properties as from_entity_props,
        e1.entity_type as from_entity_type,
        e2.properties as to_entity_props,
        e2.entity_type as to_entity_type
      FROM saved_paths sp
      LEFT JOIN entities e1 ON sp.from_entity_id = e1.id AND e1.is_current = 1
      LEFT JOIN entities e2 ON sp.to_entity_id = e2.id AND e2.is_current = 1
      ORDER BY sp.created_at DESC
    `;

    const rows = this.db!.db.prepare(sql).all() as any[];

    const paths: SavedPathSummary[] = rows.map((row) => ({
      id: row.id,
      name: row.name,
      fromEntity: row.from_entity_id
        ? {
            id: row.from_entity_id,
            entity_type: row.from_entity_type,
            properties: JSON.parse(row.from_entity_props || '{}'),
          }
        : null,
      toEntity: row.to_entity_id
        ? {
            id: row.to_entity_id,
            entity_type: row.to_entity_type,
            properties: JSON.parse(row.to_entity_props || '{}'),
          }
        : null,
      pathLength: row.path_length,
      isValid: Boolean(row.is_valid) && row.from_entity_id && row.to_entity_id,
      createdAt: row.created_at,
    }));

    return { success: true, data: paths };
  }

  async getPath(pathId: string): Promise<ServiceResult<SavedPath | null>> {
    const sql = `SELECT * FROM saved_paths WHERE id = ?`;
    const row = this.db!.db.prepare(sql).get(pathId) as any;

    if (!row) {
      return { success: true, data: null };
    }

    // Validate all entities in path still exist
    const pathData = JSON.parse(row.path_data) as RelationshipChain;
    const isValid = await this.validatePath(pathData);

    return {
      success: true,
      data: {
        ...row,
        path_data: pathData,
        is_valid: isValid,
      },
    };
  }

  async deletePath(pathId: string): Promise<ServiceResult<void>> {
    const sql = `DELETE FROM saved_paths WHERE id = ?`;
    this.db!.db.prepare(sql).run(pathId);
    return { success: true, data: undefined };
  }

  async isPathSaved(
    fromEntityId: string,
    toEntityId: string
  ): Promise<ServiceResult<string | null>> {
    const sql = `
      SELECT id FROM saved_paths
      WHERE (from_entity_id = ? AND to_entity_id = ?)
         OR (from_entity_id = ? AND to_entity_id = ?)
      LIMIT 1
    `;

    const row = this.db!.db.prepare(sql).get(
      fromEntityId,
      toEntityId,
      toEntityId,
      fromEntityId
    ) as any;

    return { success: true, data: row?.id || null };
  }

  private async validatePath(chain: RelationshipChain): Promise<boolean> {
    // Check all entities in the chain still exist
    const entityIds = chain.nodes.map((n) => n.entity.id);
    const placeholders = entityIds.map(() => '?').join(',');

    const sql = `
      SELECT COUNT(*) as count
      FROM entities
      WHERE id IN (${placeholders}) AND is_current = 1
    `;

    const result = this.db!.db.prepare(sql).get(...entityIds) as any;
    return result.count === entityIds.length;
  }

  async validateAllPaths(): Promise<
    ServiceResult<{ validCount: number; invalidCount: number }>
  > {
    const { data: paths } = await this.getSavedPaths();
    let validCount = 0;
    let invalidCount = 0;

    for (const path of paths || []) {
      if (path.isValid) {
        validCount++;
      } else {
        invalidCount++;
        // Mark as invalid in database
        this.db!.db.prepare(
          `UPDATE saved_paths SET is_valid = 0 WHERE id = ?`
        ).run(path.id);
      }
    }

    return { success: true, data: { validCount, invalidCount } };
  }
}
```

### Save Button Integration

```tsx
// Update RelationshipChainView from Story 3.7
interface RelationshipChainViewProps {
  chain: RelationshipChain;
  fromEntityId: string;
  toEntityId: string;
  onEntityClick: (entityId: string) => void;
}

export function RelationshipChainView({
  chain,
  fromEntityId,
  toEntityId,
  onEntityClick,
}: RelationshipChainViewProps) {
  const { data: savedPathId, refetch } = useIsPathSaved(
    fromEntityId,
    toEntityId
  );
  const savePath = useSavePath();
  const deletePath = useDeletePath();
  const { toast } = useToast();

  const handleToggleSave = async () => {
    if (savedPathId) {
      await deletePath.mutateAsync(savedPathId);
      toast({ title: 'Path removed from bookmarks' });
    } else {
      await savePath.mutateAsync({ fromEntityId, toEntityId, chain });
      toast({ title: 'Path saved to bookmarks' });
    }
    refetch();
  };

  return (
    <div className="space-y-4">
      {/* Chain visualization */}
      <div className="flex items-center justify-center p-6">
        {/* ... existing chain nodes/edges ... */}
      </div>

      {/* Actions */}
      <div className="flex justify-center">
        <Button
          variant="outline"
          size="sm"
          onClick={handleToggleSave}
          className="gap-2"
        >
          {savedPathId ? (
            <>
              <BookmarkCheck className="h-4 w-4" />
              Saved
            </>
          ) : (
            <>
              <Bookmark className="h-4 w-4" />
              Save Path
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
```

### SavedPathsList Component

```tsx
// src/renderer/src/components/SavedPaths/SavedPathsList.tsx
interface SavedPathsListProps {
  onPathSelect: (pathId: string) => void;
}

export function SavedPathsList({ onPathSelect }: SavedPathsListProps) {
  const { data: paths, isLoading, refetch } = useSavedPaths();
  const deletePath = useDeletePath();
  const { toast } = useToast();

  const handleDelete = async (pathId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    await deletePath.mutateAsync(pathId);
    toast({ title: 'Path removed' });
    refetch();
  };

  if (isLoading) {
    return <Skeleton className="h-48" />;
  }

  if (!paths?.length) {
    return (
      <EmptyState
        icon={Bookmark}
        title="No saved paths"
        description="Save connection paths to reference them later"
      />
    );
  }

  return (
    <div className="space-y-2">
      {paths.map((path) => (
        <SavedPathCard
          key={path.id}
          path={path}
          onClick={() => onPathSelect(path.id)}
          onDelete={(e) => handleDelete(path.id, e)}
        />
      ))}
    </div>
  );
}
```

### SavedPathCard Component

```tsx
interface SavedPathCardProps {
  path: SavedPathSummary;
  onClick: () => void;
  onDelete: (e: React.MouseEvent) => void;
}

function SavedPathCard({ path, onClick, onDelete }: SavedPathCardProps) {
  const isValid = path.isValid && path.fromEntity && path.toEntity;

  return (
    <Card
      className={cn(
        'cursor-pointer transition-colors hover:bg-accent',
        !isValid && 'opacity-60 border-destructive'
      )}
      onClick={onClick}
    >
      <CardContent className="p-4">
        <div className="flex items-center gap-4">
          {/* From Entity */}
          <div className="flex items-center gap-2">
            {path.fromEntity ? (
              <>
                <Avatar
                  src={path.fromEntity.properties.avatar}
                  fallback={getInitials(path.fromEntity)}
                  size="sm"
                />
                <span className="font-medium text-sm">
                  {getEntityName(path.fromEntity)}
                </span>
              </>
            ) : (
              <span className="text-muted-foreground italic">Deleted</span>
            )}
          </div>

          {/* Connection indicator */}
          <div className="flex items-center gap-1 text-muted-foreground">
            <div className="w-8 h-0.5 bg-muted" />
            <Badge variant="secondary" className="text-xs">
              {path.pathLength} {path.pathLength === 1 ? 'hop' : 'hops'}
            </Badge>
            <div className="w-8 h-0.5 bg-muted" />
          </div>

          {/* To Entity */}
          <div className="flex items-center gap-2">
            {path.toEntity ? (
              <>
                <Avatar
                  src={path.toEntity.properties.avatar}
                  fallback={getInitials(path.toEntity)}
                  size="sm"
                />
                <span className="font-medium text-sm">
                  {getEntityName(path.toEntity)}
                </span>
              </>
            ) : (
              <span className="text-muted-foreground italic">Deleted</span>
            )}
          </div>

          {/* Spacer */}
          <div className="flex-1" />

          {/* Status and actions */}
          <div className="flex items-center gap-2">
            {!isValid && (
              <Tooltip>
                <TooltipTrigger>
                  <AlertTriangle className="h-4 w-4 text-destructive" />
                </TooltipTrigger>
                <TooltipContent>
                  This path is broken (entity was deleted)
                </TooltipContent>
              </Tooltip>
            )}
            <span className="text-xs text-muted-foreground">
              {formatDistanceToNow(new Date(path.createdAt), {
                addSuffix: true,
              })}
            </span>
            <Button
              variant="ghost"
              size="icon"
              onClick={onDelete}
              className="h-8 w-8"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {path.name && (
          <div className="mt-2 text-sm text-muted-foreground">{path.name}</div>
        )}
      </CardContent>
    </Card>
  );
}
```

### IPC Handlers

```typescript
// In savedPathsHandlers.ts or userHandlers.ts
factory.register({
  channel: 'kg:paths:save',
  schema: z.object({
    fromEntityId: z.string().uuid(),
    toEntityId: z.string().uuid(),
    chain: z.any(), // RelationshipChain schema
    name: z.string().optional(),
  }),
  handler: async (params) => {
    return services.savedPathsService?.savePath(
      params.fromEntityId,
      params.toEntityId,
      params.chain,
      params.name
    );
  },
});

factory.register({
  channel: 'kg:paths:list',
  schema: z.object({}),
  handler: async () => {
    return services.savedPathsService?.getSavedPaths();
  },
});

factory.register({
  channel: 'kg:paths:get',
  schema: z.object({ pathId: z.string().uuid() }),
  handler: async (params) => {
    return services.savedPathsService?.getPath(params.pathId);
  },
});

factory.register({
  channel: 'kg:paths:delete',
  schema: z.object({ pathId: z.string().uuid() }),
  handler: async (params) => {
    return services.savedPathsService?.deletePath(params.pathId);
  },
});

factory.register({
  channel: 'kg:paths:isSaved',
  schema: z.object({
    fromEntityId: z.string().uuid(),
    toEntityId: z.string().uuid(),
  }),
  handler: async (params) => {
    return services.savedPathsService?.isPathSaved(
      params.fromEntityId,
      params.toEntityId
    );
  },
});
```

### Architecture Compliance

**Naming Conventions:**

- Database: `from_entity_id`, `to_entity_id`, `path_data`, `is_valid`
- Frontend: `fromEntityId`, `toEntityId`, `pathData`, `isValid`

### Files to Create

```
src/database/migrations/XXXX_create_saved_paths.ts
src/services/kg/SavedPathsService.ts
src/electron/handlers/migrated/savedPathsHandlers.ts
src/renderer/src/components/SavedPaths/
├── SavedPathsList.tsx
├── SavedPathCard.tsx
├── SavedPathViewer.tsx
└── index.ts
src/renderer/src/hooks/useSavedPaths.ts
src/renderer/src/hooks/useSavePath.ts
tests/unit/services/SavedPathsService.test.ts
tests/unit/components/SavedPaths/SavedPathsList.test.tsx
```

### Files to Modify

```
src/electron/handlers/registerHandlers.ts        # Register new handlers
src/electron/serviceManager.ts                   # Add SavedPathsService
src/renderer/src/components/RelationshipChain/  # Add save button
src/renderer/src/pages/settings/Bookmarks.tsx   # Add paths section (or create page)
```

### Testing Requirements

**Required Tests:**

1. savePath stores chain correctly
2. getSavedPaths returns all paths ordered by date
3. deletePath removes path from database
4. isPathSaved detects existing saves (both directions)
5. Path validation detects deleted entities
6. Broken paths display warning indicator
7. Save/unsave toggle works correctly
8. Path detail view loads chain correctly

### API Contract

**Save Path Request:**

```typescript
interface SavePathRequest {
  fromEntityId: string;
  toEntityId: string;
  chain: RelationshipChain;
  name?: string;
}
```

**List Paths Response:**

```typescript
interface SavedPathsResponse {
  paths: SavedPathSummary[];
}
```

**Get Path Response:**

```typescript
interface GetPathResponse {
  path: SavedPath;
}
```

### Dependencies

- **Story 3.5:** Graph traversal (path finding)
- **Story 3.7:** Relationship chain view (visualization)

### Pre-mortem Risk Analysis

| Risk                          | Severity | Mitigation                               |
| ----------------------------- | -------- | ---------------------------------------- |
| Path data becomes stale       | Medium   | Offer "refresh" to recalculate           |
| Too many saved paths          | Low      | Pagination, search, cleanup prompts      |
| Intermediate entities deleted | Medium   | Partial validation, show broken segments |
| Large path data in JSON       | Low      | Compress or store only IDs               |

### Edge Cases to Handle

1. **Same path saved twice** → Prevent duplicates or allow with different names
2. **Path with only endpoints** → Handle 1-hop paths correctly
3. **All entities in path deleted** → Show "Path entirely broken"
4. **Entity restored after deletion** → Re-validate paths
5. **Very long path (>6 hops)** → Warn about weak connection

### Future Enhancements (Out of Scope)

- Path naming/labeling
- Path categories/folders
- Export paths to share
- Recalculate path on demand
- Notifications when path breaks

### References

- [Source: _bmad-output/implementation-artifacts/3-7-view-relationship-chain-between-entities.md] - Chain view
- [Source: _bmad-output/planning-artifacts/epics.md#Story 3.9] - Requirements
- [FR58] - Save relationship paths

## Dev Agent Record

### Agent Model Used

{{agent_model_name_version}}

### Debug Log References

### Completion Notes List

### File List
