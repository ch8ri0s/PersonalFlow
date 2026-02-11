# Story 6.8: Offline Operation

Status: ready-for-dev

## Story

As a user,
I want all core features to work without internet,
So that I can use the app anywhere without connectivity.

## Acceptance Criteria

1. **Given** I have no network connectivity **When** I use the app **Then** contact CRUD, search, and graph traversal work normally **And** I see no error messages for core features

2. **Given** I am offline **When** I try to use integration features (Gmail sync) **Then** I see a clear message that this feature requires connectivity **And** the request is queued for when connectivity returns

3. **Given** I was offline and connectivity returns **When** the app detects the network **Then** queued operations resume automatically **And** I see a brief notification that sync is resuming

4. **Given** I am viewing my data **When** offline **Then** all locally stored data is fully accessible **And** AI features that use local models continue to work

## Tasks / Subtasks

- [ ] Task 1: Create NetworkStatusService (AC: #1, #2, #3)
  - [ ] 1.1: Create `src/services/NetworkStatusService.ts`
  - [ ] 1.2: Implement network status detection using Electron `net.isOnline()` and `online`/`offline` events
  - [ ] 1.3: Expose `isOnline()` method and `onStatusChange(callback)` event listener
  - [ ] 1.4: Add IPC handler `app:getNetworkStatus` in a utility handler or appHandlers.ts

- [ ] Task 2: Create operation queue for offline requests (AC: #2, #3)
  - [ ] 2.1: Create `src/services/OfflineQueueService.ts`
  - [ ] 2.2: Implement `enqueue(operation)` storing pending operations in KG or local storage
  - [ ] 2.3: Implement `processQueue()` triggered when connectivity returns
  - [ ] 2.4: Implement `getQueuedCount()` for UI status display
  - [ ] 2.5: Handle operation failures during queue processing with retry logic

- [ ] Task 3: Add offline guards to integration services (AC: #2)
  - [ ] 3.1: Add connectivity check to GmailService sync methods
  - [ ] 3.2: Return descriptive error with `offline` error code when no connectivity
  - [ ] 3.3: Auto-enqueue failed sync operations to OfflineQueueService
  - [ ] 3.4: Add connectivity check to any future integration services

- [ ] Task 4: Create useNetworkStatus hook and UI indicators (AC: #1, #2, #3)
  - [ ] 4.1: Create `src/renderer/src/hooks/useNetworkStatus.ts`
  - [ ] 4.2: Listen for network status changes via IPC events
  - [ ] 4.3: Create `OfflineIndicator.tsx` component showing subtle offline badge in status bar
  - [ ] 4.4: Show "Connectivity required" message in integration UIs when offline
  - [ ] 4.5: Show "Sync resuming..." toast notification when connectivity returns
  - [ ] 4.6: Add i18n keys for all offline/online messages

- [ ] Task 5: Verify core features work offline (AC: #1, #4)
  - [ ] 5.1: Verify contact CRUD operations work with no network (SQLite is local)
  - [ ] 5.2: Verify search operations work offline (SearchService uses local SQLite)
  - [ ] 5.3: Verify graph traversal works offline (RelationshipService uses local data)
  - [ ] 5.4: Verify AI features work offline (Transformers.js runs locally)
  - [ ] 5.5: Verify no error toasts appear for core features when offline

- [ ] Task 6: Test coverage (AC: All)
  - [ ] 6.1: Unit tests for NetworkStatusService (online/offline detection)
  - [ ] 6.2: Unit tests for OfflineQueueService (enqueue, process, retry)
  - [ ] 6.3: Unit tests for offline guards in GmailService
  - [ ] 6.4: Component tests for OfflineIndicator rendering states
  - [ ] 6.5: Integration test simulating offline → online transition with queued operations

## Dev Notes

### DO NOT REINVENT - These Already Exist

| What | Location | Use Instead Of |
|------|----------|----------------|
| Gmail integration | `src/services/kg/integrations/GmailService.ts` | New integration logic |
| EntityService (local CRUD) | `src/services/kg/EntityServiceFacade.ts` | Already works offline |
| SearchService (local search) | `src/services/kg/SearchService.ts` | Already works offline |
| Settings storage | `src/services/kg/SettingsService.ts` | Queue persistence |
| Handler factory | `src/electron/handlers/IpcHandlerFactory.ts` | Custom handler registration |

### Architecture Compliance

- PersonalFlow is local-first by design - core features ALREADY work offline (SQLite, Transformers.js)
- This story primarily adds: network detection, integration guards, operation queuing, and UI indicators
- Use Electron `net` module for reliable network detection (not `navigator.onLine` which is unreliable)
- Queue stored as KG entities (type: `QueuedOperation`) or in-memory with persistence fallback
- Backend uses `snake_case` (is_online, queued_count); Frontend uses `camelCase` (isOnline, queuedCount)
- AI features using `Xenova/flan-t5-base` and `Xenova/all-MiniLM-L6-v2` run entirely locally - no network needed
- Do NOT show disruptive error modals for offline state - use subtle indicators only

### References

- [Source: _bmad-output/planning-artifacts/architecture.md#Privacy] - Local-first, offline-capable architecture
- [Source: _bmad-output/planning-artifacts/epics.md#Story-6.8] - Acceptance criteria

## Dev Agent Record

### Agent Model Used

{{agent_model_name_version}}

### Debug Log References

### Completion Notes List

### File List
