---
epicNumber: 77
title: 'Agents Propose, I Decide'
status: 'draft'
program: 'assistant-front-end'
programFile: './program-assistant-front-end.md'
sourceFile: '_bmad-output/planning-artifacts/epics-assistant-front-end.md@f41f55a07'
shardedAt: '2026-10-08'
---

## Epic 77: Agents Propose, I Decide

Every agent write becomes a proposal in `ai_suggestions` unless the user granted Direct Write; a Direct Write is the same proposal approved automatically (AD-23, AD-24). Proposals carry Provenance, a person who may already be a contact is flagged, an assistant can propose up to 500 people at once, and merges can only be proposed.

**Story order:** 77.6 first (one applier per kind, `before_json`, the single Cut 1 migration), then 77.1, then 77.2 ∥ 77.3, then 77.4 ∥ 77.5 ∥ 77.7. Epic 80 is complete before 77.6.
**Depends on:** Epic 80; 70.2; 71.3; 72.5.

### Story 77.1: Every agent proposal says which agent sent it, and asking first becomes the default

_Amended 2026-10-05 (AD-23, AD-24, AD-21): host-keyed stamp in `payload.provenance`, fixed confidence, `LEDGER_NOT_RUNNING`; absorbs the 2026-10-04 draft's "See where agent data came from" story._

As a user who lets AI assistants suggest contacts,
I want each suggestion to say which assistant sent it and where the information came from, and assistants to ask before writing,
So that I can judge a suggestion by its source and nothing an assistant read lands in my graph without me.

**Acceptance Criteria:**

**Given** `propose-contact` called through the dispatcher
**When** the proposal is queued
**Then** its payload carries the stamp `{ host_id, session_id, tool, origin, at }` in `payload.provenance`, never in entity properties, and `source_context` is `agent:<host_id>` (FR-8, AD-24)
**And** existing `mcp-agent` rows are read as "an assistant (before upgrade)" and not rewritten

**Given** a call that sets `origin`
**When** it is one of `user_request`, `pasted_content`, `host_connector`
**Then** it is stored as given; when absent or unknown it is stored as `pasted_content`; origin is displayed and never changes any check (CA-5)

**Given** an agent proposal
**When** it is stored
**Then** its confidence is fixed; the agent's own value stays in the payload and never triggers auto-approval (AD-23)

**Given** a `(host, session)` pair at its pending-proposal cap (one constant)
**When** it proposes again
**Then** the item is `refused` with reason `pending_cap` and the call is audited

**Given** the result of any agent write tool
**When** it is returned
**Then** it uses one result-code module (`src/mcp/catalog/writeResults.ts`): per item or per field `applied`, `proposed` or `refused`, a reason from a closed list (`dismissed`, `already_contact`, `already_pending`, `invalid`, `over_limit`, `human_owned`, `tool_off`, `not_available_to_hosts`, `pending_cap`), and the suggestion id when `proposed` (CA-6)
**And** `propose-contact`'s current statuses map onto it, with the old status kept in `legacy_status` for one release
**And** a test fails if any write tool returns a code outside the module

**Given** the Suggestions Inbox
**When** an agent proposal renders
**Then** the card shows "via {host}, from {origin}" in text, and a **From agents** filter (source starting `agent:`) lists only agent proposals, combinable with the type filters (FR-8, UX-DR5)

**Given** a contact with fields that came from approved agent proposals
**When** its detail page renders
**Then** those fields show "via {host}, {date} · accepted by you", derived from the approved proposals and never from entity properties (FR-8)

**Given** a newly enabled host
**When** its write tools are evaluated
**Then** their mode defaults to `propose` (71.3); this story routes `propose-contact` through the dispatcher and the pack's `ContactSuggestionPipeline`

**Given** the ledger is not running
**When** `propose-contact` is called
**Then** the proxy returns `LEDGER_NOT_RUNNING` (70.5)

**Given** a proposal is created
**When** it commits
**Then** a `suggestion` change is emitted through the port, so an open Inbox shows it live (80.4)

_Covers: FR-4 (provenance), FR-8, CA-5, CA-6, UX-DR5 (filter, contact-page provenance); AD-23, AD-24._

### Story 77.2: A proposed person who may already be a contact is flagged, not duplicated

_Amended 2026-10-05 (AD-22): duplicate scoring runs inside `AgentReadScope`._

As a user,
I want a proposal that looks like someone I already have to say so,
So that an assistant cannot fill my graph with near-duplicates.

**Acceptance Criteria:**

**Given** `propose-contact` with a person whose email is not on any contact
**When** the dedup engine scores them against existing contacts
**Then** a pair at or above the review threshold (read from `DeduplicationConfig.ts`, never copied) makes the result `proposed` with `possible_duplicate_of: <entity id>`, and the Inbox card reads "Possible duplicate of {name}" (FR-4)

**Given** duplicate scoring
**When** it runs for an agent proposal
**Then** it runs inside `AgentReadScope`: Sensitive and system entities are never matched or named in the result (AD-22)

**Given** that card
**When** the user acts
**Then** **Open existing** goes to the contact; **Keep as new** accepts it as a new contact; **Merge into existing** opens the console's merge review — merge never runs from the agent or from the card itself

**Given** an exact email match on an existing contact
**When** proposed
**Then** it is `refused` with reason `already_contact` and the contact id

**Given** a company hint or a non-public email domain
**When** the proposal is queued
**Then** the card shows the inferred company; on acceptance the company is linked if it exists or created in the same action, emitting through the port

**Given** a public email domain and no hint
**When** queued
**Then** no company is inferred (the existing public-provider list decides)

**Given** dedup scoring fails
**When** a proposal is queued
**Then** it is still queued, without the duplicate flag, and the failure is logged without the address

_Covers: FR-4 (duplicate, company); AD-22._

### Story 77.3: Propose up to 500 people in one call

_Amended 2026-10-05 (AD-23, AD-22): `propose-only` class, pending cap, `LEDGER_NOT_RUNNING`._

As a user asking my assistant to go through my mail,
I want it to send everyone it found at once and tell me what happened to each,
So that a large first import is one step, not five hundred.

**Acceptance Criteria:**

**Given** `propose-batch` with 1 to 500 items
**When** it runs
**Then** it returns one result per input item, in input order, with the 77.1 codes: `proposed` (with `possible_duplicate_of` when 77.2 flags one), or `refused` with `dismissed`, `already_contact`, `already_pending`, `invalid` or `pending_cap` (FR-5, CA-4)
**And** the PRD's "accepted" is reported as `proposed`, so one code list holds

**Given** more than 500 items
**When** called
**Then** the whole call is refused with `over_limit` before any item is processed

**Given** an item whose email is on the dismissed blocklist
**When** processed
**Then** it is `refused` with `dismissed` (FR-5, FR-25)

**Given** one malformed item, or the same email twice in one batch
**When** processed
**Then** only that item (or the second occurrence, as `already_pending`) is refused; the rest are processed

**Given** 200 items on the reference machine
**When** the batch runs
**Then** it completes in under 5 seconds and the main-process event loop stays within the 70.4 budget (NFR-2)

**Given** the catalog
**When** this story lands
**Then** `propose-batch` is a `propose-only` tool: a mode of `off` refuses it with `TOOL_OFF`; otherwise it never writes the graph (AD-23)
**And** it counts as one write call for rate limits (71.8)

**Given** the ledger is not running
**When** called
**Then** the proxy returns `LEDGER_NOT_RUNNING`

_Covers: FR-5, FR-25 (proposals), CA-4, NFR-2; AD-23._

### Story 77.4: Adding and editing contacts wait for my approval

_Amended 2026-10-05 (AD-23, AD-24): kinds `new_contact` / `update_contact`; `direct` is auto-approval through the same applier; a proposal row is always created._

As Marcus, a consultant who pastes untrusted content into his assistant,
I want an assistant's new contacts and contact edits to arrive as suggestions,
So that pasted content can't change my records behind my back.

**Acceptance Criteria:**

**Given** `add-contact` in `propose` mode
**When** it runs
**Then** no contact is created; a `new_contact` proposal is queued with Provenance and the 77.2 duplicate check, and the result is `proposed` with the suggestion id (FR-10 "queued as proposal")

**Given** `update-contact` in `propose` mode
**When** it runs
**Then** no field changes; one `update_contact` proposal holds the contact id and each changed field with its current and proposed value, and the result reports `proposed` per field
**And** the Inbox card shows current and proposed values side by side; accepting applies the fields the user keeps as the user's decision; dismissing records nothing on the contact

**Given** an update that clears a non-empty field or shrinks a list
**When** it is submitted under any mode
**Then** it is always a proposal, and the card shows the removal explicitly (AD-23)

**Given** `direct` mode (granted by 79.2)
**When** either tool runs
**Then** the same proposal is created and auto-approved through the same applier and transaction, with `before_json` recorded (79.1); there is no other agent write path (AD-24)

**Given** the Evidence Ledger write path (Epic 74) has shipped
**When** an approved `new_contact` or `update_contact` proposal is applied
**Then** the applier records each field through `recordFact` with agent evidence (Story 75.7); the `ai_suggestions` proposal row is still created first (AD-23)

**Given** an `update_contact` proposal whose contact was deleted or merged before review
**When** the user opens it
**Then** it says the contact no longer exists and offers only dismiss

**Given** the tool names
**When** hosts list them
**Then** they are unchanged, so existing host configurations keep working

_Covers: FR-10 (contacts); AD-23, AD-24._

### Story 77.5: Notes and relationships wait for my approval

_Amended 2026-10-05 (AD-23): kinds `add_observation`, `new_relation`, `end_relation`; temporal-only ending._

As a user,
I want an assistant's notes, new relationships and ended relationships to arrive as suggestions,
So that every kind of agent write can wait for me.

**Acceptance Criteria:**

**Given** `add-note` in `propose` mode
**When** it runs
**Then** an `add_observation` proposal holds the target entity and the note text; nothing is written until accepted, and the card shows the full text before acceptance as untrusted content (plain text, no clickable links, no markdown rendering)

**Given** `link-contacts` in `propose` mode
**When** it runs
**Then** a `new_relation` proposal is queued with Provenance; accepting creates the relation as the user's decision

**Given** `remove-relation` with `ended_on` in `propose` mode
**When** the relation is a temporal type (employment or education class) and the date is between `valid_from` and today
**Then** an `end_relation` proposal shows the relation and the end date; accepting ends it
**And** structural relations (`has_email`, `has_phone`, `tagged_with`) and out-of-range dates are `refused` with `invalid` (AD-23)

**Given** the catalog
**When** this story lands
**Then** every write-class tool except `record-interaction` (78.1) has its proposal kind

**Given** a call to a name that is not in the catalog served to the host, including `merge-contacts` and `delete-contact`
**When** Agent Activity (71.6) renders the refusal
**Then** it reads "{host} tried {tool} — not available to assistants", with reason `not_available_to_hosts`

_Covers: FR-10 (notes, relations, ending a relation); AD-23._

### Story 77.6: Every suggestion kind has exactly one handler, with before-values recorded

_New 2026-10-05 (was draft 71.1). Lands first in Epic 77._

As a user,
I want approving any suggestion to do exactly what it says and stay reversible,
So that an unusual suggestion can never create a stray contact.

**Acceptance Criteria:**

**Given** the single Cut 1 rebuild migration (AR-20)
**When** it runs
**Then** `ai_suggestions` accepts the agent kinds (`new_contact`, `update_contact`, `add_observation`, `new_relation`, `end_relation`, `interaction`, and the envelope-derived kinds the Agent Sensor produces), `ai_suggestion_audit` gains `before_json`, and `contact_interactions` accepts the `agent:<host_id>` source
**And** no other story rebuilds those tables (AD-23) — _amended by owner decision 2026-11-24: "those tables" are the three suggestion tables above; `contact_interactions.source` has no CHECK, so it accepts the agent source without a rebuild (a test proves it)_

**Given** a closed union of suggestion kinds
**When** the code compiles
**Then** each kind maps to exactly one applier, checked exhaustively
**And** approving a kind with no applier throws, replacing the fallback to Contact in `mapSuggestionTypeToEntityType`

**Given** any approval
**When** it runs through `SuggestionWorkflowService`
**Then** one transaction reads the before-values, runs the applier, and records the action, the `entity_id` of each row created or changed, and `before_json` on the audit row (AD-24)
**And** for agent proposals the actor is `agent:<host_id>` in `created_by` / `updated_by`

**Given** an approval commits
**When** the change is delivered
**Then** a `suggestion` change is emitted through the port, alongside the entity changes the applier made
**And** existing console approvals behave as before and their tests pass

_Covers: AR-14, AR-17, AR-20; AD-23, AD-24._

### Story 77.7: Assistants propose merges

_New 2026-10-05 (was draft 71.6)._

As a user,
I want my assistant to flag likely duplicates for me,
So that cleanup gets easier while merging stays my decision.

**Acceptance Criteria:**

**Given** a host whose merge line is on (Propose)
**When** it calls `propose-merge` for two candidate entities
**Then** a pending group is created or reused in `duplicate_groups` with `detection_method = 'agent:<host_id>'`, scored by the canonical dedup configuration, and it appears in the console's Duplicates review

**Given** a host whose merge line is off (the default)
**When** it calls `propose-merge`
**Then** the call returns `TOOL_OFF`
**And** no grant makes merge direct

**Given** the user merges in the console
**When** the merge commits
**Then** pending agent proposals that target the loser are archived

**Given** the profiles
**When** the catalog is rendered
**Then** `propose-merge` is in the full profile only

**Given** ADR-013
**When** this story lands
**Then** it records the migration path for former `merge-contacts` users: `find-duplicates` plus `propose-merge`

_Hand-over from 77.6 (owner decision 2026-11-24): `duplicate_groups.detection_method` has a CHECK (`vector`, `fuzzy`, `manual`) that rejects `agent:<host_id>`; this story owns that table's rebuild._

_Covers: FR-10 (`propose-merge` override), AR-15; AD-23._
