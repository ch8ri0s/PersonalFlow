# Story 7.4: View Graph Statistics

Status: deferred

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want to see statistics about my Knowledge Graph,
so that I can understand the size and growth of my network.

## Acceptance Criteria

**AC1: Display Entity Counts**

- **Given** I am on the dashboard or statistics section
- **When** I view graph statistics
- **Then** I see total entity count broken down by type (contacts, companies, emails, phones)
- **And** I see total relationship count
- **And** I see observation count

**AC2: Type Breakdown**

- **Given** I view statistics
- **When** the counts are displayed
- **Then** I see a breakdown by entity type (e.g., "247 contacts, 43 companies")

**AC3: Growth Indicators**

- **Given** I have been using the app over time
- **When** I view statistics
- **Then** I see growth indicators (e.g., "+12 contacts this month")

**AC4: Navigable Statistics**

- **Given** statistics are displayed
- **When** I click on a statistic
- **Then** I navigate to the relevant list (e.g., clicking contacts count opens contact list)

## Tasks / Subtasks

- [ ] Task 1: Backend - Add graph statistics query (AC: #1, #2)
  - [ ] 1.1: Add `getGraphStatistics()` method to EntityService or SearchService
  - [ ] 1.2: Query `entities` table: `SELECT type, COUNT(*) FROM entities WHERE is_current = 1 GROUP BY type`
  - [ ] 1.3: Query `relations` table: `SELECT COUNT(*) FROM relations WHERE is_current = 1`
  - [ ] 1.4: Query `observations` table: `SELECT COUNT(*) FROM observations`
  - [ ] 1.5: Add IPC handler `search:graph-statistics` in searchHandlers.ts

- [ ] Task 2: Backend - Growth indicators query (AC: #3)
  - [ ] 2.1: Add `getGrowthIndicators(period: 'week' | 'month')` method
  - [ ] 2.2: Query entities created in the last period: `WHERE created_at >= date('now', '-30 days')`
  - [ ] 2.3: Return delta counts per entity type

- [ ] Task 3: Frontend - GraphStatisticsPanel component (AC: #1, #2, #3)
  - [ ] 3.1: Create `GraphStatisticsPanel.tsx` in `src/renderer/src/components/settings/panels/` or a dashboard component
  - [ ] 3.2: Display entity counts in card grid (Contact count, Company count, Relationship count, Observation count)
  - [ ] 3.3: Show growth indicators as "+N this month" badges
  - [ ] 3.4: Use lucide icons for each entity type
  - [ ] 3.5: Add loading skeleton state

- [ ] Task 4: Frontend - Navigation from statistics (AC: #4)
  - [ ] 4.1: Make statistic cards clickable with cursor pointer
  - [ ] 4.2: Navigate to contacts list on contact count click
  - [ ] 4.3: Navigate to companies list on company count click
  - [ ] 4.4: Add hover effect for interactive feedback

- [ ] Task 5: Wire statistics into Settings or Dashboard (AC: All)
  - [ ] 5.1: Add statistics panel to Settings page or create dashboard section
  - [ ] 5.2: Create `useGraphStatistics` hook for data fetching
  - [ ] 5.3: Add i18n keys for all statistic labels and growth text

- [ ] Task 6: Testing (AC: All)
  - [ ] 6.1: Unit test backend `getGraphStatistics()` returns correct counts
  - [ ] 6.2: Unit test growth indicators calculation
  - [ ] 6.3: Component test GraphStatisticsPanel renders counts
  - [ ] 6.4: Component test click navigation works
  - [ ] 6.5: Add i18n keys to `tests/setup/vitest.setup.ts`

## Dev Notes

### Existing Infrastructure

| Component        | Path                                               | Purpose                   |
| ---------------- | -------------------------------------------------- | ------------------------- |
| `EntityService`  | `src/services/kg/EntityServiceFacade.ts`           | Entity queries via KG     |
| `SearchService`  | `src/services/kg/SearchServiceFacade.ts`           | Search and statistics     |
| `searchHandlers` | `src/electron/handlers/migrated/searchHandlers.ts` | IPC for search operations |
| KG Schema        | `entities`, `relations`, `observations` tables     | 3 core tables to query    |

### Architecture Notes

- Backend: `snake_case` (`entity_count`, `relation_count`), Frontend: `camelCase` (`entityCount`)
- Use existing `entities` table with `is_current = 1` filter for active entities
- Statistics should be efficient - use COUNT queries with GROUP BY, not loading all entities
- Growth calculation uses `created_at` column on entities table
- IPC channel naming: `search:graph-statistics` (follows `{domain}:{action}` pattern)

### Performance Considerations

- Statistics queries should be fast (<100ms) with existing indexes
- Consider caching statistics with short TTL if performance is a concern
- Don't load full entities - only use aggregate COUNT queries

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-07-settings-preferences-updates.md#Story 7.4]
- [Source: docs/04-specification/02-data-architecture.md - KG schema]
- [FR66: Users can view graph statistics]

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (claude-opus-4-6)

### Completion Notes List

- Pure aggregate queries on KG tables - no full entity loading
- Growth indicators use created_at timestamps
- Navigable statistics for quick access to entity lists

### File List

_To be filled during implementation_
