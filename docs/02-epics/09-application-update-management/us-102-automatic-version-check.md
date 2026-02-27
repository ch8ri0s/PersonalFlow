# US-102: Automatic Version Check on Launch

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a PersonalFLOW user,
I want the application to automatically check for new versions when it launches,
so that I am promptly informed about important updates without needing to manually check.

## Acceptance Criteria

- [ ] App performs a background version check after launch (delayed by 10-30 seconds to avoid blocking startup)
- [ ] Check frequency is configurable: on every launch, daily, weekly, or never (default: daily)
- [ ] Frequency preference is persisted as a KG Setting entity via SettingsService (`update.check_frequency`)
- [ ] Last check timestamp is persisted as a KG Setting entity (`update.last_check_timestamp`) to enforce frequency
- [ ] If an update is found, a non-intrusive toast notification is shown (not a modal or dialog)
- [ ] Toast notification includes: version number, "View Details" action, and dismiss capability
- [ ] "View Details" action opens the AboutModal (which already has full update UI from US-101)
- [ ] No check is performed if user has set frequency to "never" (respects privacy preference)
- [ ] No check is performed if the app is in development mode (`!app.isPackaged`)
- [ ] No user data or telemetry is sent during the check (only outbound HTTPS GET to GitHub API)
- [ ] Works gracefully offline: silently skips check on network failure without error UI
- [ ] Rate limiting prevents excessive API calls (reuses existing 1/minute rate limit from US-101)
- [ ] Check runs in the main process (not renderer) to avoid CORS and security issues
- [ ] Result is forwarded to renderer via existing `update-status` IPC event channel

## Technical Implementation

### Backend (Main Process)

#### Auto-Check Orchestration (`src/electron/main/index.ts` or dedicated startup module)

The auto-check should be triggered from the main process after the app window is ready. It reuses the existing `SimpleVersionCheckService` and `updateHandlers` infrastructure.

```typescript
// Pseudocode for startup auto-check integration
// Triggered after BrowserWindow 'ready-to-show' or app 'ready' + delay

import { SimpleVersionCheckService } from '../../services/update/SimpleVersionCheckService';
import { SettingsService } from '../../services/kg/SettingsService';

interface AutoCheckConfig {
  frequency: 'every_launch' | 'daily' | 'weekly' | 'never';
  lastCheckTimestamp: number; // Unix ms
  startupDelayMs: number;    // Default: 15000 (15s)
}

async function shouldPerformAutoCheck(
  settingsService: SettingsService
): Promise<boolean> {
  // 1. Skip in dev mode
  if (!app.isPackaged) return false;

  // 2. Read frequency setting
  const frequencySetting = await settingsService.getSetting('update.check_frequency');
  const frequency = frequencySetting?.data?.value || 'daily';

  if (frequency === 'never') return false;

  // 3. Check last timestamp
  const lastCheckSetting = await settingsService.getSetting('update.last_check_timestamp');
  const lastCheck = Number(lastCheckSetting?.data?.value || 0);
  const now = Date.now();

  if (frequency === 'every_launch') return true;
  if (frequency === 'daily') return (now - lastCheck) > 24 * 60 * 60 * 1000;
  if (frequency === 'weekly') return (now - lastCheck) > 7 * 24 * 60 * 60 * 1000;

  return false;
}

async function performAutoCheck(
  versionCheckService: SimpleVersionCheckService,
  settingsService: SettingsService
): Promise<void> {
  try {
    const result = await versionCheckService.checkForUpdates();

    // Persist timestamp
    await settingsService.setSetting('update.last_check_timestamp', String(Date.now()));

    if (result.success && result.data?.updateAvailable) {
      // Send to renderer for toast notification
      sendToAllWindows('update-available-notification', {
        version: result.data.latest,
        releaseDate: result.data.releaseDate,
        releaseNotes: result.data.releaseNotes,
      });
    }
  } catch (error) {
    // Silent failure - do not show error to user on auto-check
    logger.warn('Auto version check failed silently', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
```

#### Settings Schema (KG entities via SettingsService)

Two new settings entities stored in the Knowledge Graph:

| Setting Key                    | Type   | Default   | Description                          |
|-------------------------------|--------|-----------|--------------------------------------|
| `update.check_frequency`      | string | `'daily'` | `'every_launch'`, `'daily'`, `'weekly'`, `'never'` |
| `update.last_check_timestamp` | string | `'0'`     | Unix timestamp (ms) of last auto-check |

These use the existing `SettingsService.getSetting()` / `SettingsService.setSetting()` pattern. No new tables or schema changes required.

### Frontend (Renderer Process)

#### Toast Notification Component

Use the existing `ToastWithProgress` component pattern (from `sonner` via project hooks) to show a non-intrusive notification.

```typescript
// In the app's root component or layout, listen for auto-check result
useEffect(() => {
  const cleanup = window.kg.on('update-available-notification', (info: {
    version: string;
    releaseDate?: string;
    releaseNotes?: string;
  }) => {
    toast.custom((t) => (
      <UpdateAvailableToast
        toastId={t}
        version={info.version}
        onViewDetails={() => {
          toast.dismiss(t);
          // Open AboutModal via existing state/event mechanism
          openAboutModal();
        }}
      />
    ), { duration: 15000 });
  });

  return cleanup;
}, []);
```

#### Settings UI (GeneralSettingsPanel.tsx)

Add an "Update Check Frequency" dropdown to the existing General Settings panel:

```typescript
// In GeneralSettingsPanel.tsx, add a new section
<div className="space-y-2">
  <Label htmlFor="update-frequency">{t('settings.general.updateFrequency')}</Label>
  <Select
    value={updateFrequency}
    onValueChange={handleUpdateFrequencyChange}
  >
    <SelectTrigger id="update-frequency">
      <SelectValue />
    </SelectTrigger>
    <SelectContent>
      <SelectItem value="every_launch">{t('settings.general.updateFrequency.everyLaunch')}</SelectItem>
      <SelectItem value="daily">{t('settings.general.updateFrequency.daily')}</SelectItem>
      <SelectItem value="weekly">{t('settings.general.updateFrequency.weekly')}</SelectItem>
      <SelectItem value="never">{t('settings.general.updateFrequency.never')}</SelectItem>
    </SelectContent>
  </Select>
  <p className="text-sm text-muted-foreground">
    {t('settings.general.updateFrequency.description')}
  </p>
</div>
```

### IPC Communication

#### New IPC Event (main -> renderer, push-based)

| Channel                          | Direction      | Payload                                              |
|---------------------------------|----------------|------------------------------------------------------|
| `update-available-notification` | main->renderer | `{ version: string, releaseDate?: string, releaseNotes?: string }` |

This uses the existing `sendToAllWindows()` helper in `updateHandlers.ts`. No new IPC handler registration needed since this is a push event, not a request/response.

#### Existing IPC Reuse

- `version:check` -- reused by auto-check logic (calls `SimpleVersionCheckService.checkForUpdates()`)
- `settings:get` / `settings:update` -- for reading/writing frequency preference
- `update-status` -- existing channel for forwarding update events

## Security Requirements

- HTTPS only for all GitHub API calls (enforced by existing `SimpleVersionCheckService`)
- Validate SSL certificates (default Node.js/Electron behavior)
- No user data sent in requests -- only outbound GET to `https://api.github.com/repos/ch8ri0s/PersonalFlow/releases/latest`
- No telemetry, tracking pixels, or analytics
- Rate limiting at 1 check per minute (reuses existing `rateLimit` on `version:check` handler)
- Auto-check result is never cached in plaintext on disk (only last-check timestamp is persisted)
- Startup delay (10-30s) prevents check from interfering with app initialization security routines

## Privacy Considerations

- Auto-check is opt-out: default is `daily` but user can set to `never` in Settings
- The "never" option completely disables all automatic network calls for version checking
- Only the app's version number is implicitly sent via the GitHub API user-agent header (standard HTTP)
- No IP address logging by PersonalFLOW (GitHub's standard API logging is outside our control)
- Settings preference stored locally in the KG -- never transmitted externally
- Aligns with US-114 (Privacy-Preserving Update Checks) requirements
- No fingerprinting: requests do not include machine ID, hardware info, or usage statistics

## Testing Requirements

### 1. Unit Tests

- **shouldPerformAutoCheck logic:**
  - Returns `false` when `app.isPackaged` is false (dev mode)
  - Returns `false` when frequency is `'never'`
  - Returns `true` when frequency is `'every_launch'` regardless of timestamp
  - Returns `true` when frequency is `'daily'` and >24h since last check
  - Returns `false` when frequency is `'daily'` and <24h since last check
  - Returns `true` when frequency is `'weekly'` and >7d since last check
  - Returns `false` when frequency is `'weekly'` and <7d since last check
  - Handles missing/null settings gracefully (defaults to daily)

- **performAutoCheck error handling:**
  - Silently catches network errors without surfacing to UI
  - Persists timestamp on successful check
  - Does not persist timestamp on failed check
  - Sends `update-available-notification` only when `updateAvailable` is true
  - Does not send notification when already on latest version

- **Settings persistence:**
  - Reads `update.check_frequency` from SettingsService
  - Writes `update.last_check_timestamp` after successful check
  - Falls back to `'daily'` when setting does not exist

### 2. Integration Tests

- **Full auto-check flow:**
  - App startup triggers delayed version check when conditions are met
  - SettingsService correctly stores and retrieves frequency/timestamp
  - `SimpleVersionCheckService.checkForUpdates()` is called with correct parameters
  - `sendToAllWindows` is called with correct channel and payload when update available
  - No IPC message sent when no update available

- **Settings UI integration:**
  - Frequency dropdown reflects current setting value
  - Changing dropdown persists to SettingsService
  - Setting "never" prevents subsequent auto-checks

### 3. E2E Tests

- **Auto-check on launch scenario:**
  - App launches and after delay, check occurs (mock GitHub API)
  - Toast notification appears when mock returns newer version
  - Clicking "View Details" on toast opens AboutModal
  - No toast appears when on latest version
  - No toast appears when frequency is "never"
  - No error UI when offline/network fails

## Definition of Done

- [ ] Implementation complete
- [ ] All unit tests passing
- [ ] All integration tests passing
- [ ] E2E scenario verified
- [ ] Security review completed (no data leakage, HTTPS enforced)
- [ ] Privacy review completed (respects "never" setting, no telemetry)
- [ ] Accessibility compliant (toast is accessible, settings panel keyboard navigable)
- [ ] i18n: All user-facing strings use translation keys in en.json and fr.json
- [ ] Documentation updated (this story file)
- [ ] Performance: auto-check does not delay app startup by more than 100ms (deferred execution)

## Priority

**P1** - High priority (depends on US-101 foundation, enables seamless update experience)

## Estimated Effort

**3 Story Points**

## Dependencies

- **US-101**: Manual version check (provides `SimpleVersionCheckService`, `updateHandlers`, `AboutModal` infrastructure) -- **completed/in-progress**
- **US-103**: Version comparison logic (provides `isNewerVersion` utility) -- **completed/in-progress**
- `electron-updater` v6.7.3 (already installed and configured)
- `SettingsService` (existing KG service for persisting preferences)
- GitHub Releases API access (public, no token required for public repos)

## Related User Stories

- **US-101**: Manual Version Check -- provides the core `SimpleVersionCheckService` and AboutModal that this story reuses
- **US-103**: Version Comparison Logic -- provides semver comparison reused by auto-check
- **US-104**: SHA512 Verification -- verification layer triggered after download (not during auto-check)
- **US-106**: Update Available Modal -- detailed update UI shown when user clicks "View Details" from toast
- **US-114**: Privacy-Preserving Update Checks -- defines the privacy contract this story must honor

## Tasks / Subtasks

- [ ] Task 1: Implement auto-check orchestration in main process (AC: #1, #2, #3, #4, #12, #13)
  - [ ] 1.1: Create `shouldPerformAutoCheck()` with frequency/timestamp logic
  - [ ] 1.2: Create `performAutoCheck()` with silent error handling
  - [ ] 1.3: Wire auto-check into app startup with configurable delay (after `ready-to-show`)
  - [ ] 1.4: Skip check in dev mode (`!app.isPackaged`)
- [ ] Task 2: Add settings persistence for frequency and timestamp (AC: #3, #4)
  - [ ] 2.1: Initialize default `update.check_frequency` = `'daily'` on first run
  - [ ] 2.2: Initialize default `update.last_check_timestamp` = `'0'` on first run
  - [ ] 2.3: Read/write settings via existing `SettingsService.getSetting()`/`setSetting()`
- [ ] Task 3: Implement `update-available-notification` IPC event (AC: #5, #6, #14)
  - [ ] 3.1: Add `sendToAllWindows('update-available-notification', payload)` call in main process
  - [ ] 3.2: Create `UpdateAvailableToast` component in renderer
  - [ ] 3.3: Wire toast listener in app root/layout component
  - [ ] 3.4: "View Details" action opens AboutModal
- [ ] Task 4: Add frequency setting to GeneralSettingsPanel (AC: #2, #7, #8)
  - [ ] 4.1: Add dropdown UI with four frequency options
  - [ ] 4.2: Wire dropdown to SettingsService read/write
  - [ ] 4.3: Add i18n keys for all labels (en.json + fr.json)
- [ ] Task 5: Implement privacy and offline safeguards (AC: #8, #9, #10, #11)
  - [ ] 5.1: Ensure "never" frequency completely disables auto-check
  - [ ] 5.2: Ensure network failures are caught silently (no error toast/modal)
  - [ ] 5.3: Verify no user data is sent in requests
- [ ] Task 6: Write unit tests (AC: all)
  - [ ] 6.1: Test `shouldPerformAutoCheck` with all frequency/timestamp combinations
  - [ ] 6.2: Test `performAutoCheck` error handling and notification logic
  - [ ] 6.3: Test settings default fallbacks
- [ ] Task 7: Write integration tests
  - [ ] 7.1: Test full auto-check flow with mocked services
  - [ ] 7.2: Test settings UI round-trip (change dropdown -> verify persistence)
- [ ] Task 8: Write E2E test scenario
  - [ ] 8.1: Test auto-check with mocked GitHub API returning newer version
  - [ ] 8.2: Test toast appearance and "View Details" navigation

## Dev Notes

### Architecture Patterns

- **Reuse, do not reinvent**: The `SimpleVersionCheckService` at `src/services/update/SimpleVersionCheckService.ts` already implements `checkForUpdates()`, version comparison, and GitHub API integration. The auto-check feature wraps this existing service with scheduling logic.
- **Settings as KG entities**: All user preferences are stored as Knowledge Graph entities via `SettingsService`. Use `getSetting(key)` and `setSetting(key, value)` -- no new database tables or migrations needed.
- **ServiceResult pattern**: All service calls return `ServiceResult<T>`. Check `.success` before accessing `.data`.
- **IPC push events**: Use `sendToAllWindows(channel, data)` from `src/electron/handlers/migrated/updateHandlers.ts` for main-to-renderer communication. This is already established for `update-status`, `update-progress`, etc.
- **Backend snake_case / Frontend camelCase**: Settings keys use snake_case in the KG (`update.check_frequency`). Frontend transforms as needed.

### Source Tree Components to Touch

| File | Change |
|------|--------|
| `src/electron/main/index.ts` (or startup module) | Add auto-check trigger after window ready |
| `src/services/update/SimpleVersionCheckService.ts` | No changes needed (reuse as-is) |
| `src/electron/handlers/migrated/updateHandlers.ts` | Add `update-available-notification` event emission |
| `src/renderer/src/components/UpdateAvailableToast.tsx` | New: non-intrusive toast component |
| `src/renderer/src/components/settings/panels/GeneralSettingsPanel.tsx` | Add frequency dropdown |
| `src/renderer/src/i18n/locales/en.json` | Add i18n keys |
| `src/renderer/src/i18n/locales/fr.json` | Add i18n keys |
| `tests/unit/services/autoVersionCheck.test.ts` | New: unit tests |
| `tests/integration/autoVersionCheck.test.ts` | New: integration tests |

### Testing Standards

- Use Vitest with real in-memory SQLite for settings persistence tests
- Mock `electron-updater` and `app.isPackaged` in unit tests
- Mock `fetch` for GitHub API calls
- Add all new i18n keys to `tests/setup/vitest.setup.ts`
- Follow existing test patterns from `tests/unit/handlers/` directory

### Project Structure Notes

- Alignment with unified project structure: services in `src/services/update/`, handlers in `src/electron/handlers/migrated/`, components in `src/renderer/src/components/`
- No conflicts with existing patterns -- this story extends the existing update infrastructure
- Toast component follows the existing `ToastWithProgress` pattern used elsewhere in the app

### References

- [Source: docs/02-epics/09-application-update-management/09-epic-overview.md] -- Epic overview, themes, roadmap
- [Source: docs/02-epics/09-application-update-management/us-101-manual-version-check.md] -- Manual check foundation
- [Source: docs/02-epics/09-application-update-management/technical-implementation.md] -- Update architecture stack
- [Source: docs/02-epics/09-application-update-management/security-verification.md] -- Multi-layer security spec
- [Source: src/services/update/SimpleVersionCheckService.ts] -- Existing version check service
- [Source: src/electron/handlers/migrated/updateHandlers.ts] -- Existing IPC handlers with factory pattern
- [Source: src/renderer/src/components/AboutModal.tsx] -- Existing About dialog with manual check UI
- [Source: CLAUDE.md] -- Architecture patterns, naming conventions, testing standards

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List

---

**Status**: Ready for Development
**Assignee**: TBD
**Sprint**: Sprint 1
**Last Updated**: 2026-02-26
