# Story 8.1: First-Run Welcome and Path Selection

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a new user,
I want to see a welcome screen with clear options to get started,
so that I understand what to do first and can begin using PersonalFlow immediately.

## Acceptance Criteria

**AC1: Welcome Screen on First Launch**

- **Given** I launch the app for the first time
- **When** the app opens
- **Then** I see a full-screen welcome page (not inside AppLayout sidebar)
- **And** I see the PersonalFlow logo/name and a brief value proposition
- **And** I see two primary paths: "Connect Gmail" and "Add Your First Contact"
- **And** I see a "Skip for now" link to bypass onboarding

**AC2: Path Descriptions**

- **Given** I am on the welcome screen
- **When** I read the path options
- **Then** each path has a brief description of what it does
- **And** "Connect Gmail" explains: discover contacts automatically from email
- **And** "Add Your First Contact" explains: get started with manual entry

**AC3: Skip Onboarding**

- **Given** I don't want to choose yet
- **When** I click "Skip for now"
- **Then** I enter the main app Dashboard with the sidebar layout
- **And** `onboarding_completed` is set to `1` on the User record
- **And** I can access onboarding later from Settings

**AC4: Returning User Bypass**

- **Given** I have completed onboarding previously (`onboarding_completed = 1`)
- **When** I launch the app
- **Then** I go directly to the Dashboard (no welcome screen)
- **And** the welcome route is never rendered

**AC5: Path Navigation**

- **Given** I am on the welcome screen
- **When** I click "Connect Gmail"
- **Then** I navigate to the Gmail onboarding flow (Story 8.2)
- **When** I click "Add Your First Contact"
- **Then** I navigate to the manual contact onboarding flow (Story 8.3)

## Tasks / Subtasks

- [ ] Task 1: Backend — Implement onboarding status IPC handlers (AC: #3, #4)
  - [ ] 1.1: Implement `user:getOnboarding` IPC handler in `userHandlers.ts` — reads `onboarding_completed` and `onboarding_step` from User record
  - [ ] 1.2: Implement `user:updateOnboarding` IPC handler — updates `onboarding_step` and optionally `onboarding_completed` on User record
  - [ ] 1.3: Verify User table has `onboarding_completed` (integer 0/1) and `onboarding_step` (integer) columns (already in `database.ts` types)
  - [ ] 1.4: Add `getOnboardingStatus()` and `updateOnboardingStatus()` methods to UserService if not already present

- [ ] Task 2: Frontend — Create Welcome page component (AC: #1, #2)
  - [ ] 2.1: Create `Welcome.tsx` page in `src/renderer/src/pages/Welcome.tsx`
  - [ ] 2.2: Design full-screen layout with centered content (no sidebar — NOT wrapped in AppLayout)
  - [ ] 2.3: Add PersonalFlow logo/branding area at top
  - [ ] 2.4: Create two path cards: "Connect Gmail" (Mail icon) and "Add Your First Contact" (UserPlus icon)
  - [ ] 2.5: Each card has title, description, and arrow/CTA button
  - [ ] 2.6: Add "Skip for now" text link at bottom

- [ ] Task 3: Frontend — Create `useOnboarding` hook (AC: #3, #4)
  - [ ] 3.1: Create `useOnboarding.ts` hook in `src/renderer/src/hooks/app/`
  - [ ] 3.2: On mount, call `window.kg.invoke('user:getOnboarding')` to fetch status
  - [ ] 3.3: Expose `isCompleted`, `currentStep`, `loading`, `completeOnboarding()`, `updateStep()`
  - [ ] 3.4: `completeOnboarding()` calls `window.kg.invoke('user:updateOnboarding', step, true)`

- [ ] Task 4: Frontend — Add routing for onboarding flow (AC: #4, #5)
  - [ ] 4.1: Add `/welcome` route to `AppRoutes.tsx` — renders Welcome WITHOUT AppLayout wrapper
  - [ ] 4.2: Add redirect logic: if `onboarding_completed === 0`, redirect `/` and `/dashboard` to `/welcome`
  - [ ] 4.3: If `onboarding_completed === 1`, redirect `/welcome` to `/dashboard`
  - [ ] 4.4: Add routes for `/onboarding/gmail` (Story 8.2) and `/onboarding/manual` (Story 8.3) as placeholders

- [ ] Task 5: i18n — Add translation keys (AC: #1, #2)
  - [ ] 5.1: Add `onboarding.*` keys to `en.json`: `welcome.title`, `welcome.subtitle`, `welcome.gmailPath.title`, `welcome.gmailPath.description`, `welcome.manualPath.title`, `welcome.manualPath.description`, `welcome.skip`
  - [ ] 5.2: Add corresponding French translations to `fr.json`

- [ ] Task 6: Testing (AC: All)
  - [ ] 6.1: Unit test `useOnboarding` hook — fetches status, exposes correct state, updates onboarding
  - [ ] 6.2: Component test `Welcome.tsx` — renders all path options, skip link, handles clicks
  - [ ] 6.3: Test routing logic — first-run redirects to `/welcome`, returning user goes to `/dashboard`
  - [ ] 6.4: Add all new i18n keys to `tests/setup/vitest.setup.ts` `resources.en.translation`

## Dev Notes

### Existing Infrastructure

| Component      | Path                                     | Purpose                                                                                      |
| -------------- | ---------------------------------------- | -------------------------------------------------------------------------------------------- |
| `User` type    | `src/types/database.ts`                  | Already has `onboarding_completed: number` and `onboarding_step: number` fields              |
| IPC types      | `src/types/ipc.ts`                       | Already declares `user:getOnboarding` and `user:updateOnboarding` channel signatures         |
| `IUserService` | `src/types/services.ts`                  | Already declares `getOnboardingStatus()`, `updateOnboardingStatus()`, `completeOnboarding()` |
| `AppRoutes`    | `src/renderer/src/layout/AppRoutes.tsx`  | Current routing — all routes wrapped in AppLayout                                            |
| `Dashboard`    | `src/renderer/src/pages/Dashboard.tsx`   | Current default `/` route — will redirect to `/welcome` on first run                         |
| `useTheme`     | `src/renderer/src/hooks/app/useTheme.ts` | Already used in AppRoutes — theme works globally                                             |

**IMPORTANT: IPC handlers and UserService methods for onboarding are declared in types but NOT yet implemented.** The types exist as a contract — implementation is needed.

### Key Architecture Decisions

**Welcome Page Layout:**

- The Welcome page renders OUTSIDE of `AppLayout` (no sidebar, no header)
- It's a full-screen centered layout similar to a login/splash screen
- Once onboarding is complete, all subsequent navigation uses `AppLayout`

**Onboarding State Management:**

- Onboarding status is stored on the `User` record (not KG Settings)
- `onboarding_completed`: 0 = not done, 1 = done (integer for SQLite compatibility)
- `onboarding_step`: tracks which step user is on (0 = welcome, 1 = gmail/manual, 2 = completion)
- This is different from Settings (which are KG entities) — User is a separate table

**Routing Strategy:**

- Use a top-level check in `AppRoutes` (or a wrapper component) that reads onboarding status
- If not completed → redirect to `/welcome`
- If completed → normal routing
- `/welcome` route does NOT use `AppLayout` wrapper

**Naming Conventions (CRITICAL):**

- Backend/Database: `snake_case` (`onboarding_completed`, `onboarding_step`)
- Frontend: `camelCase` (`onboardingCompleted`, `isCompleted`, `currentStep`)
- The `useOnboarding` hook handles the transformation

### Testing Standards

**Unit tests required (>80% coverage):**

- Use Vitest with happy-dom (renderer tests)
- Mock `window.kg.invoke` for IPC calls
- Add all new i18n keys to `tests/setup/vitest.setup.ts` `resources.en.translation`
- Use `role` and `aria-*` queries for component tests (custom components may not forward `data-testid`)

### Project Structure Notes

- Pages: `src/renderer/src/pages/`
- Hooks: `src/renderer/src/hooks/app/`
- Routing: `src/renderer/src/layout/AppRoutes.tsx`
- i18n locales: `src/renderer/src/i18n/locales/{en,fr}.json`
- IPC handlers: `src/electron/handlers/migrated/userHandlers.ts`
- User service: `src/services/kg/UserService.ts`

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-08-onboarding-first-run.md#Story 8.1]
- [Source: _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md#FR73]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md#Journey 1: Léa's First Hour]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md#Empty States]
- [Source: src/types/database.ts#User]
- [Source: src/types/ipc.ts#user:getOnboarding]
- [Source: src/types/services.ts#IUserService]
- [Source: src/renderer/src/layout/AppRoutes.tsx]

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (claude-opus-4-6)

### Completion Notes List

- Story created with thorough analysis of existing onboarding type contracts (User, IPC, IUserService)
- Onboarding state lives on User record (separate from KG Settings entities)
- Welcome page renders outside AppLayout — full-screen experience
- IPC handlers and UserService methods exist as type contracts but need implementation
- Routing strategy uses redirect-based onboarding gating

### File List

- src/renderer/src/pages/Welcome.tsx (new)
- src/renderer/src/hooks/app/useOnboarding.ts (new)
- src/renderer/src/AppRoutes.tsx (modified — added /welcome, /onboarding/\* routes)
- src/services/kg/UserService.ts (modified — added getOnboardingState, updateOnboardingState)
- src/electron/handlers/migrated/userHandlers.ts (modified — added onboarding IPC handlers)
- src/main/preload.ts (modified — exposed user.getOnboarding, user.updateOnboarding)
- src/renderer/src/i18n/locales/en.json (modified — added onboarding.welcome.\* keys)
- src/renderer/src/i18n/locales/fr.json (modified — added onboarding.welcome.\* keys)
- tests/setup/vitest.setup.ts (modified — added onboarding mock translations)
- tests/unit/pages/Welcome.test.tsx (new)
- tests/unit/hooks/useOnboarding.test.ts (new)
