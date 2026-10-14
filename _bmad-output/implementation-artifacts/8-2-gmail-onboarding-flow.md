# Story 8.2: Gmail Onboarding Flow

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a new user,
I want a guided flow to connect Gmail during onboarding,
so that I can quickly populate my Knowledge Graph with contacts from my email.

## Acceptance Criteria

**AC1: Gmail Explanation Screen**

- **Given** I selected "Connect Gmail" on the welcome screen (Story 8.1)
- **When** the Gmail onboarding flow starts
- **Then** I see a brief explanation of what Gmail access provides
- **And** I see what data will and won't be accessed (email metadata only, not content)
- **And** I see a privacy reassurance ("All processing happens locally on your device")

**AC2: OAuth Connection**

- **Given** I am in the Gmail onboarding flow
- **When** I click "Connect Gmail"
- **Then** the OAuth flow begins (reuses Epic 5 Story 5.1 infrastructure)
- **And** I see progress/loading state as the connection is established
- **And** I can cancel and go back to the welcome screen

**AC3: Contact Discovery Progress**

- **Given** Gmail connects successfully during onboarding
- **When** the connection completes
- **Then** contact discovery begins automatically (reuses Epic 5 Story 5.2 infrastructure)
- **And** I see real-time progress ("Scanning your emails...", "Finding contacts...")
- **And** I see a count of contacts discovered so far

**AC4: Discovery Completion**

- **Given** contact discovery completes during onboarding
- **When** contacts are found
- **Then** I see a summary screen ("Found 247 contacts!")
- **And** I see a breakdown: X contacts, Y companies detected
- **And** I see a "Continue" button to proceed to the completion screen (Story 8.4)

**AC5: Error Handling**

- **Given** I am in the Gmail onboarding flow
- **When** OAuth fails or discovery encounters an error
- **Then** I see a clear error message with recovery options
- **And** I can retry the connection or skip to manual onboarding (Story 8.3)
- **And** I am never stuck on an error screen with no way forward

## Tasks / Subtasks

- [ ] Task 1: Frontend — Create Gmail onboarding page (AC: #1, #2)
  - [ ] 1.1: Create `GmailOnboarding.tsx` page in `src/renderer/src/pages/onboarding/`
  - [ ] 1.2: Design multi-step layout: Explanation → Connect → Progress → Summary
  - [ ] 1.3: Step 1 — Explanation screen with privacy info, data access details, and "Connect" CTA
  - [ ] 1.4: Step 2 — Connection screen with loading spinner and cancel button
  - [ ] 1.5: Add "Back to Welcome" link to return to Story 8.1

- [ ] Task 2: Frontend — Integrate OAuth flow (AC: #2)
  - [ ] 2.1: Reuse Epic 5 OAuth infrastructure (`window.kg.invoke` for Gmail auth channels)
  - [ ] 2.2: Trigger OAuth when user clicks "Connect Gmail" on explanation screen
  - [ ] 2.3: Handle OAuth success → transition to discovery step
  - [ ] 2.4: Handle OAuth failure → show error with retry/skip options
  - [ ] 2.5: Handle OAuth cancel → return to explanation screen

- [ ] Task 3: Frontend — Contact discovery progress UI (AC: #3, #4)
  - [ ] 3.1: Step 3 — Discovery progress screen with animated progress indicator
  - [ ] 3.2: Show real-time count of contacts/companies discovered (poll or listen to IPC events)
  - [ ] 3.3: Step 4 — Summary screen showing total contacts and companies found
  - [ ] 3.4: Add "Continue" button on summary to navigate to completion (Story 8.4 `/onboarding/complete`)
  - [ ] 3.5: Reuse Epic 5 Story 5.2 discovery infrastructure for actual contact scanning

- [ ] Task 4: Frontend — Error handling and navigation (AC: #5)
  - [ ] 4.1: Create error state component with clear message and action buttons
  - [ ] 4.2: "Retry" button to restart OAuth flow
  - [ ] 4.3: "Try Manual Instead" link to navigate to `/onboarding/manual` (Story 8.3)
  - [ ] 4.4: "Skip for Now" link to complete onboarding and go to Dashboard

- [ ] Task 5: Routing — Add onboarding routes (AC: All)
  - [ ] 5.1: Add `/onboarding/gmail` route to `AppRoutes.tsx` — renders WITHOUT AppLayout
  - [ ] 5.2: Update `onboarding_step` via `useOnboarding` hook (from Story 8.1) as user progresses
  - [ ] 5.3: Guard route — redirect to Dashboard if onboarding already completed

- [ ] Task 6: i18n — Add translation keys (AC: All)
  - [ ] 6.1: Add `onboarding.gmail.*` keys to `en.json`: `title`, `explanation`, `privacyNote`, `dataAccess`, `connectButton`, `connecting`, `discovering`, `discoveryProgress`, `summary.title`, `summary.contacts`, `summary.companies`, `summary.continue`, `error.title`, `error.retry`, `error.tryManual`, `error.skip`
  - [ ] 6.2: Add corresponding French translations to `fr.json`

- [ ] Task 7: Testing (AC: All)
  - [ ] 7.1: Unit test `GmailOnboarding.tsx` — renders explanation, handles connect click, shows progress, shows summary
  - [ ] 7.2: Test error handling — OAuth failure shows error with retry/skip options
  - [ ] 7.3: Test navigation — back to welcome, forward to completion
  - [ ] 7.4: Add all new i18n keys to `tests/setup/vitest.setup.ts` `resources.en.translation`

## Dev Notes

### Dependency on Epic 5

**This story depends on Epic 5 (Gmail Integration) being completed first.** Specifically:

| Dependency        | Epic 5 Story                      | Status        | What It Provides                                    |
| ----------------- | --------------------------------- | ------------- | --------------------------------------------------- |
| Gmail OAuth       | 5.1: Connect Gmail via OAuth      | in-progress   | OAuth flow, token management, IPC handlers          |
| Contact Discovery | 5.2: Discover Contacts from Gmail | ready-for-dev | Email scanning, contact extraction, progress events |

**Implementation Strategy:**

- If Epic 5 is complete: reuse OAuth and discovery infrastructure directly
- If Epic 5 is NOT complete: create the onboarding UI shell with placeholder integration points, wire up later
- The UI/UX flow, routing, and onboarding state management can be built independently

### Existing Infrastructure

| Component            | Path                                          | Purpose                                          |
| -------------------- | --------------------------------------------- | ------------------------------------------------ |
| `useOnboarding` hook | `src/renderer/src/hooks/app/useOnboarding.ts` | From Story 8.1 — manages onboarding state        |
| `OAuthCallback` page | `src/renderer/src/pages/OAuthCallback.tsx`    | Existing OAuth callback handler                  |
| `AppRoutes`          | `src/renderer/src/layout/AppRoutes.tsx`       | Routing — needs `/onboarding/gmail` route added  |
| Gmail IPC channels   | `src/types/ipc.ts`                            | OAuth and discovery IPC channel type definitions |

### Key Architecture Decisions

**Page Layout:**

- Gmail onboarding renders OUTSIDE of `AppLayout` (no sidebar) — same as Welcome page
- Full-screen centered layout with step-by-step wizard feel
- Steps are managed with local component state (not URL-based routing)

**Integration Points:**

- OAuth: `window.kg.invoke('gmail:auth:start')` or similar (depends on Epic 5 implementation)
- Discovery: `window.kg.invoke('gmail:discover')` or similar
- Progress: Either polling or IPC event listeners for real-time updates

**Onboarding Step Tracking:**

- Update `onboarding_step` to `1` when user enters Gmail flow
- Update to `2` when discovery completes (ready for completion screen)
- `onboarding_completed` set to `1` only in Story 8.4

**Naming Conventions (CRITICAL):**

- Backend/Database: `snake_case`
- Frontend: `camelCase`

### Testing Standards

**Unit tests required (>80% coverage):**

- Use Vitest with happy-dom (renderer tests)
- Mock `window.kg.invoke` for all IPC calls (OAuth, discovery, onboarding status)
- Add all new i18n keys to `tests/setup/vitest.setup.ts` `resources.en.translation`
- Test each step transition independently

### Project Structure Notes

- Onboarding pages: `src/renderer/src/pages/onboarding/` (new directory)
- Hooks: `src/renderer/src/hooks/app/useOnboarding.ts` (from Story 8.1)
- Routing: `src/renderer/src/layout/AppRoutes.tsx`
- i18n locales: `src/renderer/src/i18n/locales/{en,fr}.json`

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-08-onboarding-first-run.md#Story 8.2]
- [Source: _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md#FR73]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md#Journey 1: Léa's First Hour]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md#Dual Onboarding Paths]
- [Source: src/renderer/src/pages/OAuthCallback.tsx]
- [Source: src/renderer/src/layout/AppRoutes.tsx]

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (claude-opus-4-6)

### Completion Notes List

- Story depends on Epic 5 Gmail infrastructure but UI can be built independently
- Multi-step wizard within a single page component (local state, not URL routing)
- Reuses OAuth callback infrastructure from Epic 5
- Error handling provides multiple recovery paths (retry, manual, skip)
- Onboarding pages live in new `pages/onboarding/` directory

### File List

- src/renderer/src/pages/onboarding/GmailOnboarding.tsx (new)
- src/renderer/src/AppRoutes.tsx (modified — added /onboarding/gmail route)
- src/renderer/src/i18n/locales/en.json (modified — added onboarding.gmail.\* keys)
- src/renderer/src/i18n/locales/fr.json (modified — added onboarding.gmail.\* keys)
- tests/setup/vitest.setup.ts (modified — added gmail onboarding mock translations)
- tests/unit/pages/GmailOnboarding.test.tsx (new)
