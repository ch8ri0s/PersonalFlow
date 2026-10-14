---
epicNumber: 82
title: 'Connect Your Assistant — Onboarding and Host Matrix'
status: 'draft'
program: 'assistant-front-end'
programFile: './program-assistant-front-end.md'
sourceFile: '_bmad-output/planning-artifacts/epics-assistant-front-end.md@f41f55a07'
shardedAt: '2026-10-08'
---

## Epic 82: Connect Your Assistant — Onboarding and Host Matrix

_New 2026-10-05 (was draft Epic 74)._

New users meet "Connect your AI assistant" after local imports, test the connection, see a first proposal land, and manage every host from a host matrix settings page. Covers FR-20, FR-21, FR-22 and UX-DR4. **Gate:** run `bmad-ux` before development. Out of program, from the 2026-10-03 "safe to ship now" list: the LinkedIn post-onboarding card, dropping Gmail "Recommended", CSV presets, the vCard import stub.

### Story 82.1: Host matrix settings page

As a user with more than one assistant,
I want one page listing every supported assistant and its state,
So that I can install, configure and revoke each one in place.

**Acceptance Criteria:**

**Given** the host matrix page
**When** it opens
**Then** each host in `AssistantHostId` shows its transport, default rights, state (not configured, pending, enabled, revoked) and tier (first tier, secondary) (FR-22)
**And** it shows "Last active {relative time}" and the call count over the retention window from Agent Activity, and whether the host is installed — an installed-host detector reports presence and version per host (bundle id or executable on macOS, file version on Windows, `--version` for CLI hosts) (folds retired Story 71.5)
**And** status is never colour-only, with dark-mode variants

**Given** a selected host
**When** the user opens it
**Then** its snippet, Bundle or plugin control (69.10, 73.3, 69.13) and its consent editor (Story 71.4) are shown

**Given** the page
**When** it renders
**Then** it meets NFR-12

### Story 82.2: Test connection

As a user who just installed a host,
I want to check the connection from PersonalFLOW,
So that I know it works before relying on it.

**Acceptance Criteria:**

**Given** this story
**When** it lands
**Then** it adds a `connection-check` tool that echoes the Skill version the host loaded, and the Skill is regenerated to call it

**Given** the user clicks "Test" for a host
**When** they ask their assistant the suggested one-line check
**Then** the Skill calls `connection-check`
**And** within 10 seconds the page shows the host name and Skill version (FR-21, NFR-5)

**Given** no session arrives from that host, the Skill version is outdated, or consent is off
**When** the test times out or fails
**Then** the page shows that specific cause and the next action

### Story 82.3: "Connect your AI assistant" onboarding step

As Léa on a fresh install,
I want onboarding to connect my assistant right after importing my contacts,
So that I'm productive in chat within minutes.

**Acceptance Criteria:**

**Given** onboarding after the local import steps (Apple Contacts, file import)
**When** the connect step shows
**Then** it offers host choice, a plain-language "what it can see", install controls and Skip (FR-20)
**And** cloud hosts state plainly that they store conversations on their servers (NFR-7)

**Given** the user skips
**When** onboarding finishes
**Then** `mcp_enabled` stays off and the CSV, Apple Contacts and LinkedIn paths are unchanged

**Given** the user completes the step
**When** it finishes
**Then** `mcp_enabled` turns on and exactly the chosen host is enabled with default rights (resolves PRD Q7)

**Given** no supported host is detected
**When** the step shows
**Then** it offers the other hosts listed in the host matrix, or "skip for now"

### Story 82.4: First prompt — watch a Proposal land

As a new user,
I want a suggested first prompt that shows my assistant feeding PersonalFLOW,
So that I see the loop working before I leave onboarding.

**Acceptance Criteria:**

**Given** a host was connected in onboarding
**When** the first-prompt step shows
**Then** it suggests a first prompt and can be skipped

**Given** the first agent proposal arrives
**When** it commits
**Then** onboarding shows it landing in the Inbox live (Epic 80)
