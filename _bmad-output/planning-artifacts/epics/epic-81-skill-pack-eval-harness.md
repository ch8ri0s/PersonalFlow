---
epicNumber: 81
title: 'Skill Pack v1 with an Eval Harness'
status: 'draft'
program: 'assistant-front-end'
programFile: './program-assistant-front-end.md'
sourceFile: '_bmad-output/planning-artifacts/epics-assistant-front-end.md@f41f55a07'
shardedAt: '2026-10-08'
---

## Epic 81: Skill Pack v1 with an Eval Harness

_New 2026-10-05 (was draft Epic 73)._

The seven v1 skills, each with golden prompts and exported as hand-off recipes, and an eval harness that replays them against the hosts that can run headless, plus a recorded stand-in and a manual release gate for Claude Desktop. Covers FR-17 and FR-18.

### Story 81.1: Meeting and relationship skills

As Alex, a BD lead,
I want "brief me", "who should I reconnect with", "draft a follow-up" and "find an intro path" to work in chat,
So that I prepare for meetings without opening the app.

**Acceptance Criteria:**

**Given** the four skills
**When** the Skill Pack is generated
**Then** each has a Skill section and at least three golden prompts, each with an expected tool sequence and a checked done signal (FR-17)

**Given** a brief-me golden prompt
**When** it runs
**Then** the brief names the people, their current roles, the last interaction and one shared connection

**Given** reconnect, follow-up and intro-path golden prompts
**When** they run
**Then** reconnect returns a ranked list with last-contact dates, follow-up cites the last interaction and sends nothing, and intro path names the person to ask first

**Given** an intro-path prompt the path and network tools can't express
**When** it is found
**Then** it is logged as an open item for architecture (PRD Q12)

### Story 81.2: Capture and review skills

As Léa,
I want "log this conversation", "import people from this thread" and "weekly review" to work in chat,
So that my graph grows as a side effect of talking to my assistant.

**Acceptance Criteria:**

**Given** the three skills
**When** the Skill Pack is generated
**Then** each has at least three golden prompts with expected tool sequences and done signals (FR-17)

**Given** this story
**When** it lands
**Then** it adds the read tool `inbox-status`, returning the pending count and the age of the oldest item, audited and listed in the Skill

**Given** the seven skills (81.1, 81.2)
**When** the Skill Pack is generated
**Then** each is also exported as a recipe (id, localized title, job text with an entity-id placeholder) that the hand-off popover (73.1) consumes; MCP prompts and the Skill render from the English source deterministically so `skillSync` stays byte-stable
**And** the weekly-review recipe lists duplicate candidates with `find-duplicates` and sends the user to the console to merge (folds retired Story 73.2)

**Given** an import golden prompt
**When** it runs
**Then** it uses `propose-batch` and reports per-item results and the Inbox count from `inbox-status`

**Given** a weekly-review golden prompt
**When** it runs
**Then** it reports the Inbox count and age and lists duplicate candidates for the console
**And** it never accepts, merges or deletes

### Story 81.3: Eval harness on headless hosts

As the builder,
I want golden prompts replayed against Claude Code, Codex CLI and the reference Local Agent,
So that tool-selection regressions fail the build.

**Acceptance Criteria:**

**Given** a seeded fixture ledger and host API keys from CI secrets
**When** the nightly or release-branch run executes
**Then** each golden prompt's tool sequence and done signal are checked per host (FR-18)

**Given** a tool-selection regression on a host
**When** the run completes
**Then** the build fails, after at most one retry, and the result is recorded

**Given** the reference Local Agent
**When** the harness runs it
**Then** it uses a local model on a CI or self-hosted runner, with the runner choice documented

### Story 81.4: Claude Desktop stand-in and the manual release gate

As the builder,
I want Claude Desktop covered even though it can't run headless,
So that Skill regressions are caught there too.

**Acceptance Criteria:**

**Given** a recorded Claude Desktop stand-in
**When** CI runs
**Then** it replays the Claude Desktop golden prompts and detects Skill regressions (FR-18)

**Given** the release checklist
**When** a release is prepared
**Then** it contains a manual Claude Desktop pass, and the release cannot be tagged without it
