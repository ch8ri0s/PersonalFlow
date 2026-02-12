# Story 7.3: Manage User Profile

Status: ready-for-dev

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

- [ ] Task 1: Create UserProfile settings tab/section (AC: #1)
  - [ ] 1.1: Add "Profile" tab to `SettingsTabs.tsx` or section within General tab
  - [ ] 1.2: Create `UserProfilePanel.tsx` component in `src/renderer/src/components/settings/panels/`
  - [ ] 1.3: Display profile avatar (placeholder icon if no image), name field, and optional email field
  - [ ] 1.4: Add i18n keys for profile labels

- [ ] Task 2: Backend - User profile storage via UserService (AC: #2, #4)
  - [ ] 2.1: Leverage existing `UserService` at `src/services/kg/UserService.ts` for profile management
  - [ ] 2.2: Store profile as User entity in KG with properties: `name`, `avatar_path`, `email`
  - [ ] 2.3: Add IPC handlers if not existing: `user:get-profile`, `user:update-profile`
  - [ ] 2.4: Handle default values when profile is empty

- [ ] Task 3: Avatar upload and local storage (AC: #3)
  - [ ] 3.1: Add file picker for avatar image (accept: image/png, image/jpeg, image/webp)
  - [ ] 3.2: Store avatar in Electron `userData` directory (e.g., `app.getPath('userData')/avatars/`)
  - [ ] 3.3: Resize/crop avatar to reasonable dimensions (max 256x256)
  - [ ] 3.4: Store avatar file path in User entity properties
  - [ ] 3.5: Display avatar in profile panel and sidebar/header

- [ ] Task 4: Wire profile name to app chrome (AC: #5)
  - [ ] 4.1: Read user profile on app load and expose via context/hook
  - [ ] 4.2: Display user name in sidebar or header component
  - [ ] 4.3: Use profile name as default `user_id` for settings operations

- [ ] Task 5: Testing (AC: All)
  - [ ] 5.1: Unit test UserProfilePanel renders name and avatar
  - [ ] 5.2: Unit test profile name edit persists via IPC
  - [ ] 5.3: Unit test avatar upload triggers file picker
  - [ ] 5.4: Unit test empty profile uses default values
  - [ ] 5.5: Add i18n keys to `tests/setup/vitest.setup.ts`

## Dev Notes

### Existing Infrastructure

| Component | Path | Purpose |
|-----------|------|---------|
| `UserService` | `src/services/kg/UserService.ts` | User entity management in KG |
| `userHandlers` | `src/electron/handlers/migrated/userHandlers.ts` | IPC handlers for user operations |
| `SettingsTabs` | `src/renderer/src/pages/settings/SettingsTabs.tsx` | Tab container - add Profile tab |
| `SettingsService` | `src/services/kg/SettingsService.ts` | Settings with user_id support |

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

- [Source: _bmad-output/planning-artifacts/epics.md#Story 7.3]
- [Source: src/services/kg/UserService.ts]
- [Source: src/electron/handlers/migrated/userHandlers.ts]

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (claude-opus-4-6)

### Completion Notes List

- Builds on existing UserService and user handlers
- Avatar stored locally in userData directory
- Profile entirely optional per FR65

### File List

_To be filled during implementation_
