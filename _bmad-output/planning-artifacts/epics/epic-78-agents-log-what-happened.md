---
epicNumber: 78
title: 'Agents Log What Happened'
status: 'draft'
program: 'assistant-front-end'
programFile: './program-assistant-front-end.md'
sourceFile: '_bmad-output/planning-artifacts/epics-assistant-front-end.md@f41f55a07'
shardedAt: '2026-10-08'
---

## Epic 78: Agents Log What Happened

An assistant logs a conversation with its topic and next step, and passes on mail headers it saw through its own connector, so recency, contact frequency, tag suggestions and job-change hints keep working without PersonalFLOW reading a mailbox.

**Depends on:** 77.6, 77.1.

### Story 78.1: Log a conversation with its topic and next step

_Amended 2026-10-05 (AD-24, HANDOVER): the content is an `interaction` observation plus a metadata-only signal row — no new columns — and it is embedded like other observations. This reverses decision 4 of the superseded Assistant Proposals program._

As Alex, a BD lead who tells my assistant what happened in a call,
I want the interaction recorded with a short topic and next step,
So that "log that Ravi introduced me to their CTO" lands on Ravi's timeline without data entry.

**Acceptance Criteria:**

**Given** `record-interaction` (shipped name, D2) for an existing contact
**When** it is validated
**Then** it accepts date, channel, and optional `topic` (single line, ≤ 120 characters) and `next_step` (single line, ≤ 200); longer or multi-line values are `refused` with `invalid`

**Given** `propose` mode
**When** called
**Then** an `interaction` proposal is queued with date, channel, topic, next step and Provenance, and the card renders them

**Given** an `interaction` proposal is approved (in the console or automatically under Direct)
**When** the applier runs
**Then** in one transaction it creates an observation with `observation_type = 'interaction'`, observer `agent:<host_id>`, holding channel, topic and next step
**And** it writes a metadata-only `contact_interactions` signal row with `source = 'agent:<host_id>'` and `source_ref` = the observation id (FR-6, AD-24)
**And** `contact_interactions` gains no topic, next-step or provenance column; the agent source comes from 77.6's migration

**Given** the contact timeline
**When** it renders the interaction
**Then** it shows date, channel, topic and next step with "via {host}" (FR-6, FR-8)

**Given** interaction observations
**When** embedding jobs run
**Then** they are embedded like other observations [OPEN: revisit when the FR-17 golden prompts run; if brief-me or search precision drops, restrict embedding to non-agent observations or cap them per contact]

**Given** a host reading the contact
**When** redaction or the read scope applies
**Then** interaction observations are filtered like any other observation

**Given** rows written directly by the shipped `record-interaction` (`source: 'agent'`)
**When** they are read
**Then** they stay as they are, shown as "via an assistant (before upgrade)"

**Given** the shipped `triage-inbox` prompt and the Skill
**When** they describe logging
**Then** they say logged interactions may wait for approval

**Given** the ledger is not running
**When** called
**Then** the proxy returns `LEDGER_NOT_RUNNING`

_Covers: FR-6, FR-8 (timeline), AR-18; AD-24._

### Story 78.2: See how often I am in touch with someone

_Kept 2026-10-05 (already reads signal rows from every source, as AD-24 requires)._

As a user,
I want PersonalFLOW to know how often I talk to each contact, from my calendar and from what my assistant logs,
So that the graph shows my real relationships after Gmail is gone.

**Acceptance Criteria:**

**Given** `contact_interactions` rows from any source (agent, calendar, gmail)
**When** a contact's frequency is computed
**Then** it is the count of distinct interactions in a trailing 180-day window, with the window in one config constant

**Given** graph views
**When** an edge between the user and a contact renders
**Then** its weight reflects that frequency, with a legend entry in text (FR-6)

**Given** a contact with no interactions
**When** rendered
**Then** the edge uses today's default weight

**Given** 10 000 contacts
**When** the graph loads
**Then** frequency comes from one grouped query served by the existing `(contact_id, occurred_at)` index, verified with `EXPLAIN QUERY PLAN`, and the graph load budget is unchanged

_Covers: FR-6 (frequency signal)._

### Story 78.3: My agent passes on mail headers it saw

_Amended 2026-10-05 (AD-23, AD-22): the Agent Sensor also implements `IScanCapablePlugin`; every write it causes is an agent proposal with a ledger-minted `source_ref`. Content merged with the 2026-10-04 draft's "Agent Sensor receives envelopes" story._

As a user whose assistant reads my mail through its own connector,
I want it to hand PersonalFLOW the headers of messages it saw,
So that tag suggestions and job-change hints keep working without PersonalFLOW reading my mailbox.

**Acceptance Criteria:**

**Given** the Agent Sensor plugin
**When** the app boots
**Then** it is registered in `PluginRegistry` and implements `IEmailHeaderEmittingPlugin` and `IScanCapablePlugin`, alongside Gmail until Epic 85
**And** it receives its capabilities through `PluginContext` and constructs no core service (AD-7, AD-8); the Agent Surface itself implements no plugin contract

**Given** `emit-envelope` with `from`, `to[]`, `date` and `subject_hash`
**When** called
**Then** the dispatcher reaches the Sensor through a pack service (AD-22), and the Sensor emits it in the shape the Gmail plugin emitted, so `EmailMetadataTagWorkflow` and `JobChangeHintService` run unchanged (FR-7)

**Given** an envelope whose sender domain contradicts a contact's current company
**When** processed
**Then** a job-change suggestion is produced exactly as on the Gmail path

**Given** any write the Sensor causes — tag link, interaction or job-change hint
**When** it is produced
**Then** it is an `agent:<host_id>` proposal with a `source_ref` minted by the ledger, never supplied by the agent and never a direct write with `source: 'gmail'` (AD-23)

**Given** any envelope field
**When** stored or logged
**Then** no subject text exists anywhere — the input schema has no subject field, only a hash of fixed format — and logs carry no full address

**Given** `emit-envelope`
**When** its mode is evaluated
**Then** it is a `propose-only` tool: `off` refuses it with `TOOL_OFF`; otherwise it only produces proposals

**Given** the same envelope twice
**When** processed
**Then** the workflows' existing idempotency holds and no suggestion is duplicated

**Given** the ledger is not running
**When** called
**Then** the proxy returns `LEDGER_NOT_RUNNING`

_Covers: FR-7, FR-26 (Sensor introduced), AR-19; AD-22, AD-23._
