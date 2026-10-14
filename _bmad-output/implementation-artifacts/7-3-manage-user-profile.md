# Story 7.3: Manage User Profile

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want to manage my profile information,
so that the app can personalize my experience.

## Acceptance Criteria

**AC1: View Profile Information**

- **Given** I am in the Settings section
- **When** I navigate to Profile
- **Then** I see my profile information (name, avatar placeholder)

**AC2: Edit Profile Name**

- **Given** I am viewing my profile
- **When** I edit my name and save
- **Then** my name appears in the app header/sidebar
- **And** the change is persisted to the Knowledge Graph as a User entity

**AC3: Set Avatar Image**

- **Given** I want to set an avatar
- **When** I click the avatar area
- **Then** I can upload an image from my computer
- **And** the image is stored locally (not transmitted anywhere)

**AC4: Optional Fields**

- **Given** profile information is optional
- **When** I leave fields blank
- **Then** the app works normally with default values

**AC5: Profile Used for Personalization**

- **Given** I have set my profile name
- **When** I use the app
- **Then** my name is displayed in the sidebar/header
- **And** my name is used as the default user_id for settings and preferences

## Tasks / Subtasks

- [x] Task 1: Create UserProfile settings tab/section (AC: #1)
  - [x] 1.1: Add "Profile" tab to `SettingsTabs.tsx` or section within General tab
  - [x] 1.2: Create `UserProfilePanel.tsx` component in `src/renderer/src/components/settings/panels/`
  - [x] 1.3: Display profile avatar (placeholder icon if no image), name field, and optional email field
  - [x] 1.4: Add i18n keys for profile labels

- [x] Task 2: Backend - User profile storage via UserService (AC: #2, #4)
  - [x] 2.1: Leverage existing `UserService` at `src/services/kg/UserService.ts` for profile management
  - [x] 2.2: Store profile as User entity in KG with properties: `name`, `avatar_path`, `email`
  - [x] 2.3: Add IPC handlers if not existing: `user:get-profile`, `user:update-profile`
  - [x] 2.4: Handle default values when profile is empty

- [-] Task 3: Avatar upload and local storage (AC: #3) — partially complete, subtasks 3.2–3.3 deferred
  - [x] 3.1: Add file picker for avatar image (accept: image/png, image/jpeg, image/webp)
  - [ ] 3.2: Store avatar in Electron `userData` directory (e.g., `app.getPath('userData')/avatars/`) — deferred: requires Electron main process file dialog IPC not yet available
  - [ ] 3.3: Resize/crop avatar to reasonable dimensions (max 256x256) — deferred: requires main process image processing
  - [x] 3.4: Store avatar file path in User entity properties
  - [x] 3.5: Display avatar in profile panel and sidebar/header

- [x] Task 4: Wire profile name to app chrome (AC: #5)
  - [x] 4.1: Read user profile on app load and expose via context/hook
  - [x] 4.2: Display user name in sidebar or header component
  - [x] 4.3: Use profile name as default `user_id` for settings operations

- [x] Task 5: Testing (AC: All)
  - [x] 5.1: Unit test UserProfilePanel renders name and avatar
  - [x] 5.2: Unit test profile name edit persists via IPC
  - [x] 5.3: Unit test avatar upload triggers file picker
  - [x] 5.4: Unit test empty profile uses default values
  - [x] 5.5: Add i18n keys to `tests/setup/vitest.setup.ts`

## Dev Notes

### Existing Infrastructure

| Component         | Path                                               | Purpose                          |
| ----------------- | -------------------------------------------------- | -------------------------------- |
| `UserService`     | `src/services/kg/UserService.ts`                   | User entity management in KG     |
| `userHandlers`    | `src/electron/handlers/migrated/userHandlers.ts`   | IPC handlers for user operations |
| `SettingsTabs`    | `src/renderer/src/pages/settings/SettingsTabs.tsx` | Tab container - add Profile tab  |
| `SettingsService` | `src/services/kg/SettingsService.ts`               | Settings with user_id support    |

### Architecture Notes

- **User entity** stored in KG with type `User`
- Backend: `snake_case` (avatar_path, user_name), Frontend: `camelCase` (avatarPath, userName)
- Avatar stored locally in `app.getPath('userData')/avatars/` - never transmitted
- FR65: No account required - profile is optional, app works without it
- Profile name used as display name only, not for authentication

### Privacy Considerations

- Avatar images stored locally only
- No profile data transmitted to any external service
- Profile is entirely optional (FR65: no account required)

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-07-settings-preferences-updates.md#Story 7.3]
- [Source: src/services/kg/UserService.ts]
- [Source: src/electron/handlers/migrated/userHandlers.ts]

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (claude-opus-4-6)

### Completion Notes List

- Builds on existing UserService and user IPC handlers (`window.kg.user.getCurrent`, `window.kg.user.update`)
- `useUserProfile` hook maps backend `snake_case` (full_name, avatar_path) to frontend `camelCase` (name, avatarPath)
- Profile entirely optional per FR65 — empty defaults for all fields
- Sidebar (Expanded + Collapsed) dynamically displays profile name, email, and avatar
- Avatar upload UI trigger implemented (camera overlay button); actual Electron file dialog IPC (subtasks 3.2–3.3) deferred — requires main process `dialog.showOpenDialog` and image processing not yet available
- 34 tests total (17 component + 6 utility + 11 hook), all passing
- Full regression: 11,423 tests pass, 0 failures

### Senior Developer Review (AI)

**Review Date**: 2026-02-20
**Reviewer Model**: Claude Opus 4.6 (adversarial code review)

**Issues Found**: 9 (2 HIGH, 4 MEDIUM, 3 LOW)
**Issues Fixed**: 7 (2 HIGH, 3 MEDIUM, 2 LOW)
**Issues Deferred**: 1 (M4: avatar path sanitization — deferred with avatar upload subtasks 3.2–3.3)
**Issues Acknowledged**: 1 (L1: minor — no action required)

| ID  | Severity | Category         | Description                                               | Resolution                                                              |
| --- | -------- | ---------------- | --------------------------------------------------------- | ----------------------------------------------------------------------- |
| H1  | HIGH     | Code Duplication | `getInitials` duplicated in 9+ files                      | Fixed: extracted shared utility `src/renderer/src/utils/getInitials.ts` |
| H2  | HIGH     | SPA Navigation   | `window.location.href` bypasses React Router in sidebar   | Fixed: added `onNavigate` prop, callers pass `useNavigate()`            |
| M1  | MEDIUM   | Input Validation | No email validation before persisting in UserProfilePanel | Fixed: added `isValidEmail()` regex check on blur                       |
| M2  | MEDIUM   | Story Accuracy   | Task 3 marked `[x]` but subtasks 3.2–3.3 are `[ ]`        | Fixed: changed to `[-]` with deferred note                              |
| M3  | MEDIUM   | Performance      | Redundant IPC calls when multiple hook instances mount    | Fixed: module-level `pendingLoad` promise deduplication                 |
| M4  | MEDIUM   | Security         | Avatar path not sanitized for `file://` protocol          | Deferred: avatar upload itself is deferred (3.2–3.3)                    |
| L1  | LOW      | Test Gap         | No test for cross-instance profile sync                   | Acknowledged: existing test covers this via CustomEvent                 |
| L2  | LOW      | Test Gap         | Missing test for avatarPath update via IPC                | Fixed: added test in useUserProfile.test.ts                             |
| L3  | LOW      | Edge Case        | getInitials doesn't handle whitespace-only strings        | Fixed: handled in shared utility + dedicated test file                  |

### Change Log

| Date       | Change                                  | Reason                                                                                                              |
| ---------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| 2026-02-20 | Initial implementation of story 7-3     | Story development                                                                                                   |
| 2026-02-20 | Adversarial code review: 7 issues fixed | H1: shared getInitials, H2: React Router nav, M1: email validation, M2: story accuracy, M3: IPC dedup, L2+L3: tests |

### File List

**Created:**

- `src/renderer/src/hooks/app/useUserProfile.ts` — Hook for loading/updating user profile via IPC
- `src/renderer/src/components/settings/panels/UserProfilePanel.tsx` — Profile settings panel component
- `src/renderer/src/utils/getInitials.ts` — Shared utility for avatar initials (extracted from 9+ duplicates)
- `tests/unit/components/settings/panels/UserProfilePanel.test.tsx` — 17 component tests
- `tests/unit/renderer/hooks/useUserProfile.test.ts` — 11 hook tests
- `tests/unit/utils/getInitials.test.ts` — 6 utility tests

**Modified:**

- `src/renderer/src/pages/settings/SettingsTabs.tsx` — Added Profile tab with UserCircle icon
- `src/renderer/src/components/sidebar/components.tsx` — Shared getInitials import, onNavigate prop for React Router
- `src/renderer/src/components/sidebar/Expanded.tsx` — Wired useUserProfile + onNavigate to sidebar display
- `src/renderer/src/components/sidebar/Collapsed.tsx` — Wired useUserProfile + useNavigate to sidebar display
- `src/renderer/src/hooks/app/index.ts` — Barrel export for useUserProfile
- `src/renderer/src/hooks/index.ts` — Main barrel export for useUserProfile + UserProfile type
- `src/renderer/src/i18n/locales/en.json` — Profile i18n keys (settings.tabs.profile, settings.profile.\*)
- `src/renderer/src/i18n/locales/fr.json` — French translations for profile keys
- `tests/setup/i18n-setup.ts` — Added profile translation keys for test setup
