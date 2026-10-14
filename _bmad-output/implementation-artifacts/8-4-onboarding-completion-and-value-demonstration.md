# Story 8.4: Onboarding Completion and Value Demonstration

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a new user,
I want to see immediate value after completing onboarding,
so that I understand why PersonalFlow is useful and feel motivated to continue using it.

## Acceptance Criteria

**AC1: Gmail Completion Stats**

- **Given** I completed Gmail onboarding with contacts imported (Story 8.2)
- **When** I arrive at the completion screen
- **Then** I see a "Getting Started Complete" celebration (confetti animation or checkmark)
- **And** I see key stats: contacts added, companies detected, relationships created
- **And** I see a "Go to Dashboard" button to enter the main app

**AC2: Manual Completion Stats**

- **Given** I completed manual contact onboarding (Story 8.3)
- **When** I arrive at the completion screen
- **Then** I see a success message with count of contacts added
- **And** I see suggestions for next steps: "Add more contacts", "Connect Gmail", "Explore your network"
- **And** I see tips for discovering the app's features

**AC3: Contextual Tips**

- **Given** onboarding is complete
- **When** I enter the main app for the first time
- **Then** I see contextual tip highlights on key features (e.g., "Press Cmd+K to search", "Use the sidebar to navigate")
- **And** tips appear as dismissible tooltip/popover overlays
- **And** tips can be dismissed individually and don't reappear after dismissal

**AC4: Connection Revelation**

- **Given** I have multiple contacts after onboarding (Gmail path)
- **When** any relationships are detected (same company, shared connections)
- **Then** I see a "Connection Revelation" highlight on the completion screen
- **And** it demonstrates the Knowledge Graph's value (e.g., "3 of your contacts work at Acme Corp!")
- **And** the revelation is explained clearly (not a black-box magic moment)

**AC5: Onboarding Marked Complete**

- **Given** I am on the completion screen
- **When** I click "Go to Dashboard" or "Start Exploring"
- **Then** `onboarding_completed` is set to `1` on the User record
- **And** I am navigated to the Dashboard
- **And** the welcome screen never appears again on subsequent launches

## Tasks / Subtasks

- [ ] Task 1: Frontend — Create Completion page (AC: #1, #2)
  - [ ] 1.1: Create `OnboardingComplete.tsx` page in `src/renderer/src/pages/onboarding/`
  - [ ] 1.2: Accept onboarding path context (gmail vs manual) to show appropriate stats
  - [ ] 1.3: Gmail path: show contacts imported, companies detected, relationships count
  - [ ] 1.4: Manual path: show contacts created count, next steps suggestions
  - [ ] 1.5: Add celebration animation (CSS-based confetti or checkmark animation)

- [ ] Task 2: Frontend — Connection Revelation feature (AC: #4)
  - [ ] 2.1: Query Knowledge Graph for shared company relationships among imported contacts
  - [ ] 2.2: Call `window.kg.invoke('search:network-stats')` or equivalent to get relationship data
  - [ ] 2.3: Display revelation card: "X contacts share Y companies" with example
  - [ ] 2.4: Only show revelation if meaningful connections exist (>1 contact at same company)
  - [ ] 2.5: Provide "Explore Network" link to the Network page

- [ ] Task 3: Frontend — Contextual Tips system (AC: #3)
  - [ ] 3.1: Create `useContextualTips` hook in `src/renderer/src/hooks/app/`
  - [ ] 3.2: Define tip definitions: id, target element selector, message, position
  - [ ] 3.3: Store dismissed tip IDs in KG settings via `app.dismissedTips` (JSON array)
  - [ ] 3.4: Create `ContextualTip.tsx` component — dismissible tooltip overlay positioned near target
  - [ ] 3.5: Tips to implement: Cmd+K search, sidebar navigation, contact creation, network graph
  - [ ] 3.6: Tips render on Dashboard after first onboarding completion

- [ ] Task 4: Frontend — Complete onboarding and navigate (AC: #5)
  - [ ] 4.1: "Go to Dashboard" button calls `useOnboarding().completeOnboarding()`
  - [ ] 4.2: This sets `onboarding_completed = 1` via `user:updateOnboarding` IPC
  - [ ] 4.3: Navigate to `/dashboard` after completion
  - [ ] 4.4: Tips system activates on first Dashboard render post-onboarding

- [ ] Task 5: Routing — Add completion route (AC: All)
  - [ ] 5.1: Add `/onboarding/complete` route to `AppRoutes.tsx` — renders WITHOUT AppLayout
  - [ ] 5.2: Guard route — redirect to Dashboard if onboarding already completed
  - [ ] 5.3: Accept query params or state for path context (gmail vs manual)

- [ ] Task 6: i18n — Add translation keys (AC: All)
  - [ ] 6.1: Add `onboarding.complete.*` keys to `en.json`: `title`, `subtitle`, `gmailStats.contacts`, `gmailStats.companies`, `gmailStats.relationships`, `manualStats.contacts`, `nextSteps.addMore`, `nextSteps.connectGmail`, `nextSteps.exploreNetwork`, `revelation.title`, `revelation.sharedCompany`, `goToDashboard`, `startExploring`
  - [ ] 6.2: Add `onboarding.tips.*` keys to `en.json`: `cmdK`, `sidebar`, `createContact`, `networkGraph`, `dismiss`
  - [ ] 6.3: Add corresponding French translations to `fr.json`

- [ ] Task 7: Testing (AC: All)
  - [ ] 7.1: Unit test `OnboardingComplete.tsx` — renders gmail stats, manual stats, celebration
  - [ ] 7.2: Unit test `useContextualTips` — loads/saves dismissed tips, filters shown tips
  - [ ] 7.3: Unit test `ContextualTip.tsx` — renders, dismisses, doesn't reappear
  - [ ] 7.4: Test connection revelation — shows when connections exist, hides when none
  - [ ] 7.5: Test onboarding completion — calls `user:updateOnboarding`, navigates to dashboard
  - [ ] 7.6: Add all new i18n keys to `tests/setup/vitest.setup.ts` `resources.en.translation`

## Dev Notes

### Existing Infrastructure

| Component            | Path                                          | Purpose                                                                 |
| -------------------- | --------------------------------------------- | ----------------------------------------------------------------------- |
| `useOnboarding` hook | `src/renderer/src/hooks/app/useOnboarding.ts` | From Story 8.1 — `completeOnboarding()` sets `onboarding_completed = 1` |
| `useSettings` hook   | `src/renderer/src/hooks/app/useSettings.ts`   | For persisting dismissed tips via `app.dismissedTips` setting           |
| `SettingsService`    | `src/services/kg/SettingsService.ts`          | Backend settings CRUD for tips persistence                              |
| Network search       | `src/services/kg/SearchService.ts`            | Relationship/network queries for connection revelation                  |
| Dashboard            | `src/renderer/src/pages/Dashboard.tsx`        | Target page after onboarding — tips render here                         |
| `AppRoutes`          | `src/renderer/src/layout/AppRoutes.tsx`       | Routing — needs `/onboarding/complete` route                            |

### Key Architecture Decisions

**Page Layout:**

- Completion screen renders OUTSIDE of `AppLayout` (no sidebar) — same as all onboarding pages
- Full-screen centered layout with celebration/success feel
- After clicking "Go to Dashboard", user enters AppLayout for the first time

**Completion Screen Variants:**

- Gmail path: focus on import stats (contacts, companies, relationships), connection revelation
- Manual path: focus on next steps and feature discovery, encourage Gmail connection
- Determine variant from URL query param (`?path=gmail` or `?path=manual`) or onboarding state

**Contextual Tips System:**

- Tips are stored as dismissed IDs in KG Settings (`app.dismissedTips` = JSON stringified array)
- Tips only appear ONCE after onboarding completion
- Each tip has: `id`, `message`, `targetSelector` (CSS selector for positioning)
- Tips are positioned relative to their target element using a portal/overlay
- Tips render on the Dashboard page only (not on every page)

**Connection Revelation:**

- Query entity statistics after Gmail import: `entity:get` with type `Company`, filter for companies linked to multiple contacts
- Simple query: find companies with >1 `works_at` relation
- Show top revelation only (most shared company) to keep it focused
- If no shared connections, skip revelation entirely

**Naming Conventions (CRITICAL):**

- Backend/Database: `snake_case` (`onboarding_completed`, `dismissed_tips`)
- Frontend: `camelCase` (`onboardingCompleted`, `dismissedTips`)
- Settings key: `app.dismissedTips` (stored as string in KG)

### Testing Standards

**Unit tests required (>80% coverage):**

- Use Vitest with happy-dom (renderer tests)
- Mock `window.kg.invoke` for IPC calls (user, settings, search)
- Add all new i18n keys to `tests/setup/vitest.setup.ts` `resources.en.translation`
- Test contextual tips dismiss/persistence independently

### Project Structure Notes

- Onboarding pages: `src/renderer/src/pages/onboarding/` (shared with Stories 8.2, 8.3)
- New hooks: `src/renderer/src/hooks/app/useContextualTips.ts`
- New components: `src/renderer/src/components/onboarding/ContextualTip.tsx`
- Settings hooks: `src/renderer/src/hooks/app/useSettings.ts` (existing)
- Routing: `src/renderer/src/layout/AppRoutes.tsx`
- i18n locales: `src/renderer/src/i18n/locales/{en,fr}.json`

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-08-onboarding-first-run.md#Story 8.4]
- [Source: _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md#FR73]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md#Journey 1: Léa's First Hour]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md#Empty States]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md#Emotional Design Map]
- [Source: src/renderer/src/hooks/app/useSettings.ts]
- [Source: src/services/kg/SettingsService.ts]
- [Source: src/renderer/src/pages/Dashboard.tsx]

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (claude-opus-4-6)

### Completion Notes List

- Story implements three distinct features: completion stats, connection revelation, contextual tips
- Contextual tips persist via KG Settings (not localStorage) for cross-session consistency
- Connection revelation queries Knowledge Graph for shared company relationships
- Completion screen variant (gmail vs manual) determined by path context
- Onboarding marked complete ONLY when user clicks CTA on this screen

### File List

- src/renderer/src/pages/onboarding/OnboardingComplete.tsx (new)
- src/renderer/src/hooks/app/useContextualTips.ts (new)
- src/renderer/src/components/onboarding/ContextualTip.tsx (new)
- src/renderer/src/AppRoutes.tsx (modified — added /onboarding/complete route)
- src/renderer/src/i18n/locales/en.json (modified — added onboarding.complete._ and onboarding.tips._ keys)
- src/renderer/src/i18n/locales/fr.json (modified — added onboarding.complete._ and onboarding.tips._ keys)
- tests/setup/vitest.setup.ts (modified — added completion/tips mock translations)
- tests/unit/pages/OnboardingComplete.test.tsx (new)
- tests/unit/hooks/useContextualTips.test.ts (new)
- tests/unit/components/onboarding/ContextualTip.test.tsx (new)
