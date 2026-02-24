# Story 16.3: Graph Mode Sidebar with Stats & Controls

Status: done

## Story

As a PersonalFlow user,
I want a collapsible sidebar in Graph mode showing graph statistics and filter controls,
so that I can see at a glance how many nodes and links exist and quickly adjust graph filters.

## Acceptance Criteria

1. **Given** the user enters Graph mode **When** the layout renders **Then** a sidebar appears on the left with the PersonalFlow logo header, matching the Classic sidebar's visual style (bg-sidebar, same widths)

2. **Given** the sidebar is expanded (w-64) **When** it renders **Then** it displays: node count, edge count, entity type breakdown (Contact/Company/Tag counts with colored dots), degree selector (1/2/3 buttons), relation type toggles, and tag filter chips

3. **Given** the sidebar is collapsed (w-16) **When** it renders **Then** it displays: the logo and compact stat numbers (node count, edge count)

4. **Given** the user clicks the collapse/expand toggle **When** the sidebar transitions **Then** the state persists in localStorage (same key as Classic sidebar)

5. **Given** the user changes the degree selector in the sidebar **When** a degree button is clicked **Then** `uiStore.graphMode.degrees` is updated **And** the graph re-renders with the new degree

6. **Given** the user toggles a relation type in the sidebar **When** a relation chip is clicked **Then** `uiStore.graphMode.selectedRelations` is updated **And** the graph filters accordingly

7. **Given** the user clicks a tag chip in the sidebar **When** the tag filter activates **Then** `uiStore.graphMode.selectedTags` is updated **And** the graph shows only tagged entities with `tagged_with` edges (per Story 16.1 AC#5)

8. **Given** graph data loads or changes **When** the `KnowledgeGraphView` renders **Then** graph stats (nodeCount, edgeCount, entityTypeCounts, availableTags) are pushed to `uiStore.graphMode.graphStats`

## Tasks / Subtasks

- [x] Task 1: Create GraphSidebar component
  - [x] 1.1 Create `GraphSidebar.tsx` with collapsed (w-16) and expanded (w-64) states
  - [x] 1.2 Collapsed view: logo, compact node/edge counts, tag filter active indicator (pink dot)
  - [x] 1.3 Expanded view: logo + brand name, stats section, degree selector, relation toggles, tag filter
  - [x] 1.4 Entity type breakdown with colored dots (Contact=#3b82f6, Company=#10b981, Tag=#ec4899)
  - [x] 1.5 Collapse/expand toggle buttons with ChevronsLeft/ChevronsRight icons

- [x] Task 2: Extract sub-components for ESLint compliance
  - [x] 2.1 Extract `CollapsedGraphSidebar` component
  - [x] 2.2 Extract `GraphStatsSection` component
  - [x] 2.3 Extract `DegreeSelector` component
  - [x] 2.4 Extract `RelationTypeToggles` component
  - [x] 2.5 Extract `TagFilter` component

- [x] Task 3: Integrate sidebar into GraphLayout
  - [x] 3.1 Import GraphSidebar in GraphLayout
  - [x] 3.2 Change layout to flex row with sidebar on left
  - [x] 3.3 Use `useSidebar` for collapse/expand persistence

- [x] Task 4: Export from sidebar index
  - [x] 4.1 Add `export { GraphSidebar } from './GraphSidebar'` to `sidebar/index.tsx`

- [x] Task 5: Write tests
  - [x] 5.1 Create `GraphSidebar.test.tsx` with 53 tests across 7 describe blocks
  - [x] 5.2 Collapsed state tests (8), expanded state tests (17)
  - [x] 5.3 Degree selector interactions (4), relation toggle interactions (6)
  - [x] 5.4 Tag toggle interactions (6), collapse/expand buttons (3)
  - [x] 5.5 Tag filter active indicator tests (5)

## Dev Agent Record

### Agent Model Used
Claude Opus 4.6

### Completion Notes List
- GraphSidebar component with 5 extracted sub-components for ESLint compliance
- 53 tests covering all states, interactions, and accessibility
- Sidebar uses same localStorage persistence as Classic sidebar via `useSidebar` hook
- Tag filter active indicator: pink dot in collapsed view, text label in expanded view

### File List
**New files:**
- `src/renderer/src/components/sidebar/GraphSidebar.tsx` — Graph mode sidebar with stats & controls
- `src/renderer/src/components/sidebar/__tests__/GraphSidebar.test.tsx` — 53 tests

**Modified files:**
- `src/renderer/src/components/sidebar/index.tsx` — Export GraphSidebar
- `src/renderer/src/graph-mode/GraphLayout.tsx` — Add GraphSidebar, flex row layout
