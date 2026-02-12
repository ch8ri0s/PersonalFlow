# Story 7.7: Automatic Updates

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want the app to check for and install updates,
so that I always have the latest features and security fixes.

## Acceptance Criteria

**AC1: Silent Update Check on Startup**
- **Given** the app starts
- **When** it checks for updates
- **Then** it silently checks the update server (GitHub Releases)
- **And** no user interaction is required for the check

**AC2: Update Available Notification**
- **Given** an update is available
- **When** the check completes
- **Then** I see a notification that an update is available
- **And** I see the version number and release notes summary

**AC3: Download and Install Flow**
- **Given** I see an update notification
- **When** I click "Update Now"
- **Then** the update downloads in the background
- **And** I see download progress
- **And** when complete, I'm prompted to restart to apply

**AC4: Auto-Update Setting**
- **Given** I prefer automatic updates
- **When** I enable auto-update in settings
- **Then** updates download automatically
- **And** I'm notified when ready to install

**AC5: Manual Update Check**
- **Given** I want to check manually
- **When** I go to Settings > About > Check for Updates
- **Then** I can manually trigger an update check

**AC6: Update Failure Handling**
- **Given** an update fails to download
- **When** the failure is detected
- **Then** I see an error message
- **And** the app continues to work normally
- **And** I can retry the update later

## Tasks / Subtasks

- [ ] Task 1: Backend - AutoUpdateService with electron-updater (AC: #1, #3, #6)
  - [ ] 1.1: Create `AutoUpdateService.ts` at `src/services/update/AutoUpdateService.ts`
  - [ ] 1.2: Initialize `electron-updater` (v6.7.3) with GitHub Releases provider
  - [ ] 1.3: Implement `checkForUpdates()` method
  - [ ] 1.4: Implement `downloadUpdate()` method
  - [ ] 1.5: Implement `installUpdate()` method (quit and install)
  - [ ] 1.6: Handle errors gracefully - app must continue working on failure (NFR-R2)
  - [ ] 1.7: Add update channels: stable, beta (via version tags)

- [ ] Task 2: Backend - Update IPC handlers (AC: #1, #3, #5)
  - [ ] 2.1: Add IPC handlers: `update:check`, `update:download`, `update:install`
  - [ ] 2.2: Add IPC events (main -> renderer): `update:available`, `update:download-progress`, `update:downloaded`, `update:error`
  - [ ] 2.3: Wire silent check on app startup (after main window ready)
  - [ ] 2.4: Add `update:get-current-version` handler

- [ ] Task 3: Frontend - Update notification UI (AC: #2)
  - [ ] 3.1: Create `UpdateNotification.tsx` component - banner or toast with version info
  - [ ] 3.2: Show release notes summary (parse from GitHub release body)
  - [ ] 3.3: Show "Update Now" and "Later" buttons
  - [ ] 3.4: Add i18n keys for update notification text

- [ ] Task 4: Frontend - Update download progress (AC: #3)
  - [ ] 4.1: Create `UpdateDownloadProgress.tsx` component
  - [ ] 4.2: Listen to `update:download-progress` IPC events
  - [ ] 4.3: Show download progress bar with percentage and speed
  - [ ] 4.4: Show "Restart to Apply" button when download completes

- [ ] Task 5: Settings - Auto-update preference and About section (AC: #4, #5)
  - [ ] 5.1: Add `app.autoUpdate` setting to SettingsService defaults (default: true)
  - [ ] 5.2: Add auto-update toggle to Settings (General or new About section)
  - [ ] 5.3: Add "Check for Updates" button in Settings > About
  - [ ] 5.4: Display current version number in About section
  - [ ] 5.5: Wire auto-update setting to AutoUpdateService behavior

- [ ] Task 6: Testing (AC: All)
  - [ ] 6.1: Unit test AutoUpdateService methods (mock electron-updater)
  - [ ] 6.2: Unit test IPC handlers for update operations
  - [ ] 6.3: Component test UpdateNotification renders version info
  - [ ] 6.4: Component test download progress display
  - [ ] 6.5: Unit test error handling - app continues working on failure
  - [ ] 6.6: Add i18n keys to `tests/setup/vitest.setup.ts`

## Dev Notes

### Architecture Decision (from Architecture Doc)

| Aspect | Decision |
|--------|----------|
| Library | `electron-updater` v6.7.3 |
| Provider | GitHub Releases |
| Channels | stable, beta (via version tags) |
| User preference | auto-download vs notify-only |

### Key Technical Details

- `electron-updater` is already listed in architecture doc as confirmed dependency
- File location: `src/services/update/AutoUpdateService.ts` (per project structure in architecture)
- GitHub Releases as update provider - requires properly signed releases
- electron-updater handles differential updates automatically
- Update check runs in main process, UI notifications via IPC events

### electron-updater Integration Pattern

```typescript
import { autoUpdater } from 'electron-updater';

// Configure
autoUpdater.autoDownload = false; // Let user control
autoUpdater.autoInstallOnAppQuit = true;

// Events
autoUpdater.on('update-available', (info) => { /* notify renderer */ });
autoUpdater.on('download-progress', (progress) => { /* update UI */ });
autoUpdater.on('update-downloaded', (info) => { /* prompt restart */ });
autoUpdater.on('error', (error) => { /* handle gracefully */ });
```

### NFR Compliance

- NFR-R2: Auto-update failure does not prevent application use
- Updates must be non-blocking - app works normally during check/download
- On download failure, retry silently next startup

### Settings Integration

- New default setting: `app.autoUpdate` (category: `ui`, default: `true`)
- Add to `SettingsService.initializeDefaultSettings()`
- Add to `SETTING_KEY_MAP` in `useSettings.ts`

### References

- [Source: _bmad-output/planning-artifacts/epics.md#Story 7.7]
- [Source: _bmad-output/planning-artifacts/architecture.md#Auto-Update System]
- [FR46: Auto-updates]
- [NFR-R2: Update failure handling]

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (claude-opus-4-6)

### Completion Notes List

- Uses electron-updater v6.7.3 with GitHub Releases provider (per architecture decision)
- Non-blocking updates - app continues working on failure
- Auto-update preference stored in KG settings

### File List

_To be filled during implementation_
