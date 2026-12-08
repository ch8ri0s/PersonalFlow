---
epicNumber: 93
title: 'A first run that shows your own graph'
status: 'validated'
program: 'contact-focused-release'
programFile: './program-contact-focused-release.md'
dependencies: [90, 91, 92]
sourceFile: '_bmad-output/planning-artifacts/epics/program-contact-focused-release.md (pre-shard, 2026-12-07)'
shardedAt: '2026-12-07'
---

## Epic 93: A first run that shows your own graph

New users bring in contacts by Apple sync, file import or the contact form and watch the graph pane fill with their own contacts; step 2 lets them ask their contacts through an assistant or Ollama; step 3 says what was imported and set up and where to ask.

**Covers:** FR-L1, FR-L2, FR-L3 (onboarding dialog), FR-L4, FR-L5 (onboarding), FR-L6, FR-L31, FR-L32; NFR-CF2, NFR-CF9, NFR-CF10; AD-16/AD-28; owner ruling 3; UX-DR7–UX-DR10, UX-DR12–UX-DR19, UX-DR22, UX-DR25, UX-DR26, UX-DR32–UX-DR38, UX-DR52, UX-DR58–UX-DR62, UX-DR64–UX-DR68, UX-DR71, UX-DR72. Code anchors from `origin/dev`: `AppRoutes.tsx` already routes `/welcome` and `/onboarding/{gmail,linkedin,manual,complete}` outside the shell; the completion gate is `properties.onboarding_completed` (read in `earlyHandlers.ts`); `OnboardingComplete.tsx` renders LinkedIn stats today.

### Story 93.1: The onboarding frame

As a new user,
I want a calm three-step setup outside the main app that I can leave and resume,
So that I always know where I am.

**Acceptance Criteria:**

**Given** first launch, or a relaunch before completion
**When** the app opens
**Then** onboarding renders outside the shell with no rail, top bar or palette (UX-DR7)
**And** exactly one `onboarding-pane` shows, in order: brand mark, step indicator ("Step n of 3"; a guide shows the step it returns to), title and lede, content, privacy line (steps 1 and 3), divider, navigation row (UX-DR13–UX-DR15)

**Given** the footer matrix (UX-DR58) and the footer height rule (UX-DR8)
**When** each step renders
**Then** Back, Skip and Continue follow the matrix and Back never undoes work
**And** on a step change focus goes to the `h1`, which starts with an `sr-only` "Step n of 3:", the document title follows UX-DR62, and there is no transition (UX-DR12, UX-DR61)

**Given** one polite live region, always mounted (UX-DR64)
**When** an outcome happens
**Then** one message is announced: a count plus the next step (UX-DR65)

**Given** the guides from Stories 91.9 and 92.4
**When** they are opened from step 2 or step 3
**Then** they mount at `/onboarding/local-ai` and `/onboarding/assistant` inside the frame, with Back to the opener
**And** their footer has no Skip and an always-enabled Continue to step 3: outline until a result, then primary; after a failed setup or registration it reads "Continue without AI" (UX-DR51, UX-DR43); the copyable setup also offers Continue (UX-DR44)

**Given** the existing `onboarding_completed` gate
**When** onboarding completes
**Then** it is set
**And** onboarding state has one reader, `UserService.getOnboardingStatus` (not started, in progress, completed), and the raw SQL in `earlyHandlers.ts` moves into it (AD-32); Epic 94 reads it

**Given** the language
**When** it changes on step 1
**Then** `<html lang>` follows it live, with a labelled language control at the top right of the step-1 pane (UX-DR71; closes OQ11 placement)
**And** everything works at 200% zoom and follows the app text size (UX-DR9, UX-DR72)

**Given** a relaunch while a guide was open
**When** the app opens
**Then** it resumes at the step the guide returns to, not inside the guide

### Story 93.2: A live graph pane beside the steps

As a new user,
I want to see my own contacts appear in a graph as I bring them in,
So that I immediately see what PersonalFLOW does.

**Acceptance Criteria:**

**Given** no contacts
**When** the pane renders
**Then** it shows the "You" node with dashed placeholder nodes and edges, a zero legend and the caption "waiting", and never sample people (FR-L32, UX-DR17)

**Given** contacts arriving through `kg:change` from any source
**When** batches land
**Then** placeholders are replaced by real contacts and organisations, one transition of at most 300 ms per batch, no loop, at most 3 redraws per second
**And** organisation nodes are at least 1.5× the contact size and labelled where nothing overlaps (UX-DR18)

**Given** a sync or import still running 5 s after its first contact appeared
**When** later batches land
**Then** they appear without transition (WCAG 2.2.2)
**And** with reduced motion, replacement is one step and redraws are at most once per second

**Given** the pane
**When** someone tabs or listens
**Then** it is not in the tab order and its legend count is not a live region (UX-DR16)

**Given** a first sync of 10,000 contacts
**When** the pane fills
**Then** it still respects the redraw cap, grouping or sampling nodes beyond a threshold (starting value 2,000 nodes, tuned in the story), and the legend keeps the true count

### Story 93.3: Step 1 offers only the supported ways in

As a new user,
I want step 1 to offer exactly the ways I can bring in contacts,
So that I am never shown a dead option.

**Acceptance Criteria:**

**Given** `/welcome` on macOS
**When** it renders
**Then** it shows three equal `choice-row`s: Apple Contacts, Import a file, Create a contact
**And** on Windows it shows two, the import row's note pointing to the export steps (FR-L1, UX-DR33, UX-DR10)

**Given** the footer
**When** no contact is stored
**Then** it shows Skip; once any contact is stored, a primary Continue with the count appears, takes no focus, and step 1 never advances by itself
**And** the privacy line says contacts stay on this computer (UX-DR22, UX-DR59)

**Given** a return to step 1 (Back or relaunch)
**When** it renders
**Then** it shows the choices, the real graph and Continue with the count, and rows used in this session keep "Done" (UX-DR35)
**And** `/onboarding/gmail` and `/onboarding/linkedin` stay unreachable and nothing names a hidden source (UX-DR69)

### Story 93.4: Sync Apple Contacts from step 1

As a Mac user,
I want to sync my Apple Contacts from step 1 and watch them arrive,
So that my graph fills without any file.

**Acceptance Criteria:**

**Given** Apple Contacts
**When** I pick it
**Then** the consent dialog shows (declining returns to the choices), then the system prompt (FR-L2, UX-DR34)

**Given** syncing
**When** contacts arrive
**Then** the row is In progress with a running count while the graph fills; Synced shows Done with the count and Continue; a zero sync shows Done with zero and no Continue

**Given** a refusal, a restriction or a failure
**When** it happens
**Then** refused shows Failed with an explanation and "Open System Settings"; restricted shows Failed with no action; a failed sync shows the reason and "Try again" and keeps contacts already in

**Given** Done
**When** I re-run it
**Then** only new contacts are reported
**And** returning from a prompt or System Settings puts focus on the row, and ongoing sync is unchanged

**Given** an Apple sync still running
**When** I press Continue
**Then** I move on, the sync carries on, and step 3's contacts tile updates live

### Story 93.5: Import a file from step 1

As a new user,
I want to import a CSV or vCard file without leaving step 1,
So that I can bring in contacts from any app.

**Acceptance Criteria:**

**Given** Import a file
**When** I pick it
**Then** `import-dialog` opens over step 1 (UX-DR26), trapping focus and never stacked over another dialog (UX-DR60), using Story 90.1's engine and, on Windows, Story 90.2's export steps first (FR-L3, FR-L5)

**Given** each dialog state (choose, wrong type, CSV mapping, vCard file list, importing, report, partly unreadable, failed, closed before importing)
**When** it occurs
**Then** it follows UX-DR37: progress announced at most every 25%, and closing during import not offered, with the dialog saying why

**Given** the report
**When** I close the dialog
**Then** the graph shows the imports, Continue appears with the count, and focus returns to "Import a file"

**Given** the app quits during an import
**When** it relaunches
**Then** what was committed stays, step 1 shows the real count, and the import row is idle, not stuck In progress

### Story 93.6: Create a contact in step 1

As a new user,
I want to add a contact by hand inside step 1,
So that I can start even with no file or sync.

**Acceptance Criteria:**

**Given** Create a contact
**When** I pick it
**Then** `contact-form` replaces the choices with focus on the first field (FR-L4, UX-DR32, UX-DR36)

**Given** invalid input or a save failure
**When** I save
**Then** each invalid field shows its message with focus on the first one; a failed save shows an alert above Save with my values kept

**Given** a saved contact
**When** it lands
**Then** a focused "contact added" line shows with "Add another" and "Back to choices", Continue with the count appears in the footer, and the contact and its organisation appear in the graph

### Story 93.7: Step 2, "Ask your contacts"

As a new user,
I want to choose between an assistant I already have and local AI, or skip,
So that I can ask about my contacts the way I prefer.

**Acceptance Criteria:**

**Given** `/onboarding/ai`
**When** it renders
**Then** it shows two equal rows, assistant and Ollama (FR-L31, UX-DR38)
**And** the assistant row's privacy statement comes first in the DOM as its description: contacts stay here unless an assistant reads them, and that goes to its provider (UX-DR59)

**Given** each row
**When** its guide returns
**Then** it shows the UX-DR38 state (assistant: Connected, skills not added, Not connected yet, Needs your approval with Approve; Ollama: Ready with the model tag, or the AD-29 state), and the other row stays pickable
**And** the option not chosen stays available from Settings and from step 3 (FR-L31)

**Given** `os_unsupported` or `below_memory_floor`
**When** step 2 renders
**Then** the Ollama row is unavailable with the reason

**Given** the footer
**When** no row shows a status
**Then** Skip is offered; once one does, Continue
**And** being offline never blocks it (owner ruling 3)

### Story 93.8: Assistant and Ollama nodes in the graph pane

As a new user,
I want my assistant and local AI to appear in the graph once they work,
So that I see they are connected to my contacts.

**Acceptance Criteria:**

**Given** an assistant that has "Worked", or was approved after a hand setup, or Ollama `ready`
**When** the pane updates
**Then** a helper-node pill appears linked to "You", with the full name, a 2px `accent-orange` stroke and no fixed position (FR-L32, UX-DR19)

**Given** setup still in progress
**When** the pane renders
**Then** the caption names what is being set up and no node appears

**Given** the graph outside onboarding
**When** it renders
**Then** these nodes do not appear (UX OQ6 stays open)

### Story 93.9: Step 3, "Setup complete"

As a new user,
I want a summary of what was imported and set up, with a way to finish anything left,
So that I know where to ask and can start.

**Acceptance Criteria:**

**Given** `/onboarding/complete`
**When** it renders
**Then** the rewritten `OnboardingComplete.tsx` shows three `summary-tile`s (UX-DR25, UX-DR52): contacts (In or Skipped); assistant (Connected; skills not added; hand setup not connected; connected not approved with "Approve {name}"; not set up); local AI (Ready with the model tag; Started with the state; not set up; not available)
**And** no tile names a hidden source (FR-L6)
**And** a ready assistant's tile says to ask in that assistant, and a ready local AI tile says to ask in PersonalFLOW's chat

**Given** a tile that is not set up
**When** I press its button
**Then** its guide opens and returns to step 3
**And** live tile changes are announced once

**Given** "Open the graph" or "Open contacts"
**When** I press either
**Then** onboarding completes
**And** the privacy line matches the state

### Story 93.10: First-run walkthrough and SM-L1 timing

As the release owner,
I want an automated first-run walkthrough timed on a 500-contact address book,
So that the SM-L1 gate and accessibility are measured, not assumed.

**Acceptance Criteria:**

**Given** a fresh install with a 500-contact fixture
**When** an e2e test runs step 1 (import), step 2 (skip) and step 3
**Then** it records the time from first launch to a filled graph pane, with no account sign-in (NFR-CF2)

**Given** each onboarding screen
**When** axe runs and the screens are checked at a 716px height and 200% zoom
**Then** there are no WCAG 2.1 AA violations (NFR-CF9, UX-DR66)

**Given** `en` and `fr`
**When** the walkthrough runs in each language
**Then** no key is missing and counts are plural-aware (NFR-CF10, UX-DR67)
**And** a copy review checks every new string against the voice rules (UX-DR68)
