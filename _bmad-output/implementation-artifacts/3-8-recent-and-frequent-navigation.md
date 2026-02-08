# Story 3.8: Recent and Frequent Navigation

Status: ready-for-dev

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

- [ ] Task 1: Create navigation tracking service (AC: #2, #3)
  - [ ] 1.1 Create `NavigationTrackingService` in main process
  - [ ] 1.2 Track entity visits with timestamp
  - [ ] 1.3 Track visit count per entity
  - [ ] 1.4 Store in SQLite (separate table or observations)
  - [ ] 1.5 Limit tracking to 100 recent, 50 frequent

- [ ] Task 2: Create IPC handlers for navigation tracking (AC: #2, #3)
  - [ ] 2.1 Add `navigation:trackVisit` IPC channel
  - [ ] 2.2 Add `navigation:getRecent` IPC channel
  - [ ] 2.3 Add `navigation:getFrequent` IPC channel
  - [ ] 2.4 Accept entity type filter (contacts, companies, all)

- [ ] Task 3: Create useNavigationTracking hook (AC: #2, #3)
  - [ ] 3.1 Track visits automatically on profile view
  - [ ] 3.2 Integrate with react-router route changes
  - [ ] 3.3 Debounce rapid navigation

- [ ] Task 4: Create QuickAccess section component (AC: #1)
  - [ ] 4.1 Create `QuickAccessSection.tsx` for dashboard
  - [ ] 4.2 Display "Recent" and "Frequent" as tabs or side-by-side
  - [ ] 4.3 Show entity avatars and names
  - [ ] 4.4 Make items clickable for navigation

- [ ] Task 5: Integrate with CommandPalette (AC: #4)
  - [ ] 5.1 Fetch recent contacts on palette open
  - [ ] 5.2 Display recent contacts when input is empty
  - [ ] 5.3 Clear recent suggestions when user starts typing

- [ ] Task 6: Write tests
  - [ ] 6.1 Test visit tracking service
  - [ ] 6.2 Test recent/frequent sorting
  - [ ] 6.3 Test QuickAccess component
  - [ ] 6.4 Test CommandPalette integration

## Dev Notes

### Architecture Compliance

- **Knowledge Graph storage**: Consider storing visits as observations or dedicated table
- **IPC Pattern**: Follow existing `{domain}:{action}` format
- **Service Pattern**: Use facade pattern if service grows complex

### Key Implementation Patterns

```typescript
interface NavigationEntry {
  entityId: string;
  entityType: EntityType;
  entityName: string;
  lastVisited: string; // ISO timestamp
  visitCount: number;
}

interface NavigationTrackingService {
  trackVisit(entityId: string, entityType: EntityType): Promise<void>;
  getRecent(
    limit?: number,
    entityType?: EntityType
  ): Promise<NavigationEntry[]>;
  getFrequent(
    limit?: number,
    entityType?: EntityType
  ): Promise<NavigationEntry[]>;
}
```

### Storage Options

Option A: Dedicated table

```sql
CREATE TABLE navigation_history (
  entity_id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL,
  last_visited TEXT NOT NULL,
  visit_count INTEGER DEFAULT 1
);
```

Option B: Use observations with type 'navigation_visit'

### Epic 2 Story Sizing Lesson

From Epic 2 retrospective: **Stories with new migrations should be evaluated for splitting.**

If using Option A (dedicated table), consider:

- **Story 3-8a**: Migration + NavigationTrackingService (data layer)
- **Story 3-8b**: UI components + CommandPalette integration

This avoids the overloading issue seen in Story 2-6.

### Existing Components to Leverage

- `src/renderer/src/ui/Avatar.tsx` - entity avatars
- `src/renderer/src/components/CommandPalette/` - From Story 3.3
- `react-router-dom` - route change detection

### Project Structure Notes

- Service: `src/services/kg/NavigationTrackingService.ts`
- Handler: `src/electron/handlers/migrated/navigationHandlers.ts`
- Component: `src/renderer/src/components/Dashboard/QuickAccessSection.tsx`
- Hook: `src/renderer/src/hooks/domain/useNavigationTracking.ts`

### Performance Considerations

- Debounce rapid navigation (e.g., 5-second window)
- Cache recent/frequent lists in memory
- Limit stored entries to prevent unbounded growth

### Testing Standards

- Unit tests for sorting algorithms (recent by time, frequent by count)
- Component tests for QuickAccess display
- Integration tests for CommandPalette defaults

### References

- [Source: Epic 3 - FR57 Recent/frequent navigation]
- [Source: Story 3.3 - Command palette integration point]
- [Source: CLAUDE.md - IPC handler patterns]

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List
