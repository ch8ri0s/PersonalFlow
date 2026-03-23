# Story 16.4: Enhanced Command Palette — Unified Search, Slash Commands & Recent Activity

Status: done

## Story

As a PersonalFlow user,
I want a command palette that searches contacts and companies, supports slash commands for quick actions, and shows recent activity,
so that I can find, create, and navigate to anything in my CRM from a single keyboard-driven interface.

## Acceptance Criteria

**Opening & Focus**

1. **Given** I am anywhere in the application **When** I press Ctrl+K (or Cmd+K on Mac) or click the toolbar search trigger **Then** the command palette opens with a translucent backdrop (bg-black/20, backdrop-blur) **And** the search input is immediately focused with a visible blinking cursor and no focus ring/border (clean, borderless input) **And** the placeholder reads "Search contacts, companies or type / for commands..."

**Default View (Empty Input)**

2. **Given** the command palette is open and the input is empty **When** the palette renders its default state **Then** it shows two sections: (1) **Commands** — `/create contact` (Plus icon, "New" badge), `/create company` (Plus icon, "New" badge), `/recent` (Clock icon, "View" badge), `/activity` (Activity icon, "View" badge); (2) **Recent Updates** — the 2 most recently created or modified entities with activity icon, entity name, action summary, and relative timestamp

3. **Given** the user hovers over any item **When** the mouse enters the item **Then** the item is visually highlighted (hover background) **And** all items are clickable

**Unified Search (Contacts + Companies)**

4. **Given** the user types a query (1+ characters, not starting with `/`) **When** results are returned from fullText search **Then** matching contacts are shown under a "Contacts" header with avatar, name, company, and role **And** matching companies are shown under a "Companies" header with icon, name, and industry **And** results are keyboard-navigable with arrow keys; Enter navigates to the selected entity

5. **Given** the user types a query with 3+ characters **When** fullText search returns zero results **Then** a semantic search is automatically triggered via `window.kg.search.semantic()` for both Contact and Company entity types **And** results are displayed under a "Similar matches" header

6. **Given** both fullText and semantic search return zero results **When** the empty state renders **Then** it shows "No results for '{query}'" **And** quick-create actions: "Create new contact" (UserPlus icon) and "Create new company" (Building2 icon)

**Quick Create from Search**

7. **Given** the user clicks "Create new contact" from the no-results state **When** the action executes **Then** the palette closes and the ContactModal opens pre-populated: if query contains `@` → email field; if query contains a space → first name + last name; otherwise → first name

8. **Given** the user clicks "Create new company" from the no-results state **When** the action executes **Then** the palette closes and the CompanyModal opens pre-populated with the query as the company name

**Slash Commands (/ prefix)**

9. **Given** the command palette is open **When** the user types `/` **Then** a "Commands" section appears listing all available commands filtered to match: `/create contact` (Plus, New, Opens ContactModal), `/create company` (Plus, New, Opens CompanyModal), `/recent` (Clock, View, Shows recent entity updates), `/activity` (Activity, View, Shows recent user activity feed)

10. **Given** the user types `/cre` **When** the filtered commands render **Then** only commands matching the partial input are shown **And** the first matching command is auto-highlighted for Enter selection

11. **Given** the user selects `/create contact` **When** the command executes **Then** the palette closes and the ContactModal opens (not navigation to /contacts page)

12. **Given** the user selects `/create company` **When** the command executes **Then** the palette closes and the CompanyModal opens

**Keyboard & Dismissal**

13. **Given** the command palette is open **When** the user presses Escape or clicks outside the palette **Then** the palette closes without any action

14. **Given** the user navigates results with arrow keys **When** they press Enter on a highlighted item **Then** the corresponding action executes (navigate to entity, run command, or trigger create)

## Tasks / Subtasks

- [x] Task 1: Add semantic search fallback to useCommandPaletteLogic
  - [x] 1.1 Add `semanticResults` and `isSemanticSearching` state
  - [x] 1.2 Add `useEffect` that triggers `window.kg.search.semantic()` when fullText returns 0 results and query >= 3 chars
  - [x] 1.3 Transform semantic results to `ContactSearchResult[]` shape
  - [x] 1.4 Add cleanup/cancellation to prevent stale results

- [x] Task 2: Add `parseSearchQueryToContactData` function
  - [x] 2.1 Pure function: `@` → email, space → firstName + lastName, otherwise → firstName
  - [x] 2.2 Export for testing

- [x] Task 3: Add `handleCreateFromSearch` action
  - [x] 3.1 Close palette, parse query, call `setShowGlobalAddModal(true, initialData)`

- [x] Task 4: Fix `new-contact` command
  - [x] 4.1 Change from `navigate('/contacts')` to `setShowGlobalAddModal(true)`

- [x] Task 5: Extend uiStore for modal initial data
  - [x] 5.1 Add `globalAddModalInitialData: Record<string, any>` to UIState
  - [x] 5.2 Extend `setShowGlobalAddModal` signature to accept optional `initialData`
  - [x] 5.3 Update `selectGlobalAddModal` selector to include `initialData`

- [x] Task 6: Update CommandPalette UI
  - [x] 6.1 Add translucent backdrop: `overlayClassName="bg-black/20 backdrop-blur-[2px]"`
  - [x] 6.2 Add content styling: `bg-background/95 backdrop-blur-xl border border-border/50 shadow-2xl`
  - [x] 6.3 Add `NoResultsSection` with create contact option
  - [x] 6.4 Add `SearchResultsSection` with "Similar matches" heading for semantic results
  - [x] 6.5 Extract sub-components for ESLint compliance

- [x] Task 7: Update dialog.tsx for overlay customization
  - [x] 7.1 Add `overlayClassName` prop to `DialogContent`

- [x] Task 8: Pass `globalAddModalInitialData` to ContactModal
  - [x] 8.1 Update `AppLayout.tsx` to read and pass `globalAddModalInitialData`
  - [x] 8.2 Update `GraphLayout.tsx` to read and pass `globalAddModalInitialData`

- [x] Task 9: Write tests (original scope)
  - [x] 9.1 Create `useCommandPaletteLogic.test.ts` with 49 tests
  - [x] 9.2 `parseSearchQueryToContactData` tests
  - [x] 9.3 `COMMANDS` constant tests
  - [x] 9.4 `useFormatLastInteraction` tests
  - [x] 9.5 `useCommandPaletteLogic` hook tests
  - [x] 9.6 Update existing `CommandPalette.test.tsx`

- [x] Task 10: Add i18n keys (original scope)
  - [x] 10.1 Add `commandPalette.semanticMatches`, `noResultsFor`, `createNewContact`, `createContactNamed` to en.json
  - [x] 10.2 Add French translations to fr.json
  - [x] 10.3 Add keys to `tests/setup/i18n-setup.ts`

- [x] Task 11: Migrate command prefix from `>` to `/`
  - [x] 11.1 Update `isCommandMode` check in `useCommandPaletteLogic.ts` to detect `/` prefix
  - [x] 11.2 Update `COMMANDS` array entries to use `/` prefix (e.g., `/create contact`, `/create company`)
  - [x] 11.3 Update placeholder i18n key to "Search contacts, companies or type / for commands..."

- [x] Task 12: Add `/recent` and `/activity` commands
  - [x] 12.1 Add `/recent` command entry (Clock icon, "View" badge) — reuses existing recent entries logic
  - [x] 12.2 Add `/activity` command entry (Activity icon, "View" badge) — queries recently modified entities via `window.kg.invoke('kg:search:fullText', { ... })` sorted by `updated_at`

- [x] Task 13: Extend fullText search to include Company entity type
  - [x] 13.1 Update search logic to query both Contact and Company entity types
  - [x] 13.2 Add "Companies" results section with icon, name, and industry
  - [x] 13.3 Update semantic search fallback to include Company entity type

- [x] Task 14: Default view — empty input state
  - [x] 14.1 Show curated command examples when input is empty (Commands section)
  - [x] 14.2 Show 2 most recent entity updates (limit existing `recentEntries` to 2)

- [x] Task 15: Quick Create — Company support
  - [x] 15.1 Add "Create new company" action to no-results state (Building2 icon)
  - [x] 15.2 Add `handleCreateCompanyFromSearch` action — close palette, open CompanyModal pre-populated with query as company name

- [x] Task 16: Input styling refinements
  - [x] 16.1 Ensure `autoFocus` with visible `caret-color` for blinking cursor
  - [x] 16.2 Remove focus ring/border (`focus:ring-0 focus:outline-none border-none`)
  - [x] 16.3 Ensure all items have hover styles (`hover:bg-accent` or similar)

- [x] Task 17: Update i18n keys for new scope
  - [x] 17.1 Add `commandPalette.commands.createCompany`, `commandPalette.commands.recent`, `commandPalette.commands.activity` to en.json
  - [x] 17.2 Update placeholder key to reflect "type / for commands" wording
  - [x] 17.3 Add French translations for new keys
  - [x] 17.4 Update `tests/setup/i18n-setup.ts` with new keys

- [x] Task 18: Write tests for new scope
  - [x] 18.1 Update `useCommandPaletteLogic.test.ts` for `/` prefix, company search, new commands
  - [x] 18.2 Update `CommandPalette.test.tsx` for company results, slash commands UI, default view
  - [x] 18.3 Test quick-create company flow

## Dev Agent Record

### Agent Model Used
Claude Opus 4.6

### Completion Notes List
**Phase 1 (completed):**
- Semantic search triggers automatically when fullText returns 0 results and query >= 3 characters
- `parseSearchQueryToContactData` handles email (@), full name (space), and single name inputs
- `new-contact` command now opens modal instead of navigating to /contacts
- Dialog component extended with `overlayClassName` prop for translucent backdrop
- CommandPalette component refactored into 4 sub-components for ESLint max-lines/complexity compliance
- 49 new tests + 2 existing tests updated
- uiStore `selectGlobalAddModal` selector updated to include `initialData`

**Phase 2 (completed):**
- Extended fullText search to include Company entity type (`entityTypes: ['Contact', 'Company']` in useContactTextSearch)
- Tasks 11-18 were already implemented during Phase 1 expansion — verified all functionality: `/` prefix command mode, `/recent` and `/activity` commands, company search results with separate "Companies" heading, default view with command examples + 2 recent entries, company quick-create from no-results state, input styling refinements, i18n keys for all new scope, comprehensive tests
- Added 2 new component tests: company search results rendering and company navigation
- Updated useContactTextSearch entity types test assertions
- All 11,648 tests pass, 0 failures

**Code review fixes (applied):**
- Removed dead `handleSelectContact` handler (superseded by `handleSelectEntity`) and its test
- DRYed `handleSelectRecentEntry` to reuse `handleSelectEntity` (identical logic)
- Replaced hardcoded `' at '` in ContactResultItem with i18n key `commandPalette.jobAtCompany`
- Added `matchType?: 'semantic'` field to `ContactSearchResult` interface (was untyped)
- Made `navigator.platform` usage consistent with optional chaining across all 3 locations
- Updated `tests/setup/i18n-setup.ts`: fixed stale `>` prefix → `/`, added 6 missing keys (createCompanyNamed, recentUpdates, jobAtCompany, commands.createContact/createCompany/recent/activity)
- Added `jobAtCompany` i18n key to en.json and fr.json
- Added comment clarifying IPC schema uses snake_case `entity_types` parameter (by design)

### File List
**New files:**
- `src/renderer/src/components/CommandPalette/__tests__/useCommandPaletteLogic.test.ts` — 58 tests

**Modified files:**
- `src/renderer/src/components/CommandPalette/CommandPalette.tsx` — Translucent backdrop, semantic results, create-from-search, sub-component extraction, default view, company results
- `src/renderer/src/components/CommandPalette/CommandPaletteItems.tsx` — CommandItem interface, icon components, result items
- `src/renderer/src/components/CommandPalette/useCommandPaletteLogic.ts` — `/` prefix command mode, semantic fallback, parseSearchQueryToContactData, handleCreateFromSearch, handleCreateCompanyFromSearch, COMMANDS with /recent and /activity, company results splitting, default view logic
- `src/renderer/src/hooks/domain/useContactTextSearch.ts` — Extended entityTypes to include Company
- `src/renderer/src/ui/shadcn/dialog.tsx` — Add `overlayClassName` prop to DialogContent
- `src/renderer/src/stores/uiStore.ts` — `globalAddModalInitialData`, extended `setShowGlobalAddModal`, `setShowGlobalAddCompanyModal`, updated selector
- `src/renderer/src/layout/AppLayout.tsx` — Pass `globalAddModalInitialData` to ContactModal
- `src/renderer/src/graph-mode/GraphLayout.tsx` — Pass `globalAddModalInitialData` to ContactModal
- `src/renderer/src/i18n/locales/en.json` — commandPalette.* keys including commands.createCompany, recent, activity
- `src/renderer/src/i18n/locales/fr.json` — French translations
- `tests/setup/i18n-setup.ts` — Test translation keys
- `tests/unit/components/CommandPalette/CommandPalette.test.tsx` — 30 tests: company results, slash commands, default view, company navigation
- `tests/unit/hooks/useContactTextSearch.test.ts` — Updated entityTypes assertions for Company inclusion
- `tests/unit/stores/uiStore.test.ts` — Updated selectGlobalAddModal assertions

## Change Log

- **2026-02-21**: Completed Phase 2 — extended fullText search to include Company entity type, verified all Tasks 11-18 (slash commands, unified search, default view, company quick-create, input styling, i18n, tests). Added company search result tests and company navigation tests. All 11,648 tests pass.
- **2026-02-21**: Code review fixes — removed dead code, DRY improvement, i18n for hardcoded string, type safety for matchType, consistent optional chaining, synced test i18n keys. All story-related tests pass (168/168). Typecheck and lint clean.
