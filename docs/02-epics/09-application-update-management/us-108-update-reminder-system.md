# US-108: Update Reminder System

Status: ready-for-dev

## Story

As a PersonalFLOW user who has deferred an available update,
I want to be reminded about pending updates at configurable intervals,
so that I stay informed about important updates without feeling pressured or interrupted.

## Acceptance Criteria

1. - [ ] Configurable reminder intervals: daily, weekly, on each app launch, or never
2. - [ ] Non-intrusive toast notification using existing `ToastWithProgress` component
3. - [ ] "Don't remind me again for this version" option per deferred update
4. - [ ] Security updates bypass "don't remind" and always show a reminder (with distinct visual styling)
5. - [ ] Reminder preferences persisted via KG `SettingsService` (entity type `Setting`, category `update_reminders`)
6. - [ ] Snooze action on toast: dismiss current reminder, reschedule next per interval
7. - [ ] "View Update" action on toast: opens the Update Available modal (US-106)
8. - [ ] Reminder state resets automatically when a new version is published
9. - [ ] Reminders only fire if an update was previously detected and deferred (not on first discovery)
10. - [ ] All user-facing strings use i18n translation keys via `useTranslation()`
11. - [ ] Accessibility: toast notifications are announced to screen readers via `role="status"` or `aria-live="polite"`

## Tasks / Subtasks

- [ ] Task 1: Define reminder settings schema and IPC channels (AC: #1, #5)
  - [ ] 1.1 Create `UpdateReminderSettings` interface in `src/types/update.ts`
  - [ ] 1.2 Add `update_reminders` settings category to `SettingsService`
  - [ ] 1.3 Register IPC channels: `settings:get-update-reminders`, `settings:update-reminder-preferences`
  - [ ] 1.4 Add Zod validation schemas for reminder settings IPC input

- [ ] Task 2: Implement `UpdateReminderService` in main process (AC: #1, #3, #4, #8, #9)
  - [ ] 2.1 Create `src/services/update/UpdateReminderService.ts`
  - [ ] 2.2 Implement `shouldShowReminder()` logic: check interval, last shown timestamp, dismissed versions
  - [ ] 2.3 Implement security update escalation: override "don't remind" for security-flagged releases
  - [ ] 2.4 Implement `scheduleNextReminder()` using `setTimeout`/app lifecycle hooks (no external scheduler library)
  - [ ] 2.5 Implement `resetReminderState()` called when new version is detected
  - [ ] 2.6 Implement `dismissVersion(version: string)` to persist per-version "don't remind" flag

- [ ] Task 3: Implement reminder trigger points (AC: #1, #6, #9)
  - [ ] 3.1 Hook into app `ready` event for "on each launch" interval
  - [ ] 3.2 Hook into `UpdateService` "update-available" event to track deferred updates
  - [ ] 3.3 Implement daily/weekly interval scheduling via `setTimeout` (calculate ms to next reminder)
  - [ ] 3.4 Send `update-reminder` event to renderer via `webContents.send()`

- [ ] Task 4: Implement renderer-side reminder notification (AC: #2, #6, #7, #10, #11)
  - [ ] 4.1 Create `useUpdateReminder` hook in `src/renderer/src/hooks/app/`
  - [ ] 4.2 Listen for `update-reminder` IPC event from main process
  - [ ] 4.3 Display `ToastWithProgress` with "View Update" and "Snooze" actions
  - [ ] 4.4 Apply distinct styling for security update reminders (warning variant)
  - [ ] 4.5 Add i18n keys: `updates.reminder.*` to `en.json` and `fr.json`
  - [ ] 4.6 Ensure toast uses `aria-live="polite"` for screen reader announcement

- [ ] Task 5: Implement reminder preferences UI (AC: #1, #3, #5)
  - [ ] 5.1 Add "Update Reminders" section to Settings page (`src/renderer/src/pages/settings/`)
  - [ ] 5.2 Interval selector: radio group or dropdown (daily / weekly / on launch / never)
  - [ ] 5.3 List of dismissed versions with "Re-enable" action
  - [ ] 5.4 Persist preferences via `settings:update-reminder-preferences` IPC channel

- [ ] Task 6: Write tests (AC: all)
  - [ ] 6.1 Unit tests for `UpdateReminderService` (shouldShowReminder logic, interval calculations, security override)
  - [ ] 6.2 Unit tests for `useUpdateReminder` hook (event handling, toast display)
  - [ ] 6.3 Integration tests for settings persistence round-trip via SettingsService
  - [ ] 6.4 Test reminder state reset when new version is detected

## Dev Notes

### Architecture Patterns and Constraints

- **Backend uses `snake_case`**: All settings keys, DB fields, and service method parameters use `snake_case` (e.g., `reminder_interval`, `last_shown_at`, `dismissed_versions`).
- **Frontend uses `camelCase`**: React hooks, component props, and state use `camelCase` (e.g., `reminderInterval`, `lastShownAt`).
- **Transformer layer**: IPC handler must convert between the two naming conventions at the boundary.
- **ServiceResult pattern**: `UpdateReminderService` methods must return `ServiceResult<T>`, never throw.
- **SettingsService integration**: Use existing `SettingsService.updateSetting()` / `SettingsService.getSetting()` with `category: 'update_reminders'`. Settings are stored as KG `Setting` entities.
- **Toast notifications**: Reuse existing `ToastWithProgress` component (`src/renderer/src/components/ui/ToastWithProgress.tsx`) with `react-hot-toast`. Do NOT introduce `sonner` or any new toast library.
- **No external scheduler**: Use `setTimeout` for interval scheduling and app lifecycle hooks (`app.on('ready')`, `app.on('activate')`). PersonalFLOW does not have a background task scheduler yet. **Edge case**: `setTimeout` drifts after macOS sleep/wake. Re-evaluate `shouldShowReminder()` on `powerMonitor.on('resume')` to catch missed intervals rather than relying solely on timer accuracy.
- **IPC security**: All new IPC channels must be registered in `src/electron/handlers/securityConfig.ts` with Zod validation and rate limiting.
- **i18n**: All user-facing strings must use translation keys. Add keys to both `src/renderer/src/i18n/locales/en.json` and `fr.json`.

### Source Tree Components to Touch

**New files:**
- `src/services/update/UpdateReminderService.ts` - Main process reminder logic
- `src/types/update.ts` - Shared types (or extend existing if it exists)
- `src/renderer/src/hooks/app/useUpdateReminder.ts` - Renderer hook
- `tests/unit/services/UpdateReminderService.test.ts` - Unit tests
- `tests/unit/hooks/useUpdateReminder.test.ts` - Hook tests

**Modified files:**
- `src/electron/handlers/migrated/settingsHandlers.ts` - Add reminder IPC channels
- `src/electron/handlers/securityConfig.ts` - Register new IPC channels
- `src/electron/serviceManager.ts` - Instantiate UpdateReminderService
- `src/main/preload.ts` - Expose `update-reminder` event
- `src/renderer/src/pages/settings/` - Add reminder preferences UI section
- `src/renderer/src/i18n/locales/en.json` - Add `updates.reminder.*` keys
- `src/renderer/src/i18n/locales/fr.json` - Add `updates.reminder.*` keys
- `src/renderer/src/layout/AppLayout.tsx` - Mount `useUpdateReminder` hook

### Testing Standards

- Use Vitest with real in-memory SQLite for service tests (unmock `better-sqlite3` and `better-sqlite3-multiple-ciphers`).
- Use `happy-dom` environment for renderer/hook tests.
- Mock `react-hot-toast` in hook tests (already aliased in vitest.config.ts).
- Add i18n translation keys to `tests/setup/vitest.setup.ts` for any new keys used in tested components.
- Mock IPC calls with `vi.fn()` for renderer-side tests.
- All tests must pass `npm run typecheck` and `npm run lint` (ESLint `--max-warnings=0`).

### Key Interfaces

```typescript
// src/types/update.ts
export type ReminderInterval = 'daily' | 'weekly' | 'on_launch' | 'never';

// Default values for first-time initialization:
//   reminder_interval: 'weekly', last_shown_at: null, dismissed_versions: [], is_security_override: true
export interface UpdateReminderSettings {
  reminder_interval: ReminderInterval;
  last_shown_at: string | null;       // ISO 8601 timestamp
  dismissed_versions: string[];        // versions user said "don't remind"
  is_security_override: boolean;       // true = always remind for security updates
}

export interface UpdateReminderEvent {
  version: string;
  release_date: string;
  is_security_update: boolean;
  release_notes_url: string;
}
```

```typescript
// src/services/update/UpdateReminderService.ts
export class UpdateReminderService {
  constructor(
    private settingsService: SettingsService,
    private logger: Logger
  ) {}

  async shouldShowReminder(
    pendingVersion: string,
    options: { is_security_update: boolean }
  ): Promise<ServiceResult<boolean>> { /* ... */ }

  async updatePreferences(
    preferences: Partial<UpdateReminderSettings>
  ): Promise<ServiceResult<void>> { /* ... */ }

  async dismissVersion(version: string): Promise<ServiceResult<void>> { /* ... */ }

  async resetForNewVersion(newVersion: string): Promise<ServiceResult<void>> { /* ... */ }

  async getPreferences(): Promise<ServiceResult<UpdateReminderSettings>> { /* ... */ }
}
```

### Reminder Interval Logic

```
shouldShowReminder(version, { is_security_update }):
  1. Load preferences from SettingsService
  2. If interval === 'never' AND NOT is_security_update → return false
  3. If version in dismissed_versions AND NOT is_security_update → return false
  4. If interval === 'on_launch' → return true (caller checks on app ready)
  5. If interval === 'daily' → return (now - last_shown_at) >= 24h
  6. If interval === 'weekly' → return (now - last_shown_at) >= 7d
  7. If is_security_update → return true (always, regardless of prefs)
```

### Project Structure Notes

- Follows existing service placement pattern: `src/services/update/` alongside future `UpdateService.ts` and `UpdateVerificationService.ts`.
- Hook follows existing pattern: `src/renderer/src/hooks/app/` alongside `useSettings.ts`, `useToast.ts`.
- Settings UI follows existing pattern in `src/renderer/src/pages/settings/`.
- IPC handlers follow migrated handler pattern in `src/electron/handlers/migrated/`.

### References

- [Source: docs/02-epics/09-application-update-management/09-epic-overview.md#Theme 2] - Epic context and story placement
- [Source: docs/02-epics/09-application-update-management/technical-implementation.md] - UpdateService architecture, IPC patterns
- [Source: docs/02-epics/09-application-update-management/us-101-manual-version-check.md] - Manual check flow this builds upon
- [Source: docs/02-epics/09-application-update-management/us-104-sha512-verification.md] - Verification service patterns
- [Source: src/services/kg/SettingsService.ts] - SettingsService API, SettingEntity interface, category-based storage
- [Source: src/renderer/src/components/ui/ToastWithProgress.tsx] - Toast component API and variant system
- [Source: src/electron/handlers/securityConfig.ts] - IPC channel registration pattern
- [Source: CLAUDE.md#Naming Conventions] - snake_case backend / camelCase frontend rule
- [Source: CLAUDE.md#Accessibility Checklist] - Accessibility requirements for notifications

## Security Requirements
- Reminder preferences stored locally via KG SettingsService (no remote transmission)
- No user data or update check behavior sent externally
- Security update classification sourced from GitHub release metadata: check for `security` label on the release, or a `[security]` prefix in the release title. If the `UpdateService` (US-102) already flags `is_security_update` in its cached update info, use that field directly.
- Reminder IPC channels must have Zod validation and rate limiting

## Privacy Considerations
- Reminders use locally cached update info only; no network call triggered by reminder display
- No tracking of how many times a user dismisses or defers updates
- "Don't remind" preference is per-version and user-controlled
- Settings are stored in the local KG database, never transmitted

## Testing Requirements
1. **Unit Tests**:
   - `shouldShowReminder` for each interval type (daily, weekly, on_launch, never)
   - Security update override bypasses "don't remind" and "never" interval
   - `dismissVersion` adds version to dismissed list
   - `resetForNewVersion` clears dismissed list and last_shown_at
   - Interval calculation edge cases (midnight boundary, timezone)

2. **Integration Tests**:
   - Settings persistence round-trip: save preferences, reload, verify
   - IPC channel: invoke `settings:get-update-reminders`, verify response schema
   - Reminder service + SettingsService integration with real SQLite

3. **Renderer Tests**:
   - `useUpdateReminder` hook displays toast on `update-reminder` event
   - "Snooze" action dismisses toast and invokes IPC to update `last_shown_at`
   - "View Update" action opens update modal
   - Security update toast uses warning variant
   - i18n keys render correctly

## Definition of Done
- [ ] Implementation complete for all tasks
- [ ] All unit and integration tests passing
- [ ] TypeScript type checking passes (`npm run typecheck`)
- [ ] ESLint passes with zero warnings (`npm run lint`)
- [ ] i18n keys added for English and French
- [ ] Accessibility: toast announced to screen readers
- [ ] Settings UI section for reminder preferences functional
- [ ] Security update escalation verified in tests
- [ ] No new dependencies introduced (reuse existing toast, settings, IPC infrastructure)
- [ ] Documentation: inline JSDoc on public API of `UpdateReminderService`

## Priority
**P2** - Important for user experience but not blocking core update functionality

## Estimated Effort
**3 Story Points**

## Dependencies
- US-102: Automatic version check on launch (provides the trigger for detecting deferred updates)
- US-106: Update available modal (opened by "View Update" action on reminder toast)
- KG SettingsService (existing, operational)
- ToastWithProgress component (existing, operational)

## Related User Stories
- US-102: Automatic version check on launch
- US-106: Update available modal with verification status
- US-107: Release notes display with changelog
- US-114: Privacy-preserving update checks

---

**Status**: Ready for Development
**Assignee**: TBD
**Sprint**: Sprint 2
**Last Updated**: 2026-02-26
