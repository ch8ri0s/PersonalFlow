# Story 6.9: No Account Required

Status: ready-for-dev

## Story

As a user,
I want to use the app without creating an account,
So that I don't have to provide personal information to use the product.

## Acceptance Criteria

1. **Given** I launch the app for the first time **When** I complete onboarding **Then** I am not required to create an account or sign in **And** I am not required to provide email, phone, or personal info

2. **Given** I am using the app **When** I access any core feature **Then** no login or authentication is required

3. **Given** the app has optional cloud features (future) **When** they are available **Then** they are clearly marked as optional **And** core functionality remains available without account

## Tasks / Subtasks

- [ ] Task 1: Audit onboarding flow for account requirements (AC: #1)
  - [ ] 1.1: Review existing onboarding flow and verify no account creation step exists
  - [ ] 1.2: Verify no email or personal info collection during first launch
  - [ ] 1.3: Document the onboarding flow to confirm account-free experience
  - [ ] 1.4: If any account prompts exist, remove them or make explicitly optional

- [ ] Task 2: Audit core features for authentication gates (AC: #2)
  - [ ] 2.1: Scan all IPC handlers for any authentication/login checks
  - [ ] 2.2: Scan all renderer routes for any auth guards or login redirects
  - [ ] 2.3: Verify UserService does not require account creation for core operations
  - [ ] 2.4: Document any features that currently require authentication (should be none for core)

- [ ] Task 3: Add "no account required" privacy assurance UI (AC: #1, #3)
  - [ ] 3.1: Add privacy assurance text to onboarding flow: "No account required - your data stays on your device"
  - [ ] 3.2: Add note in privacy settings section confirming no account is needed
  - [ ] 3.3: If future cloud features are referenced, clearly label them as "Optional - requires account"
  - [ ] 3.4: Add i18n keys for all assurance messages

- [ ] Task 4: Create architectural guard against accidental auth requirements (AC: #2)
  - [ ] 4.1: Add code comment/documentation in main entry point confirming no-auth-required policy
  - [ ] 4.2: Verify `src/services/kg/UserService.ts` creates a local-only user profile without external auth
  - [ ] 4.3: Ensure UserService auto-creates a default user on first launch (no sign-up required)

- [ ] Task 5: Test coverage (AC: All)
  - [ ] 5.1: Integration test: app launches and reaches main screen without any login prompts
  - [ ] 5.2: Unit test: all core IPC handlers work without auth tokens or user credentials
  - [ ] 5.3: Unit test: UserService creates default user automatically on first access
  - [ ] 5.4: Audit test: scan codebase for login/signup/auth gate patterns and verify none block core features

## Dev Notes

### DO NOT REINVENT - These Already Exist

| What | Location | Use Instead Of |
|------|----------|----------------|
| UserService | `src/services/kg/UserService.ts` | Already creates local-only user |
| SettingsService | `src/services/kg/SettingsService.ts` | Already works without account |
| EntityService | `src/services/kg/EntityServiceFacade.ts` | Already works without account |
| Handler factory | `src/electron/handlers/IpcHandlerFactory.ts` | Handlers have no auth layer |

### Architecture Compliance

- PersonalFlow is designed as a local-first desktop app - no account should EVER be required for core features
- This story is primarily an audit and verification story, not a feature build
- UserService should auto-provision a local user profile on first launch using `globalThis.crypto.randomUUID()`
- OAuth tokens for integrations (Gmail) are separate from "user accounts" - integrations are optional
- No external authentication service (Auth0, Firebase Auth, etc.) should be present in the codebase
- Any future cloud features must be strictly opt-in and clearly labeled
- Add i18n keys for privacy assurance text

### References

- [Source: _bmad-output/planning-artifacts/architecture.md#Privacy] - No account required, local-first
- [Source: _bmad-output/planning-artifacts/epics.md#Story-6.9] - Acceptance criteria

## Dev Agent Record

### Agent Model Used

{{agent_model_name_version}}

### Debug Log References

### Completion Notes List

### File List
