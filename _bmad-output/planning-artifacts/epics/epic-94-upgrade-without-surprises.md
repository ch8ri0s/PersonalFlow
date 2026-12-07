---
epicNumber: 94
title: 'Upgrade without surprises'
status: 'validated'
program: 'contact-focused-release'
programFile: './program-contact-focused-release.md'
dependencies: [89, 91, 93]
sourceFile: '_bmad-output/planning-artifacts/epics/program-contact-focused-release.md (pre-shard, 2026-12-07)'
shardedAt: '2026-12-07'
---

## Epic 94: Upgrade without surprises

Existing users open the upgraded app and are told once what changed: hidden sources stopped, revoked and their credentials deleted with data kept; AI moved to Ollama and the bundled model deleted; assistants already connected keep working.

**Covers:** FR-L21 (deletion on upgrade), FR-L28; NFR-CF5 (upgraded half), NFR-CF7; AD-32, AD-8, AD-25, AD-31; UX-DR27, UX-DR53. All steps run in one runner in main, before the AD-25 consent backfill and every other startup backfill; each step has its own marker and is retried on every launch until it succeeds.

### Story 94.1: One upgrade runner, starting with the AI mode

As an existing user,
I want the upgrade to move my AI setting to Ollama on first launch,
So that nothing tries to run the old bundled model.

**Acceptance Criteria:**

**Given** an upgraded install
**When** the app first launches
**Then** the runner runs before the AD-25 consent backfill and other startup backfills
**And** a last-seen-version mechanism exists (none exists today, UX note e)

**Given** `ai.mode` set to `local` or `cloud`
**When** step 1 runs
**Then** it becomes `ollama`, `ai.model` gets the default tag if unset, and the step marker is set only on success

**Given** a step that fails or is interrupted
**When** the app launches again
**Then** the runner resumes at that step

**Given** a fresh install
**When** it launches
**Then** no upgrade step runs and no dialog shows; "upgraded" means a database from a previous version exists, not a missing last-seen version

**Given** a downgrade followed by a re-upgrade
**When** the app launches
**Then** steps already marked done do not run again and the dialog does not show again

### Story 94.2: The bundled model is deleted, embeddings stay

As an existing user,
I want the old bundled generation model removed from disk,
So that it stops taking space while built-in search keeps working.

**Acceptance Criteria:**

**Given** step 1 has succeeded
**When** step 2 runs
**Then** the bundled generation model is deleted by its exact model id (FR-L21) and the shared models folder is never deleted

**Given** the embeddings model
**When** step 2 runs
**Then** a test shows it survives and semantic search still works (NFR-CF7)

**Given** step 1 has not succeeded
**When** the runner reaches step 2
**Then** step 2 does not run, so the model is never downloaded again

**Given** the model file is already missing
**When** step 2 runs
**Then** it counts as deleted

**Given** the model file is held by the running child process
**When** step 2 runs
**Then** it is deleted after the child stops

### Story 94.3: Hidden sources are disconnected and their credentials deleted

As an existing user who had Gmail, calendar, Outlook or the LinkedIn extension connected,
I want them cleanly disconnected with my data kept,
So that no access is left behind.

**Acceptance Criteria:**

**Given** a connected hidden source
**When** step 3 runs
**Then** in order, each idempotent: its Consent is withdrawn through `ConsentService` (audited `consent_change`, reason `hidden_source_upgrade`) and its integration entities are marked disconnected; the provider revoke runs as host-owned code (AD-8); credentials are deleted by the keychain names in `oauth-core/providers.ts` across every `integration_id`
**And** at no point are credentials gone while Consent still says "connected"

**Given** offline
**When** the revoke fails
**Then** the credentials are still deleted and the dialog tells the user how to revoke at the provider

**Given** a paired LinkedIn extension
**When** step 3 runs
**Then** captures are no longer accepted

**Given** an interruption
**When** the app relaunches
**Then** step 3 resumes at the first unfinished sub-step

**Given** the graph data from those sources
**When** step 3 ends
**Then** nothing is deleted (FR-L10)
**And** the runner never calls the AD-30 writer, so connected assistants are untouched

**Given** a locked keychain or a denied deletion
**When** credential deletion fails
**Then** the step marker stays unset and the step retries next launch; Consent is already withdrawn, so nothing reads as "connected"

**Given** an expired token whose revoke fails
**When** step 3 runs
**Then** it takes the offline path

### Story 94.4: Unfinished onboarding comes first

As an existing user who never finished setup,
I want to land in the new onboarding at the right step,
So that I finish setup before being told what changed.

**Acceptance Criteria:**

**Given** an upgraded install that never completed onboarding
**When** it launches
**Then** runner steps 1–3 run at once, onboarding opens, and the dialog waits until onboarding ends

**Given** an old onboarding step number
**When** `UserService.getOnboardingStatus` reads it
**Then** it maps onto the new three-step flow through one table, with a test

**Given** completed onboarding
**When** the app launches
**Then** onboarding is not shown again

### Story 94.5: One dialog says what changed

As an existing user,
I want one dialog that tells me what the upgrade changed,
So that nothing changed silently.

**Acceptance Criteria:**

**Given** the first in-shell screen after the runner steps (or after onboarding)
**When** it opens
**Then** one `upgrade-dialog` shows one entry per applicable row (UX-DR27, UX-DR53): hidden source connected (or its offline-revoke variant, with how to revoke at the provider); LinkedIn paired; bundled-model user (link to the local AI guide); too old or below the memory floor (no link); onboarding already completed (links to both guides; skills can be re-registered in Settings)

**Given** an install that ran onboarding first
**When** the dialog opens
**Then** the "already completed" entry is absent

**Given** the dialog
**When** I dismiss it
**Then** it is sealed and never shown again, and there is no "remind me later"

**Given** the dialog's look and focus
**When** it renders
**Then** removals use neutral styling, it has a `DialogDescription`, focus goes to the title on open, to the main heading on close and to the guide title when a link is followed
**And** it may name hidden sources, as UX-DR69 allows

**Given** Settings → About
**When** I open "What changed in this version"
**Then** the dialog's content reopens read-only (closes OQ9)

**Given** no row applies
**When** the runner reaches the dialog step
**Then** no dialog shows and the step still seals

### Story 94.6: Upgraded-install walkthrough

As the release owner,
I want an automated check on an upgraded install,
So that the upgraded half of the SM-L6 walkthrough is proven.

**Acceptance Criteria:**

**Given** a fixture install from the previous release with Gmail, calendar and Outlook connected, LinkedIn paired, `ai.mode=local` with the bundled model, Claude Desktop connected and onboarding completed
**When** it is upgraded and launched
**Then** the Story 89.6 inventory walk shows no hidden-source text or control and no error or endless spinner
**And** credentials are gone and data is still there; the bundled model is gone and the embeddings model is still there
**And** Claude Desktop still answers without re-confirmation (FR-L28), and the dialog was shown once

**Given** the Story 89.6 inventory
**When** this story passes
**Then** it marks the upgraded half as checked (NFR-CF5)
