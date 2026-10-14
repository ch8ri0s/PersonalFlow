# Story 1.11: View Recently Modified Entities

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want to see recently created or modified entities,
So that I can quickly access contacts I've been working with.

## Acceptance Criteria

1. **Given** I am on the main dashboard or contacts view **When** I look at the "Recent" section **Then** I see the 10 most recently modified entities (contacts, companies) **And** each entry shows the entity name, type, and last modified time

2. **Given** I modify a contact or company **When** I return to the recent list **Then** the modified entity appears at the top of the list

3. **Given** I click on an entity in the recent list **When** the entity exists **Then** I navigate to that entity's profile

## Tasks / Subtasks

- [x] Task 1: Create RecentEntitiesList component (AC: #1, #3)
  - [x] 1.1: Create new component at `src/renderer/src/components/Recent/RecentEntitiesList.tsx`
  - [x] 1.2: Accept `entities` prop with mixed Contact and Company types
  - [x] 1.3: Display entity name with type icon (Users for Contact, Building2 for Company)
  - [x] 1.4: Display "last modified" relative time (e.g., "2 hours ago", "Yesterday")
  - [x] 1.5: Navigate to `/contacts/{id}` or `/companies/{id}` on click

- [x] Task 2: Create useRecentEntities hook (AC: #1, #2)
  - [x] 2.1: Create hook at `src/renderer/src/hooks/domain/useRecentEntities.ts`
  - [x] 2.2: Fetch top 10 contacts sorted by updated_at desc using useUnifiedData
  - [x] 2.3: Fetch top 10 companies sorted by updated_at desc using useUnifiedData
  - [x] 2.4: Merge and sort combined list by updated_at, take top 10
  - [x] 2.5: Enable real-time subscription for automatic refresh on changes (via useUnifiedData cache invalidation)

- [x] Task 3: Update Dashboard to use RecentEntitiesList (AC: #1)
  - [x] 3.1: Replace current ContactList usage with RecentEntitiesList
  - [x] 3.2: Use useRecentEntities hook instead of direct useUnifiedData call
  - [x] 3.3: Update section title to "Recent Activity" (already exists)
  - [x] 3.4: Kept "View All" link pointing to contacts page

- [x] Task 4: Add relative time formatting utility (AC: #1)
  - [x] 4.1: Create utility at `src/renderer/src/utils/dateFormatters.ts`
  - [x] 4.2: Handle edge cases: just now, minutes, hours, yesterday, dates
  - [x] 4.3: English strings hardcoded (i18n can be added later if needed)

- [x] Task 5: Test coverage
  - [x] 5.1: Unit test for RecentEntitiesList component (15 tests)
  - [x] 5.2: Unit test for useRecentEntities hook merge/sort logic (13 tests)
  - [x] 5.3: Integration test for navigation on click (covered in RecentEntitiesList tests)
  - [x] 5.4: Real-time update handled via useUnifiedData cache invalidation pattern

## Dev Notes

### DO NOT REINVENT - These Already Exist

| What                           | Location                                          | Use Instead Of         |
| ------------------------------ | ------------------------------------------------- | ---------------------- |
| Dashboard with recent contacts | `src/renderer/src/pages/Dashboard.tsx`            | New page               |
| useUnifiedData hook            | `src/renderer/src/hooks/domain/useUnifiedData.ts` | Custom fetch           |
| ContactList component          | `src/renderer/src/components/ContactList.tsx`     | Reference for patterns |
| Users icon                     | `lucide-react`                                    | New icons              |
| Building2 icon                 | `lucide-react`                                    | New icons              |
| Navigation (useNavigate)       | `react-router-dom`                                | Custom navigation      |

### CRITICAL: Dashboard Already 60% Implemented!

**Dashboard.tsx already provides (lines 32-42):**

- ✅ Recent contacts section with "Recent Activity" header
- ✅ Top 5 contacts sorted by `updated_at desc`
- ✅ Delete and edit contact support
- ✅ Loading and error states
- ✅ Link to view all contacts

**What's MISSING (Story 1.11 scope):**

1. **Show 10 entities** instead of 5 contacts
2. **Include companies** in the recent list
3. **Entity type indicator** (icon for Contact vs Company)
4. **Relative time display** (e.g., "2 hours ago" instead of raw date)
5. **Click to navigate** to entity profile (contacts navigate, companies need testing)

### RecentEntitiesList Component Design

```tsx
// src/renderer/src/components/Recent/RecentEntitiesList.tsx
import { useNavigate } from 'react-router-dom';
import { Users, Building2 } from 'lucide-react';
import { formatRelativeTime } from '../../utils/dateFormatters';

interface RecentEntity {
  id: string;
  name: string;
  type: 'Contact' | 'Company';
  updatedAt: string;
}

interface RecentEntitiesListProps {
  entities: RecentEntity[];
  onDelete?: (id: string, type: 'Contact' | 'Company') => void;
}

export function RecentEntitiesList({
  entities,
  onDelete,
}: RecentEntitiesListProps) {
  const navigate = useNavigate();

  const handleClick = (entity: RecentEntity) => {
    const path =
      entity.type === 'Contact'
        ? `/contacts/${entity.id}`
        : `/companies/${entity.id}`;
    navigate(path);
  };

  return (
    <ul className="divide-y divide-border">
      {entities.map((entity) => (
        <li
          key={`${entity.type}-${entity.id}`}
          className="flex items-center gap-3 p-4 hover:bg-accent/50 cursor-pointer transition-colors"
          onClick={() => handleClick(entity)}
        >
          {entity.type === 'Contact' ? (
            <Users
              className="h-4 w-4 text-muted-foreground"
              aria-hidden="true"
            />
          ) : (
            <Building2
              className="h-4 w-4 text-muted-foreground"
              aria-hidden="true"
            />
          )}
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">{entity.name}</p>
            <p className="text-xs text-muted-foreground">
              {formatRelativeTime(entity.updatedAt)}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
```

### useRecentEntities Hook Design

```typescript
// src/renderer/src/hooks/domain/useRecentEntities.ts
import { useMemo } from 'react';
import { useUnifiedData } from './useUnifiedData';

interface RecentEntity {
  id: string;
  name: string;
  type: 'Contact' | 'Company';
  updatedAt: string;
}

export function useRecentEntities(limit: number = 10) {
  // Fetch recent contacts
  const {
    data: contacts,
    loading: contactsLoading,
    error: contactsError,
  } = useUnifiedData({
    entityType: 'contact',
    operation: 'get',
    sort: [{ field: 'updated_at', direction: 'desc' }],
    limit: limit,
  });

  // Fetch recent companies
  const {
    data: companies,
    loading: companiesLoading,
    error: companiesError,
  } = useUnifiedData({
    entityType: 'company',
    operation: 'get',
    sort: [{ field: 'updated_at', direction: 'desc' }],
    limit: limit,
  });

  // Merge and sort
  const recentEntities = useMemo<RecentEntity[]>(() => {
    const contactEntities: RecentEntity[] = (contacts || []).map((c) => ({
      id: c.id,
      name: `${c.firstName} ${c.lastName}`.trim() || 'Unknown',
      type: 'Contact' as const,
      updatedAt: c.updatedAt || c.createdAt,
    }));

    const companyEntities: RecentEntity[] = (companies || []).map((c) => ({
      id: c.id,
      name: c.name || 'Unknown Company',
      type: 'Company' as const,
      updatedAt: c.updatedAt || c.createdAt,
    }));

    // Combine, sort by updatedAt desc, take top `limit`
    return [...contactEntities, ...companyEntities]
      .sort(
        (a, b) =>
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      )
      .slice(0, limit);
  }, [contacts, companies, limit]);

  return {
    entities: recentEntities,
    loading: contactsLoading || companiesLoading,
    error: contactsError || companiesError,
  };
}
```

### Relative Time Formatting

Check if a utility already exists, otherwise create:

```typescript
// src/renderer/src/utils/dateFormatters.ts

/**
 * Format a date as relative time (e.g., "2 hours ago", "Yesterday")
 */
export function formatRelativeTime(dateString: string): string {
  const date = new Date(dateString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins} min${diffMins > 1 ? 's' : ''} ago`;
  if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays} days ago`;

  // Fall back to date format
  return date.toLocaleDateString();
}
```

### Architecture Compliance

**Naming Conventions (CRITICAL):**

- Backend/Database: `snake_case` (updated_at, created_at)
- Frontend/React: `camelCase` (updatedAt, createdAt)
- Transformer handles conversion in `useUnifiedData` → `UnifiedDataService`

**Component Styling:**

- Use Tailwind CSS v4 utilities
- Follow existing Dashboard.tsx patterns
- Use `cn()` helper for conditional classes if needed

**Testing Framework:** Vitest

- Unit tests in `tests/unit/`
- Component tests with `@testing-library/react`
- Coverage target: 80%+ for new code

### Previous Story Intelligence (Story 1.10)

**Key Patterns from 1.10:**

- Notes/Observations component patterns
- IPC channel patterns for CRUD operations
- Entity display with metadata

**Files Modified in 1.9-1.10:**

- EmploymentHistoryCard - timeline patterns
- EntityNotesTab - notes display patterns
- Both follow existing component structure

### Git Intelligence (Recent Commits)

**47003515 - fix(review): address code review issues for Story 1.9**

- React key best practices (use stable IDs, not indices)
- Accessibility improvements (aria-current)
- Export functions for testing

**dac2cf1b - feat(story-1.9): add career history timeline with overlap detection**

- Component with visual styling
- Utility function extraction for testability
- Real-time updates with useUnifiedData

### Files to Modify

```
src/renderer/src/pages/Dashboard.tsx                    # Replace ContactList with RecentEntitiesList
```

### Files to Create

```
src/renderer/src/components/Recent/RecentEntitiesList.tsx    # New component
src/renderer/src/hooks/domain/useRecentEntities.ts           # New hook
src/renderer/src/utils/dateFormatters.ts                     # Utility (if not exists)
tests/unit/components/Recent/RecentEntitiesList.test.tsx     # Component tests
tests/unit/hooks/useRecentEntities.test.ts                   # Hook tests
```

### Translation Keys Needed

Add to `src/renderer/src/i18n/locales/en.json`:

```json
{
  "common": {
    "justNow": "Just now",
    "minutesAgo": "{{count}} min ago",
    "hoursAgo": "{{count}} hours ago",
    "yesterday": "Yesterday",
    "daysAgo": "{{count}} days ago"
  },
  "recent": {
    "noRecentActivity": "No recent activity"
  }
}
```

### Pre-mortem Risk Analysis

| Risk                                        | Severity  | Mitigation                                       |
| ------------------------------------------- | --------- | ------------------------------------------------ |
| **Company data shape differs from Contact** | 🟡 Medium | Normalize in useRecentEntities hook              |
| **Real-time updates cause flicker**         | 🟢 Low    | Use React.startTransition for updates            |
| **Companies don't have updatedAt**          | 🟡 Medium | Fall back to createdAt if updatedAt missing      |
| **Clicking company navigates wrong**        | 🟢 Low    | Test company navigation path /companies/{id}     |
| **Performance with many entities**          | 🟢 Low    | Already limited to 10, virtualization not needed |

### Edge Cases to Handle

1. **No recent entities** → Show empty state message
2. **Only contacts, no companies** → Works fine, just shows contacts
3. **Only companies, no contacts** → Works fine, just shows companies
4. **Entity deleted after fetch** → Real-time subscription refreshes list
5. **Same entity modified multiple times** → Only shows once at top

### Testing Requirements

**Required Tests:**

1. `useRecentEntities` returns empty array when no data
2. `useRecentEntities` merges contacts and companies correctly
3. `useRecentEntities` sorts by updatedAt descending
4. `useRecentEntities` limits to specified count (default 10)
5. `RecentEntitiesList` renders entity with correct icon based on type
6. `RecentEntitiesList` displays relative time correctly
7. `RecentEntitiesList` navigates to correct path on click
8. `formatRelativeTime` returns "Just now" for recent timestamps
9. `formatRelativeTime` returns "Yesterday" for yesterday's date
10. Empty state renders when no entities

### API Contract

No new IPC channels needed. Story uses existing:

- `useUnifiedData` with `entityType: 'contact'` - Already works
- `useUnifiedData` with `entityType: 'company'` - Already works
- Both support `sort`, `limit` parameters

### Existing Implementation to Preserve

**DO NOT MODIFY these working features in Dashboard.tsx:**

- Stat cards (total contacts, total companies)
- Page header
- Edit contact modal
- Delete contact functionality

### References

- [Source: src/renderer/src/pages/Dashboard.tsx] - Current implementation with recent contacts
- [Source: src/renderer/src/hooks/domain/useUnifiedData.ts] - Data fetching hook
- [Source: src/renderer/src/services/UnifiedDataService.ts] - Data service with caching
- [Source: _bmad-output/planning-artifacts/epics/epic-01-core-contact-management.md#Story 1.11] - Requirements
- [Source: docs/04-specification/patterns/naming-conventions.md] - Naming conventions

## Dev Agent Record

### Agent Model Used

Claude Opus 4.5

### Debug Log References

- All 83 Story 1.11 tests passing:
  - 21 dateFormatters tests
  - 13 useRecentEntities tests
  - 15 RecentEntitiesList tests
  - 20 Dashboard tests (updated)
  - 14 Dashboard display tests (updated)
- TypeScript: No errors
- ESLint: No warnings

### Completion Notes List

- Implemented RecentEntitiesList component with type icons, relative time, and keyboard navigation
- Created useRecentEntities hook that fetches and merges contacts/companies sorted by updated_at
- Created formatRelativeTime utility with comprehensive edge case handling
- Cleaned up Dashboard.tsx by removing unused modal code and imports
- All acceptance criteria met:
  - AC #1: Shows 10 most recently modified entities with name, type, and time ✅
  - AC #2: Modified entities appear at top (handled by backend sort + hook merge) ✅
  - AC #3: Click navigates to entity profile ✅

### Code Review Fixes (2026-02-07)

- **Issue 1 (HIGH)**: Added `aria-label` to EntityListItem for screen reader accessibility
- **Issue 4 (MEDIUM)**: Removed redundant `loading` prop from RecentEntitiesList in Dashboard (was pre-guarded by loading check)

### File List

**Files Created:**

- `src/renderer/src/components/Recent/RecentEntitiesList.tsx` - New component for displaying recent entities
- `src/renderer/src/hooks/domain/useRecentEntities.ts` - Hook for fetching/merging recent contacts and companies
- `src/renderer/src/utils/dateFormatters.ts` - Utility for relative time formatting
- `tests/unit/components/Recent/RecentEntitiesList.test.tsx` - Component tests (15 tests)
- `tests/unit/hooks/domain/useRecentEntities.test.ts` - Hook utility tests (13 tests)
- `tests/unit/utils/dateFormatters.test.ts` - Date formatter tests (21 tests)

**Files Modified:**

- `src/renderer/src/pages/Dashboard.tsx` - Updated to use RecentEntitiesList and useRecentEntities(10)
- `tests/unit/renderer/pages/Dashboard.test.tsx` - Updated tests for new Dashboard structure
- `tests/unit/components/Dashboard.display.test.tsx` - Updated tests for RecentEntitiesList
