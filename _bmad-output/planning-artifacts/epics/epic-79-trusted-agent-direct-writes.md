---
epicNumber: 79
title: 'Let a Trusted Agent Write Directly, and Take It Back'
status: 'draft'
program: 'assistant-front-end'
programFile: './program-assistant-front-end.md'
sourceFile: '_bmad-output/planning-artifacts/epics-assistant-front-end.md@f41f55a07'
shardedAt: '2026-10-08'
---

## Epic 79: Let a Trusted Agent Write Directly, and Take It Back

A Direct Write is a proposal approved automatically under the grant (AD-23). The user can undo everything one session applied that way, from the stored before-values (AD-24); only then can Direct Write be granted, per tool and per host (NFR-8).

**Depends on:** 77.6, 77.4, 77.5; 71.6. Story 79.1 ships before 79.2.

### Story 79.1: Undo everything one agent session wrote

_Amended 2026-10-05 (AD-24): auto-approval through `SuggestionWorkflowService`, and undo from `before_json`; no per-entry snapshot records. Content merged with draft 71.8._

As a user,
I want anything an assistant applied directly to be reversible per session, in one action,
So that granting Direct Write is safe and a bad session costs me one click.

**Acceptance Criteria:**

**Given** a tool in `direct` mode
**When** a host calls it
**Then** its proposal is auto-approved through the same applier and transaction (77.6), with `before_json` recorded
**And** a test proves there is no other agent write path (AD-24)

**Given** Agent Activity (71.6)
**When** entries are grouped by `session_id`
**Then** each session shows its host, time span and number of auto-approved writes, with **Undo this session** when at least one can be undone (FR-9, FR-14)

**Given** the user chooses **Undo this session**
**When** the confirmation opens
**Then** it lists what will be reverted and what will be **kept** before the user confirms

**Given** the user confirms
**When** the undo runs
**Then** the session's auto-approved proposals are reverted newest-first from `before_json`, through the same services; proposals approved in the console are user decisions and are kept

**Given** a target updated after the approval by an actor other than this session, a dependent row (relation, observation, interaction, merge) created later by another actor, or a create that has later dependents
**When** the undo reaches it
**Then** it is kept and listed with its reason; the others still revert (AD-24)

**Given** the undo finishes
**When** the summary shows
**Then** it has the same two lists, an `agent_undo` action entry references the session, and changes are emitted through the port

**Given** a session undone twice, or by two windows at once
**When** the second runs
**Then** a compare-and-set guard makes it change nothing, and it says the session was already undone

**Given** the Evidence Ledger has shipped
**When** an undo reverts an auto-approved contact proposal
**Then** it also reverts the ledger rows recorded with it (Story 75.7)

**Given** the integration suite
**When** it runs
**Then** it covers revert, kept-by-later-edit and kept-by-dependent

**Given** Agent Activity and the confirmation
**When** used by keyboard and screen reader
**Then** every action is reachable and announced, and strings are en/fr keys (NFR-12)

_Covers: FR-9, FR-14 (undo inline), AR-17; AD-24._

### Story 79.2: Let a trusted agent write directly, command by command

_Amended 2026-10-05 (AD-25): Direct is granted per host and per tool in `agent_host_grants`; there is no global control. Content merged with draft 71.9._
_Amended 2026-10-27 (AD-23, `../reviews/sprint-change-proposal-2026-10-27-mcp-first.md` D2): Direct is offered only for additive kinds on an existing contact (`add-note`, `record-interaction`)._

As Marcus,
I want to let one assistant write directly for specific tools,
So that I can trade speed for review where I choose.

**Acceptance Criteria:**

**Given** session undo (79.1) in the build
**When** a host's settings (71.4) render
**Then** **Direct** is offered only for `add-note` and `record-interaction`, the additive write tools whose applier records `before_json` (FR-10, AD-23)
**And** a test removes the session-undo capability and asserts the option disappears (NFR-8)

**Given** merge, `propose-only` tools, `add-contact`, `update-contact`, `link-contacts` and the end branch of `remove-relation`
**When** the settings render
**Then** they never offer Direct, and clears or list shrinks stay proposals under any mode (AD-23)

**Given** a `direct` grant for `add-note` or `record-interaction`
**When** a host calls it on an id that is not an existing contact inside `AgentReadScope`
**Then** the call is refused as not-found, nothing is auto-approved, and a test pins the refusal; a grant row that names any other tool in `direct` mode is rejected by the dispatcher's gate (AD-23)

**Given** the user selects **Direct** for a tool on a host
**When** they confirm
**Then** a dialog names the tool, the host, and that the session can be undone from Agent Activity; the change is audited as `consent_change` and applies on the host's next call

**Given** the weekly counter (71.6)
**When** it renders
**Then** it shows the share of agent writes applied directly (SM-C2)

**Given** the new UI
**When** it renders
**Then** it meets NFR-12

_Covers: FR-10 (Direct per tool, additive kinds only), NFR-8; AD-23, AD-25._
