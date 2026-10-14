# Story 8.5: LinkedIn Chrome Extension Onboarding Flow

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Dependencies

**Hard blockers — must be implemented before this story:**

- **Story 8.1** (First-Run Welcome and Path Selection) — provides `Welcome.tsx`, `useOnboarding` hook, onboarding routing, and `user:getOnboarding`/`user:updateOnboarding` IPC handlers
- **Story 8.4** (Onboarding Completion and Value Demonstration) — provides `OnboardingComplete.tsx` completion screen that this story extends with a LinkedIn variant

**Scope note:** The original Epic 8 definition specifies two onboarding paths (Gmail, Manual Contact). This story adds a third path (LinkedIn Chrome Extension) beyond the original epic scope, leveraging the existing Chrome extension infrastructure built separately.

## Story

As a new user,
I want a guided flow to install and connect the PersonalFLOW LinkedIn Chrome extension during onboarding,
so that I can capture LinkedIn profiles directly into my Knowledge Graph as I browse.

## Acceptance Criteria

**AC1: LinkedIn Extension Path on Welcome Screen**

- **Given** I launch the app for the first time
- **When** I see the welcome screen (Story 8.1)
- **Then** I see a third onboarding path: "Connect LinkedIn Extension" alongside Gmail and Manual Contact
- **And** the card has a LinkedIn-branded icon and brief description of what the extension does
- **And** the description explains: "Capture LinkedIn profiles as you browse with our Chrome extension"
- **And** a note clarifies compatibility with Chrome and Chromium-based browsers (Edge, Brave, Arc)

**AC2: Extension Installation Guide**

- **Given** I selected "Connect LinkedIn Extension" on the welcome screen
- **When** the LinkedIn extension onboarding flow starts
- **Then** I see a step-by-step guide explaining what the extension provides
- **And** I see a visual showing the extension capturing a LinkedIn profile
- **And** I see an "Install Extension" button that opens the Chrome Web Store page via `system:openExternal`
- **And** I see an "I already have it installed" link to skip to connection step
- **And** I see a "Skip for now" link to skip onboarding entirely (sets `onboarding_completed = 1`)

**AC3: Extension Connection Verification**

- **Given** I am in the LinkedIn extension onboarding flow (step 2)
- **When** the extension is installed (or I click "I already have it installed")
- **Then** the app ensures the local HTTP API server is running (started on-demand if needed)
- **And** the app waits for the Chrome extension to send a handshake request to `/api/linkedin/health`
- **And** I see a "Waiting for extension..." status with a spinner (`aria-live="polite"`)
- **And** when the extension's health request is detected, I see a success indicator ("Extension connected!")
- **And** if no extension request is detected within 30 seconds, I see a troubleshooting tip and a "Retry" button

**AC4: First Profile Capture Guidance**

- **Given** the Chrome extension connection is confirmed
- **When** the connection step completes
- **Then** I see guidance to visit LinkedIn and capture my first profile
- **And** I see an "Open LinkedIn" button that opens linkedin.com via `system:openExternal`
- **And** I see a brief tutorial: "Visit a profile page and click the PersonalFLOW icon to capture it"
- **And** the app listens for the first contact import via IPC event `linkedin:contact-imported`

**AC5: First Import Success**

- **Given** I captured my first LinkedIn profile via the extension
- **When** the contact is created and the `linkedin:contact-imported` IPC event fires
- **Then** I see a success celebration: "Your first LinkedIn contact has been added!"
- **And** I see the imported contact details (name, company, title)
- **And** I see a "Continue to App" button that navigates to the completion screen (Story 8.4) with `?path=linkedin`
- **And** the onboarding path context is set to "linkedin" for the completion screen

**AC6: Skip or Switch Path**

- **Given** I am at any step of the LinkedIn extension onboarding
- **When** I decide to try a different path
- **Then** I see a "Try a different method" link that returns to the welcome screen
- **And** I see a "Skip for now" link that skips onboarding entirely and enters the main app
- **And** no onboarding progress is lost when switching paths

**AC7: Extension Already Connected**

- **Given** I previously installed the extension and PersonalFLOW's HTTP server is running
- **When** I select the LinkedIn extension onboarding path
- **Then** the connection verification step detects the existing connection automatically
- **And** I go directly to the first profile capture guidance (AC4)

**AC8: Offline / No Internet Behavior**

- **Given** I am offline (no internet connection)
- **When** I select the LinkedIn extension onboarding path
- **Then** I see a message explaining that internet is needed to install the extension and browse LinkedIn
- **And** I am offered to "Try a different method" or "Skip for now"

## Tasks / Subtasks

- [x] Task 1: Backend — Start HTTP API server at app launch (AC: #3, #7)
  - [x] 1.1: In `src/main/index.ts`, call `startOAuthCallbackServer(mainWindow)` during app initialization, AFTER `setLinkedinServices()` call (around line 253+)
  - [x] 1.2: The server must start after services are initialized so `getLinkedinServices()` works for `/api/linkedin/` routes
  - [x] 1.3: Store the returned port number for later use (already in `assignedPort` via `oauthCallbackServer.ts`)
  - [x] 1.4: Add a new IPC handler `linkedin:getApiPort` in `linkedinHandlers.ts` that calls `getOAuthCallbackPort()` and returns the port number — the renderer needs this to know which port the extension is connecting on
  - [x] 1.5: Handle idempotency: `startOAuthCallbackServer` already returns early if already running (line 65-70 of `oauthCallbackServer.ts`), so safe to call at startup even if Gmail flow triggers it later

- [x] Task 2: Backend — Add import notification IPC event (AC: #4, #5)
  - [x] 2.1: In `src/electron/oauthCallbackServer.ts`, after a successful `/api/linkedin/contact` response, emit IPC event to renderer: `mainWindow.webContents.send('linkedin:contact-imported', { contact, was_merged, is_new })`
  - [x] 2.2: The `mainWindow` reference is already available in the `oauthCallbackServer.ts` module scope (set by `startOAuthCallbackServer`)
  - [x] 2.3: Add the event emission inside the `.then((result) => { ... })` block in `oauthCallbackServer.ts` where it calls `routeLinkedinApi` for the `/api/linkedin/contact` route (around lines 387-398)
  - [x] 2.4: Only emit for successful imports (status 200)

- [x] Task 3: Frontend — Update Welcome page with LinkedIn path (AC: #1)
  - [x] 3.1: In `src/renderer/src/pages/Welcome.tsx` (created by Story 8.1), add third path card: "Connect LinkedIn Extension" with Lucide `Linkedin` icon
  - [x] 3.2: Add description text: browser extension for capturing LinkedIn profiles
  - [x] 3.3: Add small note about Chrome/Chromium browser compatibility
  - [x] 3.4: Add route navigation to `/onboarding/linkedin` on card click
  - [x] 3.5: Update layout from 2-column to 3-column grid (desktop), stack vertically on narrow viewports
  - [x] 3.6: Card order: Gmail (most automated) -> LinkedIn Extension (semi-automated) -> Manual (basic)

- [x] Task 4: Frontend — Create LinkedIn Onboarding page component (AC: #2, #3, #4, #5, #6, #8)
  - [x] 4.1: Create `LinkedInOnboarding.tsx` page in `src/renderer/src/pages/onboarding/`
  - [x] 4.2: Implement as multi-step flow with internal state (step 1: install, step 2: connect, step 3: capture)
  - [x] 4.3: Step 1 (Install): Extension value proposition, sideloading instructions with "Open Extension Folder" CTA, "I already have it installed" link, "Skip for now" link
  - [x] 4.4: Step 2 (Connect): Poll via `useLinkedInExtensionStatus` hook (IPC-based health check), spinner with `aria-live="polite"`, success/retry states
  - [x] 4.5: Step 3 (Capture): "Open LinkedIn" CTA (calls `system:openExternal`), listen for `linkedin:contact-imported` via `useLinkedInFirstImport` hook, success celebration with contact details
  - [x] 4.6: Add progress indicator showing current step (1/3, 2/3, 3/3) with `aria-current="step"` on active step
  - [x] 4.7: "Try a different method" link at bottom navigates to `/welcome`
  - [x] 4.8: "Skip for now" link calls `useOnboarding().completeOnboarding()` and navigates to `/dashboard`
  - [x] 4.9: Offline detection: if `!navigator.onLine`, show offline message with "Try different method" / "Skip" options
  - [x] 4.10: Renders OUTSIDE `AppLayout` (full-screen centered, no sidebar) — same as all onboarding pages
  - [x] 4.11: Uses sideloading flow (open extension folder + chrome://extensions load unpacked) instead of Chrome Web Store (extension not yet published)

- [x] Task 5: Frontend — Create `useLinkedInExtensionStatus` hook (AC: #3, #7)
  - [x] 5.1: Create hook in `src/renderer/src/hooks/app/useLinkedInExtensionStatus.ts`
  - [x] 5.2: On `startPolling()`: call `window.kg.invoke('linkedin:getApiPort')` to get the active port
  - [x] 5.3: Poll via IPC `linkedin:healthCheck` every 2 seconds (not direct fetch — sandboxed renderer cannot reach 127.0.0.1)
  - [x] 5.4: Treat a successful health response as "server ready" and advance to capture step
  - [x] 5.5: Expose `isServerReady`, `isPolling`, `error`, `port`, `startPolling()`, `stopPolling()`
  - [x] 5.6: Auto-stop on successful response or after 30-second timeout
  - [x] 5.7: Cleanup on unmount (clear interval)
  - [x] 5.8: NOTE: This is distinct from `useIntegrationStatus` hook which checks KG Integration entities and OAuth tokens. This hook checks the HTTP server availability for Chrome extension communication.

- [x] Task 6: Frontend — Create `useLinkedInFirstImport` hook (AC: #5)
  - [x] 6.1: Create hook in `src/renderer/src/hooks/app/useLinkedInFirstImport.ts`
  - [x] 6.2: Register IPC listener for `linkedin:contact-imported` event using `window.kg.on('linkedin:contact-imported', callback)`
  - [x] 6.3: When event fires, store the imported contact data (name, company, title)
  - [x] 6.4: Expose `firstContact: { name, company, title } | null`, `isWaiting: boolean`, `hasImported: boolean`
  - [x] 6.5: Cleanup listener on unmount
  - [x] 6.6: `linkedin:contact-imported` added to `VALID_EVENT_CHANNELS` in `src/main/preload.ts` (line 88) — enables `window.kg.on()` / `window.kg.off()` for this channel

- [x] Task 7: Routing — Add LinkedIn onboarding route (AC: All)
  - [x] 7.1: Add `/onboarding/linkedin` route to `src/renderer/src/layout/AppRoutes.tsx` — renders WITHOUT AppLayout
  - [x] 7.2: Guard route — redirect to Dashboard if onboarding already completed
  - [x] 7.3: Ensure back navigation returns to `/welcome`

- [x] Task 8: Frontend — Update Completion screen for LinkedIn path (AC: #5)
  - [x] 8.1: In `src/renderer/src/pages/onboarding/OnboardingComplete.tsx` (created by Story 8.4), add handling for `?path=linkedin` query param
  - [x] 8.2: LinkedIn completion stats: contacts captured via extension, companies detected from LinkedIn data
  - [x] 8.3: Show "LinkedIn Extension Active" status and encourage continued use
  - [x] 8.4: Suggest next steps: "Keep browsing LinkedIn to grow your network", "Try Gmail import too"

- [x] Task 9: i18n — Add translation keys (AC: All)
  - [x] 9.1: Add keys under `onboarding.linkedin.*` namespace to `src/renderer/src/i18n/locales/en.json` (all keys present including sideloading-specific keys)
  - [x] 9.2: Add corresponding French translations to `fr.json`

- [x] Task 10: Testing (AC: All)
  - [x] 10.1: Unit test `LinkedInOnboarding.tsx` — 32 tests covering all three steps, navigation, skip/switch, offline detection
  - [x] 10.2: Unit test `useLinkedInExtensionStatus` — 14 tests covering polling, health check, timeout, cleanup
  - [x] 10.3: Unit test `useLinkedInFirstImport` — 13 tests covering IPC listener, import event, contact data, cleanup
  - [x] 10.4: Test Welcome page update — 18 tests covering all three path cards including LinkedIn
  - [x] 10.5: Test completion screen LinkedIn variant — 5 tests for LinkedIn-specific stats and next steps
  - [x] 10.6: Test routing — LinkedIn route renders correctly, guards redirect completed users
  - [x] 10.7: Test offline behavior — shows offline message when `navigator.onLine === false`
  - [x] 10.8: Test backend — `linkedin:getApiPort`, `linkedin:healthCheck`, `linkedin:getExtensionPath`, `linkedin:openExtensionFolder` handler tests
  - [x] 10.9: All i18n keys present in test setup

## Dev Notes

### Existing Infrastructure

| Component                  | Path                                                           | Purpose                                                                                                                                                  |
| -------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| LinkedIn API Server        | `src/electron/linkedinApiServer.ts`                            | HTTP API for Chrome extension — `GET /api/linkedin/health`, `POST /api/linkedin/contact`, `POST /api/linkedin/contacts/batch`, `GET /api/linkedin/check` |
| OAuth Callback Server      | `src/electron/oauthCallbackServer.ts`                          | HTTP server that mounts LinkedIn API routes. Uses ports 8080/8081/8082. Has `mainWindow` reference.                                                      |
| LinkedIn Deep Link Handler | `src/electron/linkedinDeepLinkHandler.ts`                      | Handles `com.personalflow.app://linkedin/import?data=<base64>` deep links                                                                                |
| LinkedIn IPC Handlers      | `src/electron/handlers/migrated/linkedinHandlers.ts`           | `linkedin:getStatus` (checks KG Integration entity + OAuth tokens), `linkedin:startOAuth`, etc.                                                          |
| LinkedIn Connector         | `src/services/kg/integrations/connectors/LinkedInConnector.ts` | Data connector interface wrapping LinkedInService                                                                                                        |
| LinkedIn Service           | `src/services/kg/integrations/LinkedInService.ts`              | Core LinkedIn integration service                                                                                                                        |
| LinkedIn Parser            | `src/services/kg/parsers/LinkedInParser.ts`                    | Parses LinkedIn profile data                                                                                                                             |
| System Handlers            | `src/electron/handlers/migrated/systemHandlers.ts`             | `system:openExternal` IPC handler — wraps `shell.openExternal(url)` for opening Chrome Web Store, LinkedIn                                               |
| useIntegrationStatus       | `src/renderer/src/hooks/app/useIntegrationStatus.ts`           | Existing hook with `linkedinStatus` — checks KG Integration entity (NOT the same as extension HTTP connection)                                           |
| Service Initialization     | `src/main/index.ts`                                            | `setLinkedinServices()` call at line ~253 wires `createContact` and `searchByLinkedinUrl` into the HTTP server                                           |

**Story 8.1 provides (not yet implemented):**
| Component | Path | Purpose |
|-----------|------|---------|
| Welcome Page | `src/renderer/src/pages/Welcome.tsx` | Welcome screen with onboarding path cards |
| useOnboarding Hook | `src/renderer/src/hooks/app/useOnboarding.ts` | `isCompleted`, `currentStep`, `completeOnboarding()`, `updateStep()` |
| Onboarding Routes | `src/renderer/src/layout/AppRoutes.tsx` | `/welcome`, `/onboarding/gmail`, `/onboarding/manual` |
| User IPC Handlers | `src/electron/handlers/migrated/userHandlers.ts` | `user:getOnboarding`, `user:updateOnboarding` |

**Story 8.4 provides (not yet implemented):**
| Component | Path | Purpose |
|-----------|------|---------|
| OnboardingComplete | `src/renderer/src/pages/onboarding/OnboardingComplete.tsx` | Completion screen with `?path=gmail\|manual` variants |
| useContextualTips | `src/renderer/src/hooks/app/useContextualTips.ts` | Post-onboarding tip system |

### Key Architecture Decisions

**HTTP API Server Lifecycle (CRITICAL):**

- The LinkedIn API server is NOT a standalone server — it's route middleware mounted inside `oauthCallbackServer.ts`
- Currently, the server is ONLY started when Gmail OAuth is triggered (`gmailHandlers.ts` line 126)
- **This story requires starting the server at app launch** so the Chrome extension can connect during onboarding without requiring Gmail setup first
- The `startOAuthCallbackServer()` function is idempotent — safe to call at startup (returns early if already running)
- Initialization order: services init -> `setLinkedinServices()` -> `startOAuthCallbackServer(mainWindow)` -> server listens on 127.0.0.1:8080

**Port Discovery:**

- The server tries ports 8080, 8081, 8082 in sequence (`OAUTH_PORTS` array in `oauthCallbackServer.ts`)
- `getOAuthCallbackPort()` returns the assigned port (or 0 if not running)
- A new `linkedin:getApiPort` IPC handler exposes this to the renderer
- The Chrome extension is expected to try the same port sequence for discovery (this is the extension's responsibility, not this story's)

**Extension Connection Detection:**

- `linkedin:getStatus` IPC handler checks whether a KG `Integration` entity exists with `provider: 'linkedin'` and validates OAuth tokens — this is for the LinkedIn **API** integration, NOT the Chrome extension
- The HTTP health endpoint (`GET /api/linkedin/health`) confirms the server is listening and returns `{ status: 'ok', version }` — this confirms PersonalFLOW is ready to receive contacts
- For onboarding purposes, "extension connected" means: (1) the HTTP server is running, (2) it responds to health checks. The actual proof of extension functionality is the first successful contact import.
- Simplify the flow: once health responds OK, advance to "Capture" step. The first import confirms everything works end-to-end.

**First Import Notification (NEW — must be added):**

- `linkedinApiServer.ts` `handleContactImport()` creates contacts but does NOT notify the renderer
- Add `mainWindow.webContents.send('linkedin:contact-imported', data)` in `oauthCallbackServer.ts` after successful import response
- The `mainWindow` reference is already in module scope of `oauthCallbackServer.ts`
- Preload API must expose this channel for renderer listening — check `src/main/preload.ts` or `src/preload/security.ts`

**Onboarding Page Layout:**

- Renders OUTSIDE of `AppLayout` (no sidebar) — same as all onboarding pages
- Multi-step flow within a single page component (not multiple routes per step)
- Uses internal state for step tracking, NOT URL params (keeps routing simple)
- Full-screen centered layout consistent with Welcome, Gmail, and Manual onboarding pages

**Opening External URLs:**

- Use `window.kg.invoke('system:openExternal', { url })` for Chrome Web Store and LinkedIn links
- The `system:openExternal` handler is registered in `src/electron/handlers/migrated/systemHandlers.ts` line 18
- Rate limited to 20 per minute (sufficient for onboarding)

**Naming Conventions (CRITICAL):**

- Backend/Database: `snake_case` (`linkedin_url`, `profile_photo_url`, `first_name`)
- Frontend: `camelCase` (`linkedinUrl`, `profilePhotoUrl`, `firstName`)
- API server routes: REST conventions (`/api/linkedin/health`, `/api/linkedin/contact`)
- i18n keys: dot-notation under `onboarding.linkedin.*` namespace (consistent with Story 8.1's `onboarding.*`)

### Previous Story Intelligence

**From Story 8.1 (Welcome & Path Selection):**

- Welcome page renders OUTSIDE `AppLayout` (full-screen centered)
- Onboarding status stored on User record (`onboarding_completed`, `onboarding_step`)
- Routes: `/welcome`, `/onboarding/gmail`, `/onboarding/manual`
- `useOnboarding` hook manages state via `user:getOnboarding` / `user:updateOnboarding` IPC
- i18n keys under `onboarding.*` namespace

**From Story 8.4 (Completion & Value Demo):**

- Completion screen at `/onboarding/complete` with `?path=gmail|manual` query param
- Shows path-specific stats (contacts, companies, relationships)
- Connection Revelation feature for Gmail imports
- Contextual tips system for post-onboarding Dashboard
- Variant determined from URL query param (`?path=gmail` or `?path=manual`)

**From LinkedIn Chrome Extension Commits:**

- Extension API server is fully functional with Zod validation
- Contact data schema: `first_name`, `last_name`, `email`, `emails`, `phone`, `phones`, `job_title`, `company`, `linkedin_url`, `location`, `profile_photo_url`, `company_logo_url`
- Import response includes: `contact`, `was_merged`, `duplicates_found`, `is_new`
- Deep link handler supports `com.personalflow.app://linkedin/import?data=<base64>`
- Rate limiting is configured on LinkedIn IPC handlers

### Files Modified by This Story

**Existing files that need changes:**
| File | Change |
|------|--------|
| `src/main/index.ts` | Add `startOAuthCallbackServer(mainWindow)` call after `setLinkedinServices()` |
| `src/electron/oauthCallbackServer.ts` | Add `mainWindow.webContents.send('linkedin:contact-imported', ...)` after successful import |
| `src/electron/handlers/migrated/linkedinHandlers.ts` | Add `linkedin:getApiPort` IPC handler |
| `src/renderer/src/pages/Welcome.tsx` | Add third path card for LinkedIn extension (Story 8.1 creates this file) |
| `src/renderer/src/pages/onboarding/OnboardingComplete.tsx` | Add `?path=linkedin` variant (Story 8.4 creates this file) |
| `src/renderer/src/layout/AppRoutes.tsx` | Add `/onboarding/linkedin` route |
| `src/renderer/src/i18n/locales/en.json` | Add `onboarding.linkedin.*` keys |
| `src/renderer/src/i18n/locales/fr.json` | Add `onboarding.linkedin.*` keys |
| `src/main/preload.ts` or `src/preload/security.ts` | Expose `linkedin:contact-imported` IPC channel for renderer listening (if not already exposed) |
| `tests/setup/vitest.setup.ts` | Add all new i18n keys to `resources.en.translation` |

**New files to create:**
| File | Purpose |
|------|---------|
| `src/renderer/src/pages/onboarding/LinkedInOnboarding.tsx` | Multi-step LinkedIn extension onboarding page |
| `src/renderer/src/hooks/app/useLinkedInExtensionStatus.ts` | Polls HTTP health endpoint for server readiness |
| `src/renderer/src/hooks/app/useLinkedInFirstImport.ts` | Listens for `linkedin:contact-imported` IPC event |

### Testing Standards

**Unit tests required (>80% coverage):**

- Use Vitest with happy-dom (renderer tests)
- Mock `window.kg.invoke` for IPC calls (`system:openExternal`, `linkedin:getApiPort`)
- Mock `fetch` for health endpoint polling
- Mock IPC event listeners for `linkedin:contact-imported`
- Mock `navigator.onLine` for offline tests
- Add all new i18n keys to `tests/setup/vitest.setup.ts` `resources.en.translation`
- Use `role` and `aria-*` queries for component tests (custom components may not forward `data-testid`)
- Test each onboarding step independently and as a flow

### Accessibility Requirements

- All steps must be keyboard-navigable (Tab through install/connect/capture CTAs)
- Progress indicator must have `aria-current="step"` on active step and `aria-label` describing progress
- Spinner during connection polling must have `aria-live="polite"` region for status announcements
- Success/error states must be announced to screen readers via live regions
- "Try a different method" and "Skip for now" links must be accessible via keyboard
- All buttons must have descriptive `aria-label` if icon-only
- Browser compatibility note must be visible (not just a tooltip)

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-08-onboarding-first-run.md#Epic 8] — Original epic definition (2 paths, extended to 3)
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md#Journey 1: Léa's First Hour]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md#Dual Onboarding Paths]
- [Source: src/electron/linkedinApiServer.ts] — LinkedIn API server: health (line 117), contact import (line 124), batch import (line 205)
- [Source: src/electron/oauthCallbackServer.ts] — HTTP server: port selection (line 48), server creation (line 73), LinkedIn route mounting (line 77), `mainWindow` ref (line 19), `getOAuthCallbackPort` (line 187)
- [Source: src/electron/linkedinDeepLinkHandler.ts] — Deep link parsing for extension imports
- [Source: src/electron/handlers/migrated/linkedinHandlers.ts] — `linkedin:getStatus` (line 16) checks KG Integration entity, not extension
- [Source: src/electron/handlers/migrated/systemHandlers.ts] — `system:openExternal` (line 18) for opening URLs
- [Source: src/main/index.ts] — `setLinkedinServices()` call (line 253), main initialization flow
- [Source: src/renderer/src/hooks/app/useIntegrationStatus.ts] — Existing hook with `linkedinStatus` (KG entity check, not HTTP connection)
- [Source: _bmad-output/implementation-artifacts/8-1-first-run-welcome-and-path-selection.md] — Welcome page, useOnboarding, routing
- [Source: _bmad-output/implementation-artifacts/8-4-onboarding-completion-and-value-demonstration.md] — Completion screen, contextual tips

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (claude-opus-4-6)

### Debug Log References

### Completion Notes List

- Story adds a third onboarding path (LinkedIn Chrome Extension) to Epic 8's existing Gmail and Manual paths
- Requires starting the OAuth callback HTTP server at app launch (currently only starts during Gmail OAuth)
- New `linkedin:getApiPort` IPC handler exposes the server port to the renderer
- New `linkedin:contact-imported` IPC event from `oauthCallbackServer.ts` notifies renderer of imports in real-time
- Multi-step onboarding flow: Install -> Connect (health poll) -> Capture first profile
- Updates Welcome page (Story 8.1) and Completion screen (Story 8.4) for LinkedIn variant
- Hard dependency on Stories 8.1 and 8.4 being implemented first
- Extension connection = HTTP server ready + first import confirms end-to-end
- All external URLs opened via `system:openExternal` IPC handler
- Offline detection prevents confusing error states
- Browser compatibility note (Chrome, Edge, Brave, Arc) on Welcome card

### Change Log

- 2026-03-06: All 10 tasks verified complete. 133 story-specific tests passing across 6 test files. Status → review.
- 2026-03-06: Code review (adversarial) — 2 HIGH, 4 MEDIUM, 2 LOW issues found. All HIGH and MEDIUM issues fixed:
  - H1: Hardcoded English error in `useLinkedInExtensionStatus` → now returns i18n key, component resolves via `t()`
  - H2: Batch import missing `onContactImported` callback → added to batch route in `linkedinApiServer.ts`
  - M1: Race condition in double-click `startPolling` → added `isStartingRef` guard
  - M2: Progress indicator lacked semantic list markup → changed to `<nav>/<ol>/<li>` structure
  - M4: `handleContinue` called `completeOnboarding()` prematurely causing route guard race → removed (completion page handles it)
  - L1: Duplicate `aria-live` text on connect step → removed redundant `<p>`, wrapped in single live region
  - 152 tests passing across 7 test files. Status → done.

### File List

**Modified files:**
| File | Change |
|------|--------|
| `src/main/index.ts` | Added `startOAuthCallbackServer(mainWindow)` call after `setLinkedinServices()` |
| `src/electron/oauthCallbackServer.ts` | Added `onContactImported` callback emitting `linkedin:contact-imported` IPC event to renderer |
| `src/electron/handlers/migrated/linkedinHandlers.ts` | Added `linkedin:getApiPort`, `linkedin:healthCheck`, `linkedin:getExtensionPath`, `linkedin:openExtensionFolder` handlers (12 total) |
| `src/main/preload.ts` | Added `linkedin:contact-imported` to `VALID_EVENT_CHANNELS` for renderer event listening |
| `src/renderer/src/pages/Welcome.tsx` | Added third path card for LinkedIn Extension with Lucide `Linkedin` icon and compatibility note |
| `src/renderer/src/pages/onboarding/OnboardingComplete.tsx` | Added `LinkedInStats`, `LinkedInNextStepsCard` components for `?path=linkedin` variant |
| `src/renderer/src/layout/AppRoutes.tsx` | Added `/onboarding/linkedin` route with onboarding guard |
| `src/renderer/src/i18n/locales/en.json` | Added all `onboarding.linkedin.*` and `onboarding.complete.linkedin*` translation keys |
| `src/renderer/src/i18n/locales/fr.json` | Added corresponding French translations |
| `tests/unit/handlers/linkedinHandlers.test.ts` | Added tests for `getApiPort`, `healthCheck`, `getExtensionPath`, `openExtensionFolder` handlers |
| `tests/unit/pages/OnboardingComplete.test.tsx` | Added LinkedIn completion variant test suite (5 tests) |
| `tests/unit/pages/Welcome.test.tsx` | LinkedIn path card tests already present |

**New files:**
| File | Purpose |
|------|---------|
| `src/renderer/src/pages/onboarding/LinkedInOnboarding.tsx` | Multi-step LinkedIn extension onboarding page (install → connect → capture) |
| `src/renderer/src/hooks/app/useLinkedInExtensionStatus.ts` | Polls IPC `linkedin:healthCheck` for server readiness |
| `src/renderer/src/hooks/app/useLinkedInFirstImport.ts` | Listens for `linkedin:contact-imported` IPC event |
| `tests/unit/pages/onboarding/LinkedInOnboarding.test.tsx` | 32 tests for LinkedInOnboarding wizard |
| `tests/unit/hooks/useLinkedInExtensionStatus.test.ts` | 14 tests for extension status hook |
| `tests/unit/hooks/useLinkedInFirstImport.test.ts` | 13 tests for first import hook |
