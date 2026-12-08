---
epicNumber: 89
title: 'Only the sources this release supports'
status: 'validated'
program: 'contact-focused-release'
programFile: './program-contact-focused-release.md'
dependencies: []
sourceFile: '_bmad-output/planning-artifacts/epics/program-contact-focused-release.md (pre-shard, 2026-12-07)'
shardedAt: '2026-12-07'
---

## Epic 89: Only the sources this release supports

Users see no Gmail, LinkedIn extension, calendar or Outlook anywhere and get no error or dead offer from them. Everything those sources imported stays in the graph and stays editable, and "Last contacted" reflects only what the user or an assistant recorded.

**Covers:** FR-L7, FR-L8, FR-L9, FR-L10, FR-L11, FR-L23 (hidden-source text), FR-L29; NFR-CF5 (part), NFR-CF8; AD-31, AD-7, AD-13; UX-DR56, UX-DR69. File paths below come from addendum §A, checked against `origin/dev` on 2026-12-07.

### Story 89.1: The hidden sources never start

As a PersonalFLOW user,
I want Gmail, the LinkedIn extension, calendar and Outlook to never run,
So that nothing works behind my back on a source this release does not offer.

**Acceptance Criteria:**

**Given** a build-time list `HIDDEN_SOURCES` (gmail, linkedin, calendar, outlook) in `src/shared/`, with no user setting (FR-L7, FR-L8)
**When** the app starts
**Then** the composition root skips `onLoad` for those plugins (`integration-services.ts`), so no scheduler, OAuth callback route or startup backfill runs for them
**And** the core handler groups `linkedinTabHandlers` and `emailTagWorkflowHandlers` are not registered (`registerHandlerGroups.ts`)
**And** `loadExternalConnectors()` (`connectorInit.ts`) and `maybeRunDeepGmailScan` skip them

**Given** `plugin.gmail.enabled=true` is stored
**When** the app starts
**Then** Gmail still does not load, because `PluginRegistry` cannot override the list

**Given** contacts, relations, notes and interactions imported earlier from a hidden source
**When** the user opens and edits them
**Then** they show and save normally, and nothing is deleted (FR-L10)

**Given** the CI boot test with the list active
**When** it enumerates registered IPC channels
**Then** no `gmail:*`, `linkedin*`, calendar or Outlook channel family is registered
**And** the composition-root gate test passes (AD-7)

**Given** the AD-25 consent backfill
**When** it runs
**Then** it does not mark a hidden source as connected

### Story 89.2: No screen offers a hidden source

As a user,
I want no screen, menu or prompt to mention Gmail, the LinkedIn extension, calendar or Outlook,
So that I never meet a dead offer or an error.

**Acceptance Criteria:**

**Given** the renderer reads `HIDDEN_SOURCES` through a new typed IPC channel (allowlist, preload and contract snapshot in one change)
**When** Settings → Integrations renders
**Then** the Gmail, LinkedIn, calendar and Outlook cards and their dialogs (`integrationServices.ts`, `IntegrationsPanel`, `GmailScan/*`, `GmailDisconnect/*`, `IntegrationConsent*`) are not shown
**And** Apple Contacts stays (darwin only)

**Given** `App.tsx`, `useGmailOAuthCompleted`, the `OAuthCallback` route, the `gmail_scan` activity type and the contact page's LinkedIn profile tab
**When** the app runs
**Then** none of them mounts or is reachable

**Given** today's welcome screen
**When** it renders
**Then** the Gmail and LinkedIn cards are gone, and `/onboarding/gmail` and `/onboarding/linkedin` redirect to `/welcome` (a bridge until Epic 93 rewrites onboarding)

**Given** any hidden code path
**When** this story lands
**Then** it stays in the tree, unreachable rather than removed (FR-L7)
**And** no new string names a hidden source (UX-DR69)

### Story 89.3: The Suggestions view no longer scans a mailbox

As a user,
I want the Suggestions view to show assistant proposals without starting a mailbox scan,
So that it works with only my imported contacts.

**Acceptance Criteria:**

**Given** an empty Suggestions view
**When** it opens or the user refreshes
**Then** no Gmail or data-source scan starts (`useSuggestionsInbox.ts`, FR-L29)

**Given** the pending tab with no proposals
**When** it renders
**Then** it shows a muted icon, a title and a sentence saying proposals from a connected assistant appear here
**And** it offers no source to connect (UX-DR56; i18n en/fr)
**And** the other tabs keep today's empty states

**Given** assistant proposals and suggestions not tied to a hidden source
**When** the view lists them
**Then** they still appear, with provenance unchanged (Epic 77)

### Story 89.4: Assistants are never pointed to a hidden source

As an assistant user,
I want PersonalFLOW's tools and skills to name no hidden source,
So that my assistant never suggests something the app cannot do.

**Acceptance Criteria:**

**Given** the AD-26 catalog and the Skill renderers
**When** they render tool descriptions, results and skill text
**Then** no text names Gmail, the LinkedIn extension, calendar or Outlook
**And** a CI snapshot assertion fails if one does

**Given** gap analysis on a contact without a LinkedIn profile
**When** an assistant calls it
**Then** it does not report the missing profile

**Given** Spotlight and App Intents text (AD-13)
**When** it is generated
**Then** it names no hidden source

**Given** the assistant's own tools (for example its own mail)
**When** the assistant uses them
**Then** they are unaffected

### Story 89.5: "Last contacted" counts only what I or an assistant recorded

As a user,
I want "Last contacted" to reflect interactions I or an assistant recorded,
So that it is not stale data from a source the app no longer reads.

**Acceptance Criteria:**

**Given** `contact_interactions` rows with `source` gmail or calendar
**When** a forward migration recomputes `entities.last_interaction_at` and `last_interaction_type` (AD-17)
**Then** both come only from rows whose source is not hidden (FR-L11)
**And** they are null where no such row exists

**Given** a new interaction recorded by the user or by an assistant (`record-interaction`)
**When** it is saved
**Then** "Last contacted", engagement suggestions, gap-analysis recency, the NL filter `last_interaction_before_days` and suggestion recency all use it

**Given** the contact's interaction history
**When** it renders
**Then** hidden-source interactions still show with their dates

### Story 89.6: Hidden-source entry-point inventory and fresh-install check

As the release owner,
I want a maintained inventory of hidden-source entry points and an automated check on a fresh install,
So that the FR-L9 gate can be walked and does not regress.

**Acceptance Criteria:**

**Given** addendum §A
**When** the story lands
**Then** an inventory file lists each entry point with its status
**And** it names the three reused screens: `OnboardingComplete`, `AppleContactsWelcomeModal`, `ManualOnboarding`

**Given** a fresh install
**When** an e2e walk visits Settings, Suggestions, the activity center, the command palette, the contact page and the graph
**Then** no hidden-source text or control appears
**And** no error toast or endless spinner appears

**Given** an install that had each hidden source connected
**When** the inventory is reviewed
**Then** it marks the upgrade half as checked in Epic 94
