---
epicNumber: 75
title: 'Sources Report What They Saw'
status: 'draft'
program: 'evidence-ledger'
programFile: './program-evidence-ledger.md'
sourceFile: '_bmad-output/planning-artifacts/epics-evidence-ledger.md@f41f55a07'
shardedAt: '2026-10-08'
---

## Epic 75: Sources Report What They Saw

Each producer stops passing a model's number and reports observations through `recordFact`. One story per producer; each lands on its own and removes its own entries from the 74.11 baseline. Depends on Epic 74; story 75.7 additionally depends on Stories 77.4 and 77.6 (and 79.1 for auto-approved writes) of `epics-assistant-front-end.md`.

**Numbering:** 75.5, 75.6 and 75.10 moved to the Deferred section on 2026-10-03 with FR-EL18 / FR-EL19. Their numbers are retired, not reused. When Epic 75 closes, the 74.11 baseline holds exactly the four deferred sites: `DuplicationAnalysisService`, `EntityExtractionService`, `SenderClassificationService`, `ContactClassifier`.

### Story 75.1: LinkedIn captures say what the profile showed

As a user capturing a LinkedIn profile,
I want the suggestion to say it came from the profile I opened myself,
So that I can tell a first-hand capture from a guess.

**Acceptance Criteria:**

**Given** a capture from the Chrome extension or the embedded tab
**When** its fields reach the ledger
**Then** each field carries `linkedin.own-session-capture` field evidence, and the capture records once, as identity evidence for its source, `profile.email-match` when the profile lists an address already on the record, `linkedin.employer-and-name` when both match, or `employer-only` when only the employer matches (FR-EL15, FR59)
**And** a capture opened from the contact's own page counts as the user tying the source to the contact, so its field entries are primary; a capture matched to a contact only by `employer-only` is not, and its values band no higher than `PROBABLE`

**Given** `LinkedInProfileLLMExtractor` and `CareerHistoryBackfillService`
**When** they produce a field or a relation
**Then** no model-reported confidence is persisted in provenance, relation properties or the suggestion row, and their 74.11 baseline entries are removed

**Given** a captured field that differs from a value the user entered
**When** it is recorded
**Then** it is refused as human-owned and the record is unchanged (74.4)

**Given** the shared extractor is edited
**When** the PR is prepared
**Then** the extension bundle is regenerated and the bundle-sync check passes

**Given** the method string
**When** rows are written
**Then** it is a stable versioned value (`linkedin_capture_v2`)

_Covers: FR-EL15, FR59._

### Story 75.2: Email and calendar suggestions cite the reply, the signature or the meeting

As a user,
I want suggestions from my mail and calendar to name what was actually seen,
So that "from Gmail" becomes "they replied from this address".

**Acceptance Criteria:**

**Given** a contact replied from an address
**When** the sender is recorded as a source
**Then** `email.thread-reply` is recorded as identity evidence for that source, with the message id as source reference, and it establishes identity alone (FR-EL2)

**Given** a title or company read from a sender's own signature
**When** it is proposed
**Then** it carries `email.signature-block` field evidence, primary only when the sender's identity verdict passes, and the `detail` is a derived statement with a date, never a quoted body line (FR-EL27)

**Given** a shared calendar event
**When** the attendee is recorded as a source
**Then** `calendar.meeting-attendance` is recorded as supporting identity evidence; on its own it does not make a field entry primary

**Given** the Epic 46 and Story 55.4 workflows and the retained header-scan paths
**When** they write
**Then** they go through `recordFact`, and their baseline entries are removed (FR-EL16)

**Given** Gmail metadata scope only
**When** a signature is not available
**Then** no `email.signature-block` evidence is fabricated; the fact rests on what was observed or is not recorded

_Covers: FR-EL16 (email and calendar kinds)._

### Story 75.3: Job-change hints show both sides of the disagreement

As a user,
I want a suspected job change to show what my record says and what the new source says,
So that it is presented as a disagreement to settle, not a fact.

**Acceptance Criteria:**

**Given** the email-domain job-change heuristic (`JobChangeHintService`)
**When** it fires
**Then** it records a `PROPOSED` employer fact with a `contradiction` entry plus the evidence it observed, with no constant 0.6 confidence, so the field's survivorship outcome is `needs_manual` and the held card shows both sides (FR-EL16, 74.8)

**Given** the DMA snapshot diff (Story 59.3)
**When** it finds a changed employer or title
**Then** it records `dma.snapshot-field` evidence on the new value with no `contradiction`, because a newer snapshot is a change (FR-EL4); in this epic the fact is `PROPOSED` and nothing edits the record; Epic 76 decides automatic application (FR80 as amended)

**Given** existing `job_change` suggestions
**When** they render
**Then** they keep their type and their card, now with band and rationale (Epic 46 / 55.6 / 59.3 contract)

**Given** a `(contact, sender_domain)` pair the user suppressed before
**When** the heuristic would fire again
**Then** it stays suppressed, through the ledger's dismissal memory or the compatibility reader

_Covers: FR-EL16 (job-change and DMA diff), FR80._

### Story 75.4: Imported fields name the card, file or snapshot they came from

As a user syncing Apple Contacts or importing a file,
I want each imported field tied to the record it came from,
So that source strength is judged the same way everywhere.

**Acceptance Criteria:**

**Given** an Apple Contacts, CSV or DMA snapshot field
**When** it is tapped into the ledger
**Then** it carries one `apple.card-field`, `csv.import-field` or `dma.snapshot-field` entry with the source-record id as source reference (FR-EL17)

**Given** survivorship source priority `manual > apple > linkedin > gmail`
**When** evidence weights for these kinds are set
**Then** a test asserts the two orderings agree, so the ledger and survivorship never rank two sources oppositely

**Given** a changed field on an Apple card
**When** the sync detects it
**Then** it is surfaced through `recordFact` and the user sees it as a proposal or a held fact (FR48)

**Given** a bulk import or sync of thousands of fields
**When** it runs
**Then** the tap batches within the engine's transaction boundaries, one failing field does not abort the batch, and the sync's existing performance tests stay within budget

**Given** the sync engine's source scoping (Story 54.0)
**When** the tap reads source records
**Then** it reads by `(source, remote_id)`

_Covers: FR-EL17, FR48._

### Story 75.7: Agent writes say which agent, and never overwrite what I entered

As a user who lets an AI agent add and update contacts,
I want an agent's values to go through the same rules as every other source,
So that an agent can add what is missing but cannot replace what I entered or verify a fact on its own word.

**Acceptance Criteria:**

_Amended 2026-10-05 (sprint-change-proposal-2026-10-05.md): under AD-23/AD-24 agent writes are proposals, so agent field values reach the graph only through the `new_contact` / `update_contact` appliers on approval (console or `direct` auto-approval)._

**Given** an approved `new_contact` or `update_contact` agent proposal (Stories 77.4, 77.6 in `epic-77-agents-propose-i-decide.md`)
**When** its applier runs
**Then** each field value is recorded through `recordFact` with `agent.user-request`, `agent.pasted-content` or `agent.host-connector` evidence, carrying the agent id, session and command as identifiers in the source reference; `detail` is rendered by PersonalFLOW from a template and the agent supplies no free text (FR-EL20, FR-EL27, Assistant PRD FR-8)
**And** a static test finds no agent command writing a contact field by any other path

**Given** an agent `update-contact` on a field the user entered or pinned
**When** it runs
**Then** that field is refused as human-owned and unchanged, the other fields in the same call are processed, and the response tells the agent which fields were refused and why

**Given** an agent `update-contact` on a field that holds a source-provided value
**When** it runs
**Then** the agent's value is `PROPOSED` for the user, not applied — agent evidence is never primary, so it cannot band `VERIFIED` (asserted for every agent kind alone and in combination)

**Given** an agent `add-contact`
**When** the contact is new
**Then** the contact is created as today and each supplied field has a ledger row with agent evidence, so the badge on the contact page names the agent (74.9)
**And** a `duplicates_found` response still creates nothing

**Given** a value the user dismissed
**When** an agent supplies it
**Then** it is refused by dismissal memory (Assistant PRD FR-25)

**Given** the agent's response envelope
**When** fields were proposed or refused rather than applied
**Then** it reports per field `applied`, `proposed` or `refused` with a stable code, so an agent does not report success for a value that is waiting in the Inbox — the code list is owned by Story 77.1 (`src/mcp/catalog/writeResults.ts`, epics-assistant-proposals.md decision 3, 2026-10-03)

**Given** session undo of auto-approved agent proposals (Story 79.1)
**When** it runs after this story
**Then** it reverses the ledger rows recorded with each reverted proposal along with the field values

**Given** an agent write
**When** its proposal is applied
**Then** `recordFact` runs in the Ledger Process on the single writer (AD-2, AD-14); the stdio proxy never reaches it

**Given** pasted content
**When** `detail` is rendered
**Then** it comes from the template ("from pasted content, session 4f2a") and never quotes the pasted text, and an agent call that supplies its own detail text is rejected (FR-EL27)

**Depends on:** Stories 77.6 (one applier per proposal kind) and 77.4 (contact kinds), and Story 79.1 for auto-approved writes — in `epic-77-agents-propose-i-decide.md` and `epic-79-trusted-agent-direct-writes.md`. Not startable before 77.4. _(Was "Epics 69–70"; that dependency no longer holds under AD-23/AD-24, 2026-10-05.)_

_Covers: FR-EL20; Assistant PRD FR-4, FR-5, FR-8, FR-25 (ledger side; the propose entry point is Epic 77)._

### Story 75.8: Private categories of information never reach a record

As a privacy-conscious user,
I want health, politics, religion and similar details dropped even when a source volunteers them,
So that my CRM holds business context and nothing I would not want kept.

**Acceptance Criteria:**

**Given** an extraction or proposal containing special-category data — health, political opinion, religion, sexual orientation, ethnicity, trade-union membership
**When** it passes the validator
**Then** that content is dropped before it reaches the ledger, a field or an observation (FR-EL26)

**Given** content outside business context (anything other than name, title, employer, tenure, seniority, public profile, public news)
**When** it is validated
**Then** it is dropped the same way

**Given** a drop
**When** it is audited
**Then** the entry records that a drop happened and the producer method, and never the content or a hash of it

**Given** the validator
**When** it runs
**Then** it is a deterministic rule on the write path and does not depend on a model following a prompt instruction; prompt-level instructions may exist in addition

**Given** every producer story in this epic that writes through `recordFact`
**When** it writes
**Then** it passes through the validator, with one test per producer using a fixture that volunteers a special-category detail

**Given** a legitimate business value that resembles a category term (an employer in healthcare, a title at a union or a political body)
**When** it is validated
**Then** it is kept, with fixtures pinning these cases

_Covers: FR-EL26._

### Story 75.9: People I mention in chat are kept for what I said

As a user adding contacts through the AI chat,
I want what the chat extracts judged by what my message contains,
So that the chat follows the same rule as every other source.

**Acceptance Criteria:**

**Given** the extraction prompt in `ChatEnhancedExtraction`
**When** it is rewritten
**Then** it no longer asks the model for a `confidence` number, and the parsed type has no such field

**Given** an entity extracted from a chat message
**When** `ChatExtractionService` decides what to offer
**Then** it uses the fields actually present in the user's message; nothing is thresholded on a model-reported number

**Given** a model reply that still includes a `confidence` key
**When** it is parsed
**Then** the key is ignored

**Given** the chat confirmation flow
**When** the user confirms an extracted contact
**Then** the values are written as the user's own decision (`manual` source), as today — the user typed and confirmed them

**Given** `ChatExtractionService`'s duplicate-match threshold
**When** the gate runs
**Then** it is untouched and not flagged: it is a computed match score, not a model's self-assessment

**Given** the chat extraction tests and the prompt eval harness
**When** they run
**Then** extraction outcomes on the existing fixtures are unchanged or the differences are listed in the PR

**Given** the file
**When** the story lands
**Then** its baseline entry is removed

_Covers: NFR-EL4 (chat extraction site)._
