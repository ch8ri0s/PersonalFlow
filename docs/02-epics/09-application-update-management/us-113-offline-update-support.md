# US-113: Offline Update Support

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a PersonalFLOW user with intermittent or no internet connectivity,
I want the application to gracefully handle offline scenarios during update checks,
so that I can still learn about available updates, manually sideload update files, and have update checks resume automatically when connectivity returns.

## Acceptance Criteria

1. **AC-1: Detect offline status before update check**
   - [ ] When the user triggers "Check for Updates" while offline, the app detects the absence of connectivity using the existing `NetworkStatusService` (Electron `net.isOnline()`)
   - [ ] No network request is attempted when offline, preventing unnecessary timeouts
   - [ ] The detection completes in under 100ms

2. **AC-2: Show clear offline status in update UI**
   - [ ] The AboutModal update section displays an offline indicator (WifiOff icon + descriptive text) when the user is offline
   - [ ] The "Check Again" button is visually disabled with a tooltip explaining "No internet connection"
   - [ ] The offline indicator uses the same amber styling as the existing `OfflineIndicator` component for visual consistency
   - [ ] The indicator is accessible: includes `role="status"`, `aria-live="polite"`, and screen-reader-friendly text

3. **AC-3: Cache last known update information**
   - [ ] When an update check succeeds while online, the result (version, release notes, download URL, SHA512 hash, release date) is persisted to the KG settings store via `SettingsService`
   - [ ] When offline, the cached update info is displayed with a "Last checked: [timestamp]" label
   - [ ] Cached data expires after 7 days (configurable) and is marked as stale in the UI
   - [ ] If no cached data exists and the user is offline, a message reads: "No update information available. Connect to the internet to check for updates."

4. **AC-4: Provide manual download instructions with GitHub release URL**
   - [ ] When offline with cached update info showing an available update, the UI displays the GitHub release URL as copyable text
   - [ ] A "Copy Download URL" button copies `https://github.com/ch8ri0s/PersonalFlow/releases/tag/v{version}` to the clipboard
   - [ ] Instructions explain: "Download the update file from another device, then use 'Install from File' below"
   - [ ] The URL is displayed as plain text (not a clickable link) since the user is offline

5. **AC-5: Support sideloading update files with SHA512 verification**
   - [ ] An "Install from File..." button opens a native file picker dialog (`dialog.showOpenDialog`) filtered to platform-appropriate extensions (.dmg on macOS, .exe on Windows, .AppImage on Linux)
   - [ ] The selected file is verified using `SimpleVersionCheckService.verifyFileHash()` against the cached SHA512 hash
   - [ ] If verification passes, the user is prompted to confirm installation with version details shown
   - [ ] If verification fails, a clear error is displayed: "File verification failed. The file may be corrupted or tampered with. Expected SHA512: [hash]"
   - [ ] If no cached SHA512 hash is available, a warning is shown but the user can proceed at their own risk with explicit acknowledgment
   - [ ] Sideload verification results are logged via the update audit log

6. **AC-6: Queue update check for when connectivity returns**
   - [ ] When an update check fails due to offline status, an operation is enqueued via the existing `OfflineQueueService` with type `update_check`
   - [ ] When connectivity is restored (detected via `NetworkStatusService.onStatusChange`), the queued update check executes automatically
   - [ ] The result of the automatic re-check is sent to all renderer windows via the existing `sendToAllWindows` pattern
   - [ ] A toast notification informs the user: "Update check completed" (with result) when the queued check finishes
   - [ ] Only one update check is queued at a time (deduplication)

7. **AC-7: Offline-aware update status persistence**
   - [ ] The update status (offline, cached, stale, checking, available, latest, error) is persisted across app restarts
   - [ ] On app launch, if offline, the cached status is loaded and displayed immediately without attempting a network request
   - [ ] On app launch, if online, a fresh check is performed (respecting existing rate limiting from US-101)

## Tasks / Subtasks

- [ ] **Task 1: Extend update cache in settings store** (AC: #3, #7)
  - [ ] 1.1 Define `CachedUpdateInfo` interface in `SimpleVersionCheckService` types
  - [ ] 1.2 Add `update_cache` settings key to `SettingsService` with schema: `{ last_check_timestamp, version_info, cache_ttl_days }`
  - [ ] 1.3 Implement `cacheUpdateResult()` method in `SimpleVersionCheckService`
  - [ ] 1.4 Implement `getCachedUpdateResult()` method with TTL expiry check
  - [ ] 1.5 Call `cacheUpdateResult()` after every successful `checkForUpdates()`

- [ ] **Task 2: Add offline detection to update handlers** (AC: #1, #6)
  - [ ] 2.1 Inject `NetworkStatusService` into `registerUpdateHandlers` via the `Services` parameter
  - [ ] 2.2 Add offline guard to `version:check` handler: if offline, return cached data + enqueue re-check
  - [ ] 2.3 Register `update_check` executor with `OfflineQueueService` that calls `checkForUpdates()` when online
  - [ ] 2.4 Add deduplication logic: check `OfflineQueueService.getQueuedOperations()` before enqueuing
  - [ ] 2.5 Forward automatic re-check results to renderer via `sendToAllWindows('update-status', ...)`

- [ ] **Task 3: Implement sideload file verification** (AC: #5)
  - [ ] 3.1 Add `version:sideload` IPC handler in `updateHandlers.ts`
  - [ ] 3.2 Handler opens `dialog.showOpenDialog` with platform-specific filters
  - [ ] 3.3 Verify selected file SHA512 against cached hash using `verifyFileHash()`
  - [ ] 3.4 If verified, stage update file for installation (copy to electron-updater staging path)
  - [ ] 3.5 If no cached hash available, return warning status requiring user acknowledgment
  - [ ] 3.6 Log all sideload attempts and verification results

- [ ] **Task 4: Update AboutModal for offline states** (AC: #2, #4)
  - [ ] 4.1 Import and use `useNetworkStatus` hook in `AboutModal`
  - [ ] 4.2 Add offline indicator UI within the "Updates" section (reuse amber styling from `OfflineIndicator`)
  - [ ] 4.3 Disable "Check Again" button when offline with tooltip
  - [ ] 4.4 Show cached update info with "Last checked" timestamp when offline
  - [ ] 4.5 Add "Copy Download URL" button for cached available updates
  - [ ] 4.6 Add "Install from File..." button that invokes `version:sideload`
  - [ ] 4.7 Show sideload verification status (verifying, verified, failed) inline
  - [ ] 4.8 Add stale cache indicator when cached data exceeds TTL
  - [ ] 4.9 Ensure all new UI elements have proper `aria-*` attributes and i18n keys

- [ ] **Task 5: Add i18n keys for offline update strings** (AC: #2, #4, #5)
  - [ ] 5.1 Add keys to `en.json` under `updates.offline.*` namespace
  - [ ] 5.2 Add keys to `fr.json` under `updates.offline.*` namespace
  - [ ] 5.3 Keys needed: `indicator`, `noConnection`, `lastChecked`, `staleCache`, `copyUrl`, `urlCopied`, `installFromFile`, `verifying`, `verified`, `verificationFailed`, `noHashWarning`, `proceedAtOwnRisk`, `queuedCheck`, `checkCompleted`, `noCache`

- [ ] **Task 6: Wire up queued check notifications** (AC: #6)
  - [ ] 6.1 Listen for `update-status` events in AboutModal to update UI when queued check completes
  - [ ] 6.2 Show toast notification via `react-hot-toast` when background re-check completes
  - [ ] 6.3 Update cached data and UI state from background re-check result

## Dev Notes

### Architecture Patterns and Constraints

- **Existing offline infrastructure is mature**: `NetworkStatusService`, `OfflineQueueService`, `useNetworkStatus` hook, and `OfflineIndicator` component are all production-ready from Story 6-8. Reuse them directly -- do NOT create parallel implementations.
- **Backend uses `snake_case`**: All settings keys, DB fields, and service method parameters must use `snake_case` (e.g., `last_check_timestamp`, `cache_ttl_days`).
- **Frontend uses `camelCase`**: React component props, hook return values, and state variables use `camelCase` (e.g., `lastChecked`, `cacheTtlDays`).
- **IPC handler pattern**: Follow the factory pattern in `src/electron/handlers/migrated/updateHandlers.ts`. Register new handlers via `factory.register()` with rate limiting.
- **Settings storage**: Use `SettingsService` for persisting update cache. Settings are stored as KG entities with `entity_type = 'Setting'`.
- **Privacy-first**: No telemetry, no automatic data transmission. Offline support must not compromise this. The queued update check only runs `checkForUpdates()` which queries GitHub Releases API -- same as manual check.
- **Accessibility**: All new interactive elements need `aria-label`, disabled states need `aria-disabled="true"`, and status messages need `aria-live="polite"`. Follow the existing `OfflineIndicator` pattern.
- **i18n**: All user-facing strings must use translation keys via `useTranslation()`. Never hardcode English strings in components.

### Source Tree Components to Touch

**Backend (main process):**
- `src/services/update/SimpleVersionCheckService.ts` -- Add cache read/write methods, update cache types
- `src/electron/handlers/migrated/updateHandlers.ts` -- Add offline guard, sideload handler, inject NetworkStatusService
- `src/electron/initialization/core-services.ts` -- Wire NetworkStatusService into update handler registration

**Frontend (renderer process):**
- `src/renderer/src/components/AboutModal.tsx` -- Major changes: offline UI, sideload button, cache display
- `src/renderer/src/i18n/locales/en.json` -- Add `updates.offline.*` keys
- `src/renderer/src/i18n/locales/fr.json` -- Add `updates.offline.*` keys

**No new files required** -- all changes extend existing modules.

### Testing Standards

- Unit tests: Vitest with `vi.mock()` for Electron APIs (`dialog`, `net`, `shell`)
- Integration tests: Real in-memory SQLite for settings persistence
- Mock `NetworkStatusService` for both online/offline states
- Mock `OfflineQueueService` for enqueue/dequeue verification
- All tests must pass `npm run typecheck` and `npm run lint` (ESLint `--max-warnings=0`)
- i18n: Add all new translation keys to `tests/setup/vitest.setup.ts`

### Project Structure Notes

- Alignment with unified project structure: All changes are in existing directories and files
- No new service classes needed -- extends `SimpleVersionCheckService` and existing handlers
- The `OfflineQueueService` executor pattern (`registerExecutor`) is the correct extension point for queued operations
- The `sendToAllWindows` helper in `updateHandlers.ts` is the existing pattern for main-to-renderer communication

### References

- [Source: src/services/NetworkStatusService.ts] -- Network detection via Electron `net.isOnline()`, polling with callbacks
- [Source: src/services/OfflineQueueService.ts] -- Queue with SQLite persistence, auto-process on network restore, executor registration pattern
- [Source: src/renderer/src/hooks/useNetworkStatus.ts] -- React hook wrapping IPC network status events
- [Source: src/renderer/src/components/OfflineIndicator.tsx] -- Amber styling, WifiOff icon, aria-live pattern
- [Source: src/services/update/SimpleVersionCheckService.ts] -- Version check service with SHA512 verification
- [Source: src/electron/handlers/migrated/updateHandlers.ts] -- Factory-pattern update IPC handlers with rate limiting
- [Source: src/renderer/src/components/AboutModal.tsx] -- Current update UI with check/download/install flow
- [Source: docs/02-epics/09-application-update-management/security-verification.md#Layer 2] -- SHA512 verification specification
- [Source: docs/02-epics/09-application-update-management/technical-implementation.md#Step 4] -- IPC handler patterns for updates
- [Source: docs/02-epics/09-application-update-management/09-epic-overview.md#Theme 3] -- Theme 3: Secure Download & Installation

## Technical Implementation

### Update Cache Interface

```typescript
// Addition to src/services/update/SimpleVersionCheckService.ts

export interface CachedUpdateInfo {
  version_info: VersionInfo;
  last_check_timestamp: string;  // ISO 8601
  cache_ttl_days: number;        // Default: 7
}

// In SimpleVersionCheckService class:
async cacheUpdateResult(info: VersionInfo): Promise<void> {
  const cached: CachedUpdateInfo = {
    version_info: info,
    last_check_timestamp: new Date().toISOString(),
    cache_ttl_days: 7,
  };
  // Persist via SettingsService (KG entity with type 'Setting')
  await this.settingsService.update('update_cache', JSON.stringify(cached));
}

async getCachedUpdateResult(): Promise<CachedUpdateInfo | null> {
  const raw = await this.settingsService.get('update_cache');
  if (!raw) return null;

  const cached: CachedUpdateInfo = JSON.parse(raw);
  const cacheAge = Date.now() - new Date(cached.last_check_timestamp).getTime();
  const ttlMs = cached.cache_ttl_days * 24 * 60 * 60 * 1000;

  if (cacheAge > ttlMs) {
    cached.version_info.verified = false; // Mark stale
  }

  return cached;
}
```

### Offline Guard in Update Handler

```typescript
// Addition to src/electron/handlers/migrated/updateHandlers.ts

// In version:check handler, before network call:
if (!networkStatusService.isOnline()) {
  // Return cached data
  const cached = await versionCheckService.getCachedUpdateResult();

  // Enqueue re-check (with deduplication)
  const pending = offlineQueueService.getQueuedOperations();
  const hasQueuedCheck = pending.some(op => op.type === 'update_check');
  if (!hasQueuedCheck) {
    offlineQueueService.enqueue({
      type: 'update_check',
      payload: {},
      max_retries: 3,
    });
  }

  return {
    success: true,
    data: cached?.version_info ?? {
      current: app.getVersion(),
      updateAvailable: false,
    },
    offline: true,
    last_check: cached?.last_check_timestamp ?? null,
    stale: cached
      ? (Date.now() - new Date(cached.last_check_timestamp).getTime())
          > (cached.cache_ttl_days * 86400000)
      : true,
  };
}
```

### Sideload IPC Handler

```typescript
// New handler registration in updateHandlers.ts

factory.register({
  channel: 'version:sideload',
  schema: undefined,
  rateLimit: { maxRequests: 5, windowMs: 60000 },
  handler: async () => {
    const { dialog } = require('electron');

    const platformFilters: Record<string, Electron.FileFilter[]> = {
      darwin: [{ name: 'macOS Installer', extensions: ['dmg'] }],
      win32: [{ name: 'Windows Installer', extensions: ['exe'] }],
      linux: [{ name: 'Linux Package', extensions: ['AppImage', 'deb', 'rpm'] }],
    };

    const result = await dialog.showOpenDialog({
      title: 'Select Update File',
      filters: platformFilters[process.platform] ?? [],
      properties: ['openFile'],
    });

    if (result.canceled || !result.filePaths[0]) {
      return { success: false, error: 'cancelled' };
    }

    const filePath = result.filePaths[0];
    const cached = await versionCheckService?.getCachedUpdateResult();
    const expectedHash = cached?.version_info?.sha512;

    if (!expectedHash) {
      return {
        success: true,
        data: { filePath, verified: false, warning: 'no_cached_hash' },
      };
    }

    const hashResult = await versionCheckService!.verifyFileHash(
      filePath,
      expectedHash
    );
    const isValid = hashResult.success && hashResult.data === true;

    logger.info('Sideload verification', { filePath, isValid });

    return {
      success: true,
      data: { filePath, verified: isValid, expectedHash },
    };
  },
});
```

### AboutModal Offline UI

```typescript
// Key additions to AboutModal.tsx

import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { WifiOff, Copy, FileUp } from 'lucide-react';

// Inside component:
const { isOnline } = useNetworkStatus();
const [cachedInfo, setCachedInfo] = useState<{
  lastCheck: string;
  stale: boolean;
} | null>(null);

// Offline indicator in Updates section:
{!isOnline && (
  <div
    className="flex items-center gap-2 p-3 text-sm text-amber-600
      dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 rounded-lg"
    role="status"
    aria-live="polite"
  >
    <WifiOff size={16} aria-hidden="true" />
    <span>{t('updates.offline.noConnection')}</span>
  </div>
)}

// Sideload button (shown when offline or when update is available):
<Button
  variant="outline"
  onClick={handleSideload}
  className="flex items-center gap-2"
>
  <FileUp className="h-4 w-4" />
  {t('updates.offline.installFromFile')}
</Button>
```

## Security Requirements

- Sideloaded files MUST be verified via SHA512 before installation (same verification as online downloads per US-104)
- If no cached hash is available for verification, the user must explicitly acknowledge the risk before proceeding
- All sideload attempts (success and failure) are logged to the update audit log
- Cached update info stored in settings is not sensitive (version numbers, public URLs, public hashes) -- no encryption needed
- HTTPS-only URLs in cached data: validate that cached `downloadUrl` uses HTTPS before displaying
- No user data is transmitted during queued re-checks (same privacy guarantees as US-101 manual check)

## Privacy Considerations

- Queued update checks only send current version number to GitHub API (identical to manual check)
- No tracking of offline duration or connectivity patterns
- Cached data is local-only, stored in the KG settings entity
- Sideloaded files are processed entirely locally -- no network call during sideload verification

## Testing Requirements

1. **Unit Tests** (`tests/unit/services/`):
   - `SimpleVersionCheckService.cacheUpdateResult()` persists correctly
   - `SimpleVersionCheckService.getCachedUpdateResult()` returns null when no cache
   - `SimpleVersionCheckService.getCachedUpdateResult()` returns data with stale flag when TTL exceeded
   - Cache TTL calculation accuracy (edge cases: exactly at TTL, 1ms over, 1ms under)
   - Sideload file picker returns correct platform-specific filters

2. **Unit Tests** (`tests/unit/handlers/`):
   - `version:check` handler returns cached data when `NetworkStatusService.isOnline()` returns false
   - `version:check` handler enqueues exactly one `update_check` operation when offline
   - `version:check` handler does not enqueue duplicate operations
   - `version:sideload` handler returns cancelled status when dialog is dismissed
   - `version:sideload` handler verifies file hash against cached value
   - `version:sideload` handler returns warning when no cached hash available

3. **Unit Tests** (`tests/unit/components/`):
   - `AboutModal` shows offline indicator when `useNetworkStatus` returns `isOnline: false`
   - `AboutModal` disables "Check Again" button when offline
   - `AboutModal` shows cached update info with "Last checked" timestamp
   - `AboutModal` shows "Install from File" button
   - `AboutModal` shows "Copy Download URL" button when cached update is available and user is offline
   - All offline UI elements have correct `aria-*` attributes

4. **Integration Tests** (`tests/integration/`):
   - Full offline flow: go offline -> check update -> get cached data -> come back online -> queued check executes -> UI updates
   - Sideload flow: select file -> verify SHA512 -> show result
   - Cache persistence across simulated app restart

5. **Security Tests**:
   - Sideloaded file with incorrect SHA512 is rejected
   - Sideloaded file with no cached hash shows warning (not auto-accepted)
   - Cached URLs are validated for HTTPS protocol

## Definition of Done

- [ ] Implementation complete for all 6 tasks
- [ ] All acceptance criteria verified (AC-1 through AC-7)
- [ ] All unit tests passing (minimum 15 new tests)
- [ ] Integration tests passing for offline-to-online flow
- [ ] `npm run typecheck` passes with zero errors
- [ ] `npm run lint` passes with `--max-warnings=0`
- [ ] i18n keys added to both `en.json` and `fr.json`
- [ ] i18n keys added to `tests/setup/vitest.setup.ts`
- [ ] All new UI elements are accessible (screen reader tested)
- [ ] No user-facing hardcoded English strings
- [ ] Security review: sideload verification cannot be bypassed
- [ ] Documentation updated (this story file)
- [ ] Performance: offline detection completes in <100ms, cached data loads in <50ms

## Priority

**P1** - High priority within Theme 3. PersonalFLOW is a local-first desktop app where users may frequently work without internet. Offline update support prevents a confusing dead-end when users try to check for updates while disconnected, and enables update installation in air-gapped or limited-connectivity environments.

## Estimated Effort

**5 Story Points**

Rationale: Most of the offline infrastructure (`NetworkStatusService`, `OfflineQueueService`, `useNetworkStatus`, `OfflineIndicator`) already exists from Story 6-8. The primary work is integrating these into the update flow, adding cache persistence, implementing the sideload handler, and updating the AboutModal UI. The SHA512 verification for sideloaded files reuses `SimpleVersionCheckService.verifyFileHash()`.

## Dependencies

- `NetworkStatusService` (implemented in Story 6-8) -- runtime dependency for offline detection
- `OfflineQueueService` (implemented in Story 6-8) -- runtime dependency for queued re-checks
- `SimpleVersionCheckService` (partially implemented) -- extended with cache methods
- `SettingsService` -- used for cache persistence (existing core service)
- electron-updater v6.6.2 (installed) -- for staged update installation from sideloaded files
- US-101: Manual Version Check -- provides the base `checkForUpdates()` flow that this story wraps with offline awareness
- US-104: SHA512 Verification -- provides `verifyFileHash()` used for sideload verification

## Related User Stories

- **US-101**: Manual version check from About dialog -- this story adds offline handling around US-101's check flow
- **US-104**: SHA512 verification implementation -- sideloaded files are verified using the same SHA512 mechanism
- **US-110**: Secure download with integrity checks -- offline support provides an alternative when download is not possible
- **US-106**: Update available modal -- cached update info feeds into the same update notification UI
- **Story 6-8**: Offline Operation (Epic 6) -- provides all the offline infrastructure (NetworkStatusService, OfflineQueueService, useNetworkStatus, OfflineIndicator) that this story integrates with

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6

### Debug Log References

### Completion Notes List

- Ultimate context engine analysis completed -- comprehensive developer guide created
- All offline infrastructure from Story 6-8 identified and mapped for reuse
- Existing update service patterns analyzed and extension points documented
- No new files required -- all changes extend existing modules
- 7 acceptance criteria with detailed testable sub-criteria
- 6 implementation tasks with 29 subtasks
- Technical implementation code samples provided for all key integration points

### File List

- `src/services/update/SimpleVersionCheckService.ts` (modified -- add cache methods and CachedUpdateInfo type)
- `src/electron/handlers/migrated/updateHandlers.ts` (modified -- add offline guard, sideload handler, queue integration)
- `src/electron/initialization/core-services.ts` (modified -- wire NetworkStatusService to update handlers)
- `src/renderer/src/components/AboutModal.tsx` (modified -- offline UI, sideload button, cache display)
- `src/renderer/src/i18n/locales/en.json` (modified -- add updates.offline.* keys)
- `src/renderer/src/i18n/locales/fr.json` (modified -- add updates.offline.* keys)
- `tests/setup/vitest.setup.ts` (modified -- add new i18n keys)

---

**Status**: Ready for Development
**Assignee**: TBD
**Sprint**: Sprint 3
**Last Updated**: 2026-02-26
