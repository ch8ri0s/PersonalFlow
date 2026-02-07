# Story 3.8: Recent and Frequent Navigation

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want quick access to contacts I visit often or recently,
So that I can navigate efficiently to important relationships.

## Acceptance Criteria

1. **Given** I am on the main dashboard **When** I look at the quick access section **Then** I see two lists: "Recent" and "Frequent"

2. **Given** I visit a contact profile **When** I navigate away **Then** that contact moves to the top of my "Recent" list

3. **Given** I visit the same contact multiple times **When** their visit count increases **Then** they appear higher in my "Frequent" list

4. **Given** the command palette is open **When** I haven't typed anything yet **Then** I see my recent contacts as default suggestions

## Tasks / Subtasks

- [ ] Task 1: Create navigation tracking table (AC: #2, #3)
  - [ ] 1.1: Create `entity_visits` table schema
  - [ ] 1.2: Add columns: entity_id, visit_count, last_visited_at
  - [ ] 1.3: Create indexes for recent and frequent queries
  - [ ] 1.4: Create migration file

- [ ] Task 2: Implement NavigationTrackingService (AC: #2, #3)
  - [ ] 2.1: Create service with `recordVisit(entityId)` method
  - [ ] 2.2: Implement `getRecentEntities(limit)` method
  - [ ] 2.3: Implement `getFrequentEntities(limit)` method
  - [ ] 2.4: Add visit count decay for old visits (optional)

- [ ] Task 3: Create RecentFrequentSection component (AC: #1)
  - [ ] 3.1: Design tabs or toggle for Recent/Frequent
  - [ ] 3.2: Display entity cards in list
  - [ ] 3.3: Show last visited time for Recent
  - [ ] 3.4: Show visit count indicator for Frequent

- [ ] Task 4: Track navigation events (AC: #2)
  - [ ] 4.1: Add tracking hook to contact profile page
  - [ ] 4.2: Add tracking hook to company profile page
  - [ ] 4.3: Debounce rapid navigation
  - [ ] 4.4: Exclude navigations from search result previews

- [ ] Task 5: Integrate with Dashboard (AC: #1)
  - [ ] 5.1: Add RecentFrequentSection to dashboard layout
  - [ ] 5.2: Lazy load entity data
  - [ ] 5.3: Handle empty states for new users
  - [ ] 5.4: Add "See all" link to history page

- [ ] Task 6: Integrate with Command Palette (AC: #4)
  - [ ] 6.1: Update CommandPalette (Story 3.3) default state
  - [ ] 6.2: Show recent entities when input is empty
  - [ ] 6.3: Clear recent on search query entered
  - [ ] 6.4: Mix recent with search results (optional)

## Dev Notes

### DO NOT REINVENT - These Already Exist

| What                        | Location                                        | Use Instead Of       |
| --------------------------- | ----------------------------------------------- | -------------------- |
| EntityCard                  | `src/renderer/src/components/ui/EntityCard.tsx` | New entity display   |
| RecentEntities (Story 1.11) | `src/renderer/src/components/RecentEntities/`   | Partial solution     |
| Tabs (shadcn)               | `src/renderer/src/components/ui/tabs.tsx`       | Custom tabs          |
| CommandPalette              | Story 3.3 component                             | Separate integration |

### CRITICAL: Architecture Understanding

**Story 1.11 Foundation:**

Story 1.11 implemented "View Recently Modified Entities" which shows entities by `updated_at`. This story extends with:

1. **Visit tracking** - separate from modification
2. **Frequency calculation** - based on view count
3. **Command Palette integration**

**Key Difference:**

- Story 1.11: Recently **modified** (created/edited)
- Story 3.8: Recently **viewed** (navigation tracking)

### Database Schema

```sql
-- Migration: create_entity_visits
CREATE TABLE entity_visits (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  entity_id TEXT NOT NULL,
  visit_count INTEGER DEFAULT 1,
  first_visited_at TEXT DEFAULT CURRENT_TIMESTAMP,
  last_visited_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
);

-- Unique constraint on entity_id (one row per entity)
CREATE UNIQUE INDEX idx_entity_visits_entity ON entity_visits(entity_id);

-- Index for recent queries
CREATE INDEX idx_entity_visits_recent ON entity_visits(last_visited_at DESC);

-- Index for frequent queries
CREATE INDEX idx_entity_visits_frequent ON entity_visits(visit_count DESC);
```

### NavigationTrackingService

```typescript
// src/services/kg/NavigationTrackingService.ts
import { BaseService } from '../BaseService';
import type { ServiceResult, DatabaseService } from '../../types/services';
import type { Entity } from './EntityService.types';

interface VisitRecord {
  entity_id: string;
  visit_count: number;
  last_visited_at: string;
}

export class NavigationTrackingService extends BaseService {
  constructor(db: DatabaseService) {
    super('NavigationTrackingService', db);
  }

  protected async initializeService(): Promise<void> {
    // Ensure table exists (migration should handle this)
  }

  async recordVisit(entityId: string): Promise<ServiceResult<void>> {
    const sql = `
      INSERT INTO entity_visits (entity_id, visit_count, last_visited_at)
      VALUES (?, 1, CURRENT_TIMESTAMP)
      ON CONFLICT(entity_id) DO UPDATE SET
        visit_count = visit_count + 1,
        last_visited_at = CURRENT_TIMESTAMP
    `;

    this.db!.db.prepare(sql).run(entityId);
    return { success: true, data: undefined };
  }

  async getRecentEntities(
    limit: number = 10
  ): Promise<ServiceResult<Entity[]>> {
    const sql = `
      SELECT e.*
      FROM entities e
      JOIN entity_visits v ON e.id = v.entity_id
      WHERE e.is_current = 1
      ORDER BY v.last_visited_at DESC
      LIMIT ?
    `;

    const rows = this.db!.db.prepare(sql).all(limit) as any[];
    const entities = rows.map(RowTransformers.rowToEntity);
    return { success: true, data: entities };
  }

  async getFrequentEntities(
    limit: number = 10
  ): Promise<ServiceResult<Entity[]>> {
    const sql = `
      SELECT e.*
      FROM entities e
      JOIN entity_visits v ON e.id = v.entity_id
      WHERE e.is_current = 1
      ORDER BY v.visit_count DESC, v.last_visited_at DESC
      LIMIT ?
    `;

    const rows = this.db!.db.prepare(sql).all(limit) as any[];
    const entities = rows.map(RowTransformers.rowToEntity);
    return { success: true, data: entities };
  }

  async getVisitStats(
    entityId: string
  ): Promise<ServiceResult<VisitRecord | null>> {
    const sql = `SELECT * FROM entity_visits WHERE entity_id = ?`;
    const row = this.db!.db.prepare(sql).get(entityId) as any;
    return { success: true, data: row || null };
  }

  async clearHistory(): Promise<ServiceResult<void>> {
    this.db!.db.prepare('DELETE FROM entity_visits').run();
    return { success: true, data: undefined };
  }
}
```

### Navigation Tracking Hook

```typescript
// src/renderer/src/hooks/useNavigationTracking.ts
import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

const DEBOUNCE_MS = 1000; // Don't track rapid back/forth

export function useNavigationTracking(entityId: string | undefined) {
  const lastTrackedRef = useRef<{ id: string; time: number } | null>(null);

  useEffect(() => {
    if (!entityId) return;

    const now = Date.now();
    const last = lastTrackedRef.current;

    // Debounce: don't track if same entity visited within 1 second
    if (last && last.id === entityId && now - last.time < DEBOUNCE_MS) {
      return;
    }

    // Record the visit
    window.electron
      .invoke('kg:navigation:recordVisit', { entityId })
      .catch(console.error);

    lastTrackedRef.current = { id: entityId, time: now };
  }, [entityId]);
}
```

### Usage in Profile Pages

```tsx
// src/renderer/src/pages/contacts/ContactProfile.tsx
function ContactProfile() {
  const { id } = useParams<{ id: string }>();

  // Track navigation
  useNavigationTracking(id);

  // ... rest of component
}

// src/renderer/src/pages/companies/CompanyProfile.tsx
function CompanyProfile() {
  const { id } = useParams<{ id: string }>();

  useNavigationTracking(id);

  // ... rest of component
}
```

### RecentFrequentSection Component

```tsx
// src/renderer/src/components/RecentFrequentSection/RecentFrequentSection.tsx
interface RecentFrequentSectionProps {
  className?: string;
}

export function RecentFrequentSection({
  className,
}: RecentFrequentSectionProps) {
  const [activeTab, setActiveTab] = useState<'recent' | 'frequent'>('recent');

  const { data: recentEntities, isLoading: recentLoading } =
    useRecentEntities(10);
  const { data: frequentEntities, isLoading: frequentLoading } =
    useFrequentEntities(10);

  const entities = activeTab === 'recent' ? recentEntities : frequentEntities;
  const isLoading = activeTab === 'recent' ? recentLoading : frequentLoading;

  return (
    <Card className={className}>
      <CardHeader className="pb-3">
        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as 'recent' | 'frequent')}
        >
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="recent">
              <Clock className="h-4 w-4 mr-2" />
              Recent
            </TabsTrigger>
            <TabsTrigger value="frequent">
              <TrendingUp className="h-4 w-4 mr-2" />
              Frequent
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </CardHeader>

      <CardContent>
        {isLoading ? (
          <div className="space-y-2">
            {[...Array(5)].map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : entities?.length === 0 ? (
          <EmptyState
            icon={activeTab === 'recent' ? Clock : TrendingUp}
            message={
              activeTab === 'recent'
                ? 'No recently viewed contacts'
                : 'Visit contacts to see your frequent connections'
            }
          />
        ) : (
          <div className="space-y-1">
            {entities?.map((entity) => (
              <QuickAccessItem
                key={entity.id}
                entity={entity}
                variant={activeTab}
              />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
```

### QuickAccessItem Component

```tsx
interface QuickAccessItemProps {
  entity: Entity;
  variant: 'recent' | 'frequent';
}

function QuickAccessItem({ entity, variant }: QuickAccessItemProps) {
  const navigate = useNavigate();

  const handleClick = () => {
    const basePath =
      entity.entity_type === 'Contact' ? '/contacts' : '/companies';
    navigate(`${basePath}/${entity.id}`);
  };

  return (
    <button
      onClick={handleClick}
      className="flex items-center gap-3 w-full p-2 rounded-lg hover:bg-accent transition-colors"
    >
      <Avatar
        src={entity.properties.avatar}
        fallback={getInitials(entity)}
        size="sm"
      />
      <div className="flex-1 min-w-0 text-left">
        <div className="font-medium truncate text-sm">
          {getEntityName(entity)}
        </div>
        <div className="text-xs text-muted-foreground truncate">
          {entity.properties.job_title || entity.entity_type}
        </div>
      </div>
      {variant === 'recent' && entity.lastVisitedAt && (
        <span className="text-xs text-muted-foreground">
          {formatDistanceToNow(new Date(entity.lastVisitedAt), {
            addSuffix: true,
          })}
        </span>
      )}
      {variant === 'frequent' && entity.visitCount && (
        <Badge variant="secondary" className="text-xs">
          {entity.visitCount}
        </Badge>
      )}
    </button>
  );
}
```

### Command Palette Integration

```tsx
// Update CommandPalette from Story 3.3
function CommandPalette() {
  const [query, setQuery] = useState('');
  const { data: recentEntities } = useRecentEntities(5);
  const { data: searchResults } = useSearch(query);

  const displayItems =
    query.trim() === ''
      ? recentEntities?.map((e) => ({ type: 'recent', entity: e })) || []
      : searchResults?.map((r) => ({ type: 'search', entity: r.entity })) || [];

  return (
    <Command>
      <CommandInput value={query} onValueChange={setQuery} />
      <CommandList>
        {query.trim() === '' && displayItems.length > 0 && (
          <CommandGroup heading="Recent">
            {displayItems.map((item) => (
              <CommandItem key={item.entity.id}>{/* ... */}</CommandItem>
            ))}
          </CommandGroup>
        )}
        {query.trim() !== '' && (
          <CommandGroup heading="Results">{/* search results */}</CommandGroup>
        )}
      </CommandList>
    </Command>
  );
}
```

### IPC Handlers

```typescript
// In navigationHandlers.ts or userHandlers.ts
factory.register({
  channel: 'kg:navigation:recordVisit',
  schema: z.object({ entityId: z.string().uuid() }),
  handler: async (params) => {
    return services.navigationTrackingService?.recordVisit(params.entityId);
  },
});

factory.register({
  channel: 'kg:navigation:recent',
  schema: z.object({ limit: z.number().min(1).max(50).default(10) }),
  handler: async (params) => {
    return services.navigationTrackingService?.getRecentEntities(params.limit);
  },
});

factory.register({
  channel: 'kg:navigation:frequent',
  schema: z.object({ limit: z.number().min(1).max(50).default(10) }),
  handler: async (params) => {
    return services.navigationTrackingService?.getFrequentEntities(
      params.limit
    );
  },
});
```

### Architecture Compliance

**Naming Conventions:**

- Database: `entity_id`, `visit_count`, `last_visited_at`
- Frontend: `entityId`, `visitCount`, `lastVisitedAt`

### Files to Create

```
src/database/migrations/XXXX_create_entity_visits.ts
src/services/kg/NavigationTrackingService.ts
src/electron/handlers/migrated/navigationHandlers.ts
src/renderer/src/hooks/useNavigationTracking.ts
src/renderer/src/hooks/useRecentEntities.ts
src/renderer/src/hooks/useFrequentEntities.ts
src/renderer/src/components/RecentFrequentSection/
├── RecentFrequentSection.tsx
├── QuickAccessItem.tsx
└── index.ts
tests/unit/services/NavigationTrackingService.test.ts
tests/unit/components/RecentFrequentSection.test.tsx
```

### Files to Modify

```
src/electron/handlers/registerHandlers.ts    # Register new handlers
src/electron/serviceManager.ts               # Add NavigationTrackingService
src/renderer/src/pages/contacts/ContactProfile.tsx  # Add tracking hook
src/renderer/src/pages/companies/CompanyProfile.tsx # Add tracking hook
src/renderer/src/pages/dashboard/Dashboard.tsx      # Add RecentFrequentSection
src/renderer/src/components/CommandPalette/CommandPalette.tsx  # Show recent
```

### Testing Requirements

**Required Tests:**

1. recordVisit creates new record for first visit
2. recordVisit increments count on subsequent visits
3. getRecentEntities returns entities ordered by last_visited_at
4. getFrequentEntities returns entities ordered by visit_count
5. Navigation hook debounces rapid visits
6. Command palette shows recent when empty
7. Empty state displayed for new users
8. Foreign key cascade deletes visits when entity deleted

### API Contract

**Request (Record Visit):**

```typescript
interface RecordVisitRequest {
  entityId: string;
}
```

**Request (Get Recent/Frequent):**

```typescript
interface GetNavigationRequest {
  limit?: number;
}
```

**Response:**

```typescript
interface NavigationResponse {
  entities: Entity[];
}
```

### Dependencies

- **Story 1.11:** Recent entities component (reference pattern)
- **Story 3.3:** Command palette (integration)

### Pre-mortem Risk Analysis

| Risk                             | Severity | Mitigation                                     |
| -------------------------------- | -------- | ---------------------------------------------- |
| Visit table grows unbounded      | Low      | Add periodic cleanup for old/unused visits     |
| Privacy concern with tracking    | Low      | All data stays local, add clear history option |
| Stale data after entity deletion | Medium   | ON DELETE CASCADE handles cleanup              |
| Performance with many visits     | Low      | Indexes on sort columns                        |

### Edge Cases to Handle

1. **New user with no visits** → Show empty state with helpful message
2. **Entity deleted after being visited** → CASCADE removes visit record
3. **Rapid navigation (back button)** → Debounce prevents spam
4. **Same entity visited from different pages** → Same debounce logic
5. **Preview vs actual navigation** → Only track full page loads

### References

- [Source: _bmad-output/implementation-artifacts/1-11-view-recently-modified-entities.md] - Related story
- [Source: _bmad-output/planning-artifacts/epics.md#Story 3.8] - Requirements
- [FR57] - Recent and frequent navigation

## Dev Agent Record

### Agent Model Used

{{agent_model_name_version}}

### Debug Log References

### Completion Notes List

### File List
