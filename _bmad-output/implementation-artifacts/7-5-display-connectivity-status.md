# Story 7.5: Display Connectivity Status

Status: deferred

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want to see my network connectivity status,
so that I know which features are available.

## Acceptance Criteria

**AC1: Online State (Default)**

- **Given** I am using the app
- **When** I am online
- **Then** I see no indicator or a subtle online indicator (online is default state)

**AC2: Offline Detection**

- **Given** I lose network connectivity
- **When** the app detects offline status
- **Then** I see an "Offline" indicator in the status area (sidebar or header)
- **And** integration features show as unavailable

**AC3: Offline Tooltip**

- **Given** I am offline
- **When** I hover over the offline indicator
- **Then** I see a tooltip explaining which features require connectivity (Gmail sync, LinkedIn enrichment)
- **And** I see which features work offline (CRUD, search, AI, graph traversal)

**AC4: Reconnection**

- **Given** connectivity is restored
- **When** the app detects the network
- **Then** the offline indicator disappears
- **And** a brief toast confirms "Back online"

## Tasks / Subtasks

- [ ] Task 1: Create connectivity detection hook (AC: #1, #2, #4)
  - [ ] 1.1: Create `useConnectivity` hook in `src/renderer/src/hooks/app/`
  - [ ] 1.2: Use `navigator.onLine` for initial state
  - [ ] 1.3: Listen to `window` `online`/`offline` events for real-time updates
  - [ ] 1.4: Optionally ping a known endpoint for more reliable detection
  - [ ] 1.5: Return `{ isOnline, isOffline }` state

- [ ] Task 2: Create ConnectivityIndicator component (AC: #1, #2, #3)
  - [ ] 2.1: Create `ConnectivityIndicator.tsx` in `src/renderer/src/components/`
  - [ ] 2.2: Show nothing or subtle green dot when online
  - [ ] 2.3: Show "Offline" badge with WifiOff icon when offline
  - [ ] 2.4: Add tooltip with feature availability breakdown
  - [ ] 2.5: Use i18n keys for all text

- [ ] Task 3: Integrate into app layout (AC: #1, #2)
  - [ ] 3.1: Add `ConnectivityIndicator` to sidebar footer or app header
  - [ ] 3.2: Ensure it doesn't take excessive space in normal (online) state
  - [ ] 3.3: Use `aria-live="polite"` for screen reader announcement of status changes

- [ ] Task 4: Toast notification on reconnect (AC: #4)
  - [ ] 4.1: Show toast "Back online" when transitioning from offline to online
  - [ ] 4.2: Auto-dismiss after 3 seconds
  - [ ] 4.3: Don't show toast on initial app load (only on transition)

- [ ] Task 5: Testing (AC: All)
  - [ ] 5.1: Unit test `useConnectivity` hook responds to online/offline events
  - [ ] 5.2: Component test ConnectivityIndicator renders offline state
  - [ ] 5.3: Component test tooltip shows feature availability
  - [ ] 5.4: Unit test toast fires on offline->online transition only
  - [ ] 5.5: Add i18n keys to `tests/setup/vitest.setup.ts`

## Dev Notes

### Architecture Notes

- PersonalFlow is offline-first - all core features work without network
- Network is only needed for: Gmail sync, LinkedIn enrichment, auto-updates
- Core features that work offline: CRUD, search, AI (local Transformers.js), graph traversal, export
- Use `navigator.onLine` + event listeners (standard Web API, works in Electron renderer)
- No backend IPC needed - connectivity is a renderer-only concern

### Feature Availability When Offline

| Feature                | Offline     | Online Required |
| ---------------------- | ----------- | --------------- |
| Contact/Company CRUD   | Yes         | No              |
| Text & Semantic Search | Yes         | No              |
| Graph Traversal        | Yes         | No              |
| AI Entity Extraction   | Yes (local) | No              |
| Duplicate Detection    | Yes (local) | No              |
| Gmail Sync             | No          | Yes             |
| LinkedIn Enrichment    | No          | Yes             |
| Auto-Updates           | No          | Yes             |

### UI Placement

- Recommend: sidebar footer area or status bar
- Online: invisible or very subtle (don't waste space)
- Offline: small badge with icon, non-intrusive but visible

### Accessibility

- `aria-live="polite"` for status changes (screen reader compatible)
- Tooltip accessible via keyboard (Tab + focus)
- Don't use color alone to indicate status (use icon + text)

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-07-settings-preferences-updates.md#Story 7.5]
- [FR70: Connectivity status indication]
- [FR40: Offline operation for core features]

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (claude-opus-4-6)

### Completion Notes List

- Pure frontend feature - no backend IPC needed
- Uses standard Web API navigator.onLine + events
- Offline-first architecture means most features work without network

### File List

_To be filled during implementation_
