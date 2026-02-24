# Story 16.2: Toolbar Parity Between Classic and Graph Modes

Status: done

## Story

As a PersonalFlow user,
I want the toolbar to look and behave identically in both Classic and Graph modes,
so that I can access search, AI assistant, and sidebar controls regardless of which mode I'm in.

## Acceptance Criteria

1. **Given** the user is in Graph mode **When** the toolbar renders **Then** the Command Palette trigger button (Search icon + "Search or create..." + Cmd+K) is visible in the center zone

2. **Given** the user is in Graph mode **When** they press Cmd+K **Then** the Command Palette opens (not the graph search overlay)

3. **Given** the user is in Graph mode **When** the toolbar renders **Then** the AI Assistant toggle button (Brain icon) is visible in the right zone

4. **Given** the user is in Graph mode **When** they click the Command Palette trigger **Then** the `CommandPalette` component opens with full search functionality

5. **Given** the sidebar is collapsed in Graph mode **When** the toolbar renders **Then** the sidebar open button (Menu icon) is visible in the left zone

## Tasks / Subtasks

- [x] Task 1: Remove `!isGraphMode` guards from Toolbar
  - [x] 1.1 Remove `!isGraphMode` guard on AI toggle button rendering
  - [x] 1.2 Remove `!isGraphMode` guard on sidebar open button rendering
  - [x] 1.3 Remove unused `isGraphMode` variable

- [x] Task 2: Wire all toolbar props in GraphLayout
  - [x] 2.1 Import `useCommandPalette` hook and wire `onOpenCommandPalette`
  - [x] 2.2 Import `useSidebar` hook and wire `showSidebarOpenIcon`, `onSidebarOpen`
  - [x] 2.3 Wire `onToggleAiAssistant` and `aiAssistantOpen` from uiStore
  - [x] 2.4 Add `CommandPalette` component with `open`/`onOpenChange` state

- [x] Task 3: Fix Cmd+K to always open command palette
  - [x] 3.1 Remove graph search redirect from `useCommandPalette.ts` — always call `toggle()`
  - [x] 3.2 Remove unused `useUIStore` and `selectViewMode` imports

## Dev Agent Record

### Agent Model Used
Claude Opus 4.6

### Completion Notes List
- Toolbar now renders identically in both Classic and Graph modes
- Cmd+K always opens the command palette (no graph search redirect)
- GraphLayout wires all 16 Toolbar props (previously only 8)

### File List
**Modified files:**
- `src/renderer/src/components/Toolbar/Toolbar.tsx` — Remove `!isGraphMode` guards and unused variable
- `src/renderer/src/graph-mode/GraphLayout.tsx` — Wire all toolbar props, add CommandPalette, add sidebar hooks
- `src/renderer/src/hooks/ui/useCommandPalette.ts` — Always open command palette on Cmd+K
