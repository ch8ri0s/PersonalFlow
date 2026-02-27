# US-115: Update Channel Selection (Stable/Beta)

Status: ready-for-dev

## Story

As a PersonalFLOW power user,
I want to choose between stable and beta update channels from the Settings page,
so that I can opt into early access builds or remain on the most reliable release track.

## Acceptance Criteria

1. **Default Channel**: Stable channel is selected by default for all users (new installs and existing users)
2. **Channel Options**: User can select between "Stable" and "Beta" channels from a clearly labeled setting in the Updates section of General Settings
3. **Persistence**: Selected channel preference is stored in the Knowledge Graph via SettingsService (key: `app.updateChannel`, category: `updates`)
4. **electron-updater Integration**: Changing the channel immediately reconfigures `autoUpdater.allowPrerelease` (`false` for stable, `true` for beta)
5. **Beta Labeling**: When beta channel is active, the app displays a visual indicator (badge) in the Settings update section and optionally in the window title bar showing "BETA" alongside the version
6. **Pre-release Filtering**: Stable channel only receives GitHub Releases marked as full releases; beta channel also receives releases marked with the `prerelease` flag
7. **Switch Back to Stable**: Switching from beta back to stable does not trigger a downgrade; the user remains on the current beta version until a newer stable release surpasses it
8. **Confirmation Dialog**: Switching to beta channel shows a confirmation dialog explaining that beta builds may contain bugs and are not recommended for production use
9. **No Data Sent**: Channel preference change does not send any telemetry or user-identifying data; only the next update check behavior changes
10. **Restart Not Required**: Channel change takes effect on the next update check without requiring an app restart

## Tasks / Subtasks

- [ ] **Task 1: Add update channel setting to SettingsService** (AC: #1, #3)
  - [ ] 1.1 Add `app.updateChannel` to `initializeDefaultSettings()` in `SettingsService.ts` with default value `'stable'`, category `'updates'`
  - [ ] 1.2 Add TypeScript type `UpdateChannel = 'stable' | 'beta'` to update service types
  - [ ] 1.3 Write unit tests for setting persistence (get/set/default)

- [ ] **Task 2: Integrate channel preference with electron-updater** (AC: #4, #6, #7)
  - [ ] 2.1 Modify `SimpleVersionCheckService.initializeService()` to read `app.updateChannel` setting and set `autoUpdater.allowPrerelease` accordingly
  - [ ] 2.2 Add `setUpdateChannel(channel: UpdateChannel)` method to `SimpleVersionCheckService` that reconfigures `autoUpdater.allowPrerelease` at runtime
  - [ ] 2.3 Add IPC handler `version:setChannel` in `updateHandlers.ts` that accepts `{ channel: 'stable' | 'beta' }` with Zod validation, persists via SettingsService, and calls `setUpdateChannel`
  - [ ] 2.4 Add IPC handler `version:getChannel` in `updateHandlers.ts` that returns current channel setting
  - [ ] 2.5 Add `setChannel` and `getChannel` to the preload bridge `versionAPI` in `src/main/preload.ts` (line ~570-576)
  - [ ] 2.6 Add `generateUpdatesFilesForAllChannels: true` to `electron-builder.config.js` publish section (currently missing -- required for beta channel `.yml` generation)
  - [ ] 2.7 Write unit tests for channel switching logic and autoUpdater configuration
  - [ ] 2.8 Verify that switching back to stable from beta does not trigger a downgrade (electron-updater skips older versions by default)

- [ ] **Task 3: Update Settings UI with channel selector** (AC: #2, #5, #8, #10)
  - [ ] 3.1 Add `updateChannel` field to `GeneralSettings` interface in `GeneralSettingsPanel.tsx`
  - [ ] 3.2 Add channel selection UI (radio group or select dropdown) in the Updates section card, between the auto-update toggle and the version info row
  - [ ] 3.3 Add confirmation dialog (using existing `AlertDialog` component) when switching to beta channel
  - [ ] 3.4 Add "BETA" badge next to version number when beta channel is active
  - [ ] 3.5 Add i18n translation keys for all new UI strings (`settings.updates.channel`, `settings.updates.channelStable`, `settings.updates.channelBeta`, `settings.updates.channelBetaWarning`, `settings.updates.channelBetaBadge`)
  - [ ] 3.6 Wire UI to IPC calls `version:setChannel` and `version:getChannel`
  - [ ] 3.7 Ensure accessibility: radio group has proper `aria-label`, confirmation dialog has `DialogDescription`

- [ ] **Task 4: Privacy and security validation** (AC: #9)
  - [ ] 4.1 Verify no telemetry or user data is sent when channel preference changes
  - [ ] 4.2 Audit that `autoUpdater.setFeedURL` parameters remain unchanged (only `allowPrerelease` flag changes)
  - [ ] 4.3 Add audit log entry when channel is changed (via existing logger pattern)

## Dev Notes

### Architecture Patterns and Constraints

- **Backend snake_case / Frontend camelCase**: The setting key is `app.updateChannel` in the KG (follows existing naming like `app.autoUpdate`, `app.theme`). Frontend uses `updateChannel` as the camelCase property name.
- **SettingsService pattern**: Follow existing pattern in `SettingsService.initializeDefaultSettings()` (line 990-1123) for adding the new default setting. Settings are stored as `Setting` entity type in the Knowledge Graph.
- **IPC Handler pattern**: Follow the factory pattern used in `updateHandlers.ts`. Use `IPCHandlerFactory.register()` with schema validation and rate limiting.
- **Privacy-first**: `autoUpdater.autoDownload = false` and `autoUpdater.autoInstallOnAppQuit = false` must remain unchanged. The channel selection only affects which releases are visible during checks.

### Key Implementation Details

**electron-updater `allowPrerelease`**: This is the core mechanism. When `allowPrerelease = true`, electron-updater includes GitHub Releases marked with the `prerelease` flag. When `false` (default), only full releases are considered. This is a property on the `autoUpdater` object that can be set at any time before `checkForUpdates()` is called.

**No downgrade risk**: electron-updater's semver comparison naturally prevents downgrades. If a user is on beta `0.3.0-beta.1` and switches to stable, the next check will only offer `0.3.0` or higher stable releases. The user stays on their current version until a newer stable version is published.

**GitHub pre-release flag**: When creating a GitHub Release, the "This is a pre-release" checkbox sets the `prerelease` field in the GitHub API. electron-updater respects this flag via the `allowPrerelease` setting. The existing CI workflow (`release-production.yml`) already supports this.

**Preload bridge**: The renderer communicates with the main process via `window.kg.version.*` (see `src/main/preload.ts` line ~570). Two new methods must be added to the `versionAPI` object:
```typescript
// In src/main/preload.ts, add to versionAPI:
setChannel: (params: { channel: string }) => ipcRenderer.invoke('version:setChannel', params),
getChannel: () => ipcRenderer.invoke('version:getChannel'),
```

**electron-builder config gap**: The current `electron-builder.config.js` does NOT include `generateUpdatesFilesForAllChannels: true`. This property must be added to the top-level config so that electron-builder generates `beta.yml` / `beta-mac.yml` files alongside `latest.yml` when publishing pre-release versions. Without this, beta channel update checks will fail.

**Version comparison limitation**: The existing `isNewerVersion()` method in `SimpleVersionCheckService` (line 153-175) uses simple numeric split on `.` and does not handle pre-release semver tags (e.g., `0.3.0-beta.1`). For this story, this is acceptable because electron-updater performs its own semver comparison internally. However, if the UI needs to compare versions for display purposes, consider adding the `semver` package (already a transitive dependency via electron-updater) or noting this as a follow-up.

**Zod schema for channel validation**:
```typescript
// In updateHandlers.ts, define schema for version:setChannel
const setChannelSchema = z.object({
  channel: z.enum(['stable', 'beta']),
});
```

### Source Tree Components to Touch

| File | Change |
|------|--------|
| `src/services/kg/SettingsService.ts` | Add `app.updateChannel` default setting |
| `src/services/update/SimpleVersionCheckService.ts` | Add `setUpdateChannel()` method, read setting on init |
| `src/electron/handlers/migrated/updateHandlers.ts` | Add `version:setChannel` and `version:getChannel` IPC handlers |
| `src/main/preload.ts` | Add `setChannel` and `getChannel` to `versionAPI` object (line ~570) |
| `electron-builder.config.js` | Add `generateUpdatesFilesForAllChannels: true` to config |
| `src/renderer/src/components/settings/panels/GeneralSettingsPanel.tsx` | Add channel selector UI, beta badge, confirmation dialog |
| `src/renderer/src/hooks/app/useSettings.ts` | Add `updateChannel` to settings hook if needed |
| `src/renderer/src/pages/settings/useSettingsLogic.ts` | Wire channel setting to IPC |
| `src/locales/en.json` | Add i18n keys for channel UI |
| `src/locales/fr.json` | Add French translations for channel UI |
| `tests/unit/handlers/updateHandlers.test.ts` | Add tests for new IPC handlers |
| `tests/unit/services/SimpleVersionCheckService.test.ts` | Add tests for channel switching |
| `tests/setup/vitest.setup.ts` | Add i18n keys if needed for test mocks |

### Testing Standards Summary

- Use Vitest with real in-memory SQLite for SettingsService tests
- Mock `electron-updater` using existing mock at `tests/__mocks__/electron-updater.ts`
- Mock `electron` app module for version check tests
- All i18n keys must be added to `vitest.setup.ts` translation resources for happy-dom tests
- Follow existing test patterns in `tests/unit/handlers/settingsHandlers.test.ts`

### Project Structure Notes

- Aligns with existing Settings UI structure in `src/renderer/src/components/settings/panels/`
- IPC handlers follow existing factory pattern in `src/electron/handlers/migrated/`
- Setting storage follows KG entity pattern with `Setting` entity type
- No new files required -- all changes extend existing files
- Preload bridge must be updated to expose new IPC channels to renderer

### References

- [Source: src/services/kg/SettingsService.ts#initializeDefaultSettings] - Default settings pattern, line 990-1108
- [Source: src/services/update/SimpleVersionCheckService.ts#initializeService] - autoUpdater configuration, line 50-64
- [Source: src/electron/handlers/migrated/updateHandlers.ts] - Existing update IPC handlers
- [Source: src/renderer/src/components/settings/panels/GeneralSettingsPanel.tsx] - Existing Updates section UI
- [Source: docs/02-epics/09-application-update-management/09-epic-overview.md] - Epic overview, Theme 4
- [Source: _bmad-output/planning-artifacts/architecture.md#Auto-Update System] - Architecture decision: electron-updater 6.7.3, stable + beta channels via version tags
- [Source: _bmad-output/planning-artifacts/prd.md#Update Strategy] - PRD: "Beta channel considered for Growth"
- [Source: docs/02-epics/09-application-update-management/technical-implementation.md] - electron-builder config with `generateUpdatesFilesForAllChannels: true`
- [Source: src/main/preload.ts#versionAPI] - Preload bridge for version IPC calls, line 570-576
- [Source: electron-builder.config.js] - Build config (currently MISSING `generateUpdatesFilesForAllChannels`)

## Security Requirements

- HTTPS only for all update check API calls (already enforced by electron-updater GitHub provider)
- No user-identifying data sent during channel preference changes
- Channel preference stored locally in encrypted KG database only
- Validate channel value is strictly `'stable'` or `'beta'` via Zod schema on the IPC handler
- Log channel changes for audit trail without exposing sensitive data

## Privacy Considerations

- Channel selection is a local-only preference -- no server-side tracking
- No telemetry about which channel the user selects
- The only behavioral change is whether `allowPrerelease` is `true` or `false` on the next `checkForUpdates()` call
- Beta opt-in requires explicit user confirmation (confirmation dialog)

## Testing Requirements

1. **Unit Tests**:
   - SettingsService: `app.updateChannel` default value is `'stable'`
   - SettingsService: Can set and retrieve channel preference
   - SimpleVersionCheckService: `allowPrerelease` is `false` when channel is `'stable'`
   - SimpleVersionCheckService: `allowPrerelease` is `true` when channel is `'beta'`
   - SimpleVersionCheckService: `setUpdateChannel()` reconfigures autoUpdater at runtime
   - IPC handler `version:setChannel` validates input and persists setting
   - IPC handler `version:getChannel` returns current channel

2. **Integration Tests**:
   - Full flow: UI selects beta -> IPC call -> SettingsService persists -> autoUpdater reconfigured
   - Channel persists across service restart (re-initialization reads from KG)
   - Invalid channel value rejected by Zod schema

3. **UI Tests** (happy-dom):
   - Channel selector renders with correct default (stable)
   - Switching to beta shows confirmation dialog
   - Confirming beta shows "BETA" badge
   - Cancelling confirmation reverts to stable
   - All strings use i18n keys

## Definition of Done

- [ ] Implementation complete -- all tasks and subtasks done
- [ ] All existing tests still passing (no regressions)
- [ ] New unit tests written and passing (minimum 10 test cases)
- [ ] TypeScript type checking passes (`npm run typecheck`)
- [ ] ESLint passes with `--max-warnings=0` (`npm run lint`)
- [ ] Accessibility compliant -- dialog has `DialogDescription`, radio group has `aria-label`
- [ ] i18n complete -- all user-facing strings use translation keys, en.json and fr.json updated
- [ ] Privacy review -- no data leakage on channel change confirmed
- [ ] Documentation updated (this story file)

## Priority

**P2** - Important but not blocking. The stable channel works by default without this feature. This adds user choice for early adopters.

## Estimated Effort

**3 Story Points**

## Dependencies

- electron-updater v6.7.3 (already installed)
- `autoUpdater.allowPrerelease` API (available in electron-updater v6+)
- GitHub Releases with `prerelease` flag support (already available)
- Existing SettingsService and IPC handler infrastructure (already implemented)
- US-102 (auto check) -- channel setting affects which releases are discovered
- US-103 (version comparison) -- comparison logic must handle pre-release version strings (e.g., `0.3.0-beta.1`)

## Related User Stories

- US-101: Manual version check (channel affects which releases are returned)
- US-102: Automatic version check on launch (channel setting read at startup)
- US-103: Version comparison logic (must handle pre-release semver tags)
- US-108: Update reminder system (reminders respect selected channel)
- US-114: Privacy-preserving update checks (channel change must not leak data)

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6

### Debug Log References

N/A - Story creation only

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created
- Validation pass applied: added preload bridge task, electron-builder config gap, Zod schema example, version comparison limitation note

### File List

N/A - No implementation files created yet

---

**Status**: Ready for Dev
**Assignee**: TBD
**Sprint**: Sprint 2
**Last Updated**: 2026-02-26
