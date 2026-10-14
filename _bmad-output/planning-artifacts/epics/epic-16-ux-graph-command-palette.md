---
epicNumber: 16
title: 'UX Graph Experience & Enhanced Command Palette'
status: 'validated'
dependencies: []
sourceFile: 'archive/epics-monolith-backup-2026-04-26.md'
---

## Epic 16: UX Graph Experience & Enhanced Command Palette

Users can explore a rich knowledge graph with Contact, Company, and Tag nodes, control graph filters from a dedicated sidebar, and use an enhanced command palette with semantic search and quick contact creation.

**FRs covered:** FR54, FR62, FR66, FR7 (extends Epics 3, 7, 11, 14)

### Story 16.1: Graph Data Model — Tags & Employment Visualization

As a PersonalFlow user,
I want the knowledge graph to display contacts, companies, and tags with current/past employment links,
So that I can visually explore my professional network and tag-based groupings.

**Acceptance Criteria:**

**Given** the graph loads in showAll mode
**When** data is fetched
**Then** Contact, Company, AND Tag entities are all loaded and rendered as nodes
**And** each type has its designated color (Contact=#3b82f6, Company=#10b981, Tag=#ec4899)

**Given** a contact has a `works_at` relation with `is_current=true`
**When** the graph renders
**Then** the edge is displayed as a solid line between the contact and company nodes

**Given** a contact has a `works_at` relation with `is_current=false`
**When** the graph renders
**Then** the edge is displayed as a dashed/dimmed line indicating past employment

**Given** a contact has `tagged_with` relations to Tag entities
**When** the graph renders
**Then** edges connect the contact node to the Tag node(s) with the tag's color

**Given** the user selects a tag (via sidebar tag filter)
**When** the graph re-renders
**Then** only entities connected to that tag via `tagged_with` are shown
**And** only `tagged_with` edges are visible (all employment and other edges hidden)
**And** the tag node itself is visible in the center

**Given** the user deselects all tags
**When** the graph re-renders
**Then** the full graph is restored with all entity types and edge types visible

**Given** the `GraphFilterPanel` relation type list
**When** it renders
**Then** the tag relation is listed as `tagged_with` (not `has_tag`)

### Story 16.2: Toolbar Parity Between Classic and Graph Modes

As a PersonalFlow user,
I want the toolbar to look and behave identically in both Classic and Graph modes,
So that I can access search, AI assistant, and sidebar controls regardless of which mode I'm in.

**Acceptance Criteria:**

**Given** the user is in Graph mode
**When** the toolbar renders
**Then** the Command Palette trigger button (Search icon + "Search or create..." + Cmd+K) is visible in the center zone

**Given** the user is in Graph mode
**When** they press Cmd+K
**Then** the Command Palette opens (not the graph search overlay)

**Given** the user is in Graph mode
**When** the toolbar renders
**Then** the AI Assistant toggle button (Brain icon) is visible in the right zone

**Given** the user is in Graph mode
**When** they click the Command Palette trigger
**Then** the `CommandPalette` component opens with full search functionality

**Given** the sidebar is collapsed in Graph mode
**When** the toolbar renders
**Then** the sidebar open button (Menu icon) is visible in the left zone

### Story 16.3: Graph Mode Sidebar with Stats & Controls

As a PersonalFlow user,
I want a collapsible sidebar in Graph mode showing graph statistics and filter controls,
So that I can see at a glance how many nodes and links exist and quickly adjust graph filters.

**Acceptance Criteria:**

**Given** the user enters Graph mode
**When** the layout renders
**Then** a sidebar appears on the left with the PersonalFlow logo header, matching the Classic sidebar's visual style (bg-sidebar, same widths)

**Given** the sidebar is expanded (w-64)
**When** it renders
**Then** it displays: node count, edge count, entity type breakdown (Contact/Company/Tag counts with colored dots), degree selector (1/2/3 buttons), relation type toggles, and tag filter chips

**Given** the sidebar is collapsed (w-16)
**When** it renders
**Then** it displays: the logo and compact stat numbers (node count, edge count)

**Given** the user clicks the collapse/expand toggle
**When** the sidebar transitions
**Then** the state persists in localStorage (same key as Classic sidebar)

**Given** the user changes the degree selector in the sidebar
**When** a degree button is clicked
**Then** `uiStore.graphMode.degrees` is updated
**And** the graph re-renders with the new degree

**Given** the user toggles a relation type in the sidebar
**When** a relation chip is clicked
**Then** `uiStore.graphMode.selectedRelations` is updated
**And** the graph filters accordingly

**Given** the user clicks a tag chip in the sidebar
**When** the tag filter activates
**Then** `uiStore.graphMode.selectedTags` is updated
**And** the graph shows only tagged entities with `tagged_with` edges (per Story 16.1 AC#5)

**Given** graph data loads or changes
**When** the `KnowledgeGraphView` renders
**Then** graph stats (nodeCount, edgeCount, entityTypeCounts, availableTags) are pushed to `uiStore.graphMode.graphStats`

### Story 16.4: Enhanced Command Palette — Unified Search, Slash Commands & Recent Activity

As a PersonalFlow user,
I want a command palette that searches contacts and companies, supports slash commands for quick actions, and shows recent activity,
So that I can find, create, and navigate to anything in my CRM from a single keyboard-driven interface.

**Acceptance Criteria:**

**Opening & Focus**

**Given** I am anywhere in the application
**When** I press Ctrl+K (or Cmd+K on Mac) or click the toolbar search trigger
**Then** the command palette opens with a translucent backdrop (bg-black/20, backdrop-blur)
**And** the search input is immediately focused with a visible blinking cursor and no focus ring/border (clean, borderless input)
**And** the placeholder reads "Search contacts, companies or type / for commands..."

**Default View (Empty Input)**

**Given** the command palette is open and the input is empty
**When** the palette renders its default state
**Then** it shows two sections:

1. **Commands** — a curated list of command examples: `/create contact` (Plus icon, "New" badge), `/create company` (Plus icon, "New" badge), `/recent` (Clock icon, "View" badge), `/activity` (Activity icon, "View" badge)
2. **Recent Updates** — the 2 most recently created or modified entities (contact or company), each showing an activity icon, entity name, action summary (e.g., "Updated contact details"), and relative timestamp (e.g., "6h ago")

**Given** the user hovers over any item (command, search result, or recent entry)
**When** the mouse enters the item
**Then** the item is visually highlighted (hover background)
**And** all items are clickable — clicking executes the item's action

**Unified Search (Contacts + Companies)**

**Given** the user types a query (1+ characters, not starting with `/`)
**When** results are returned from fullText search
**Then** matching contacts are shown under a "Contacts" header with avatar, name, company, and role
**And** matching companies are shown under a "Companies" header with icon, name, and industry
**And** results are keyboard-navigable with arrow keys; Enter navigates to the selected entity

**Given** the user types a query with 3+ characters
**When** fullText search returns zero results
**Then** a semantic search is automatically triggered via `window.kg.search.semantic()` for both Contact and Company entity types
**And** results are displayed under a "Similar matches" header

**Given** both fullText and semantic search return zero results
**When** the empty state renders
**Then** it shows "No results for '{query}'"
**And** quick-create actions: "Create new contact" (UserPlus icon) and "Create new company" (Building2 icon)

**Quick Create from Search**

**Given** the user clicks "Create new contact" from the no-results state
**When** the action executes
**Then** the palette closes and the ContactModal opens pre-populated: if query contains `@` → email field; if query contains a space → first name + last name; otherwise → first name

**Given** the user clicks "Create new company" from the no-results state
**When** the action executes
**Then** the palette closes and the CompanyModal opens pre-populated with the query as the company name

**Slash Commands (/ prefix)**

**Given** the command palette is open
**When** the user types `/`
**Then** a "Commands" section appears listing all available commands filtered to match:
| Command | Icon | Badge | Action |
|---------|------|-------|--------|
| `/create contact` | Plus | New | Opens ContactModal |
| `/create company` | Plus | New | Opens CompanyModal |
| `/recent` | Clock | View | Shows recent entity updates |
| `/activity` | Activity | View | Shows recent user activity feed |

**Given** the user types `/cre`
**When** the filtered commands render
**Then** only commands matching the partial input are shown (e.g., `/create contact`, `/create company`)
**And** the first matching command is auto-highlighted for Enter selection

**Given** the user selects `/create contact`
**When** the command executes
**Then** the palette closes and the ContactModal opens (not navigation to /contacts page)

**Given** the user selects `/create company`
**When** the command executes
**Then** the palette closes and the CompanyModal opens

**Keyboard & Dismissal**

**Given** the command palette is open
**When** the user presses Escape or clicks outside the palette
**Then** the palette closes without any action

**Given** the user navigates results with arrow keys
**When** they press Enter on a highlighted item
**Then** the corresponding action executes (navigate to entity, run command, or trigger create)

**Implementation Notes:**

- Migrate command prefix from `>` to `/` in `useCommandPaletteLogic.ts` (update `isCommandMode` check and `COMMANDS` array)
- Extend fullText search to include `Company` entity type alongside `Contact`
- Add `/recent` and `/activity` as new command entries — `/recent` reuses the existing recent entries logic; `/activity` queries recently modified entities via `window.kg.invoke('kg:search:fullText', { ... })` sorted by `updated_at`
- Default view (empty input): show command examples + 2 most recent updates (limit the existing `recentEntries` to 2)
- Ensure `autoFocus` on the input element with `caret-color` visible for blinking cursor; remove focus ring/border (`focus:ring-0 focus:outline-none border-none`)
- All items must have hover styles (`hover:bg-accent` or similar) and be fully clickable
- Update i18n keys under `commandPalette.commands.*` namespace
- Update placeholder i18n key to reflect "type / for commands" wording

---
