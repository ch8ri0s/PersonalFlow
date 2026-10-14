---
stepsCompleted: [1, 2, 3, 4]
epicCount: 3
storyCount: 10
baselineNote: 'Re-based 2026-10-03 after origin/dev was merged into the working branch (3f63803f3): propose-contact, record-interaction and the triage-inbox prompt already ship (dffda3365, 2026-09-21).'
program: 'assistant-proposals'
status: superseded # 2026-10-05 by epics-assistant-front-end.md (sprint-change-proposal-2026-10-05.md); body kept as history
epicNumberCeiling: 76 # verified 2026-10-03: epics/index.md (76), sprint-status.yaml (76), git log --all --grep=epic- (65); 63 and 68 are retained gaps — first new epic is 77
scope: 'Assistant Front-End PRD section 4.2 only (FR-4 to FR-10). Sections 4.1, 4.3–4.9 are out of scope for this run.'
inputDocuments:
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-09-08/prd.md
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-09-08/addendum.md
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md
  - _bmad-output/planning-artifacts/architecture.md
  - _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md
  - docs/architecture-decisions/ADR-013-external-agent-surface.md
  - docs/05-implementation/2026-05-19-mcp-exposed-kg-security-spec.md
  - _bmad-output/planning-artifacts/archive/epics-ai-agent-cli.md
  - _bmad-output/planning-artifacts/epics/program-evidence-ledger.md
uxContractNote: 'No DESIGN.md / EXPERIENCE.md spine exists; the legacy ux-design-specification.md is the UX contract for this run.'
---

# PersonalFlow - Epic Breakdown — Assistant Proposals program

> **SUPERSEDED 2026-10-05.** This program was reconciled with AD-21..AD-28 by `sprint-change-proposal-2026-10-05.md` (bmad-correct-course, approved by Olivier). The canonical document for Epics 77–79 is now **`epics-assistant-front-end.md`**. The body below is kept as history and is no longer edited; where it disagrees with the canonical document, the canonical document wins. Do not implement from this file.

### Story disposition (2026-10-05)

| Story | Verdict                                                         | Hinges on           | Now  |
| ----- | --------------------------------------------------------------- | ------------------- | ---- |
| 77.1  | amended                                                         | AD-23, AD-24, AD-21 | 77.1 |
| 77.2  | amended (light)                                                 | AD-22               | 77.2 |
| 77.3  | amended (light)                                                 | AD-23, AD-22        | 77.3 |
| 77.4  | amended                                                         | AD-23, AD-24        | 77.4 |
| 77.5  | amended                                                         | AD-23               | 77.5 |
| 78.1  | amended — content is an observation plus a signal row, embedded | AD-24, HANDOVER     | 78.1 |
| 78.2  | kept                                                            | AD-24               | 78.2 |
| 78.3  | amended                                                         | AD-23, AD-22        | 78.3 |
| 79.1  | amended — undo from `before_json`                               | AD-24               | 79.1 |
| 79.2  | amended — per host, per tool                                    | AD-25, AD-23        | 79.2 |

New in the canonical document: 77.6 (one applier per kind, `before_json`, the single Cut 1 migration) and 77.7 (`propose-merge`).

### Requirement and decision disposition (2026-10-05)

| Item                                                                 | Disposition                                            | Hinges on       | Now               |
| -------------------------------------------------------------------- | ------------------------------------------------------ | --------------- | ----------------- |
| FR-4 … FR-10                                                         | PRD requirements; mapped in the canonical coverage map | —               | 77, 78, 79, 69.3  |
| FR-AP1 (stamp)                                                       | amended — `{ host_id, session_id, tool, origin, at }`  | AD-24           | 77.1              |
| FR-AP2 (propose default)                                             | amended — per-host, per-tool mode                      | AD-25           | 71.3, 77.1        |
| FR-AP3 (writes honour propose)                                       | amended — direct = auto-approval                       | AD-23, AD-24    | 77.4, 77.5        |
| FR-AP4, FR-AP5, FR-AP6                                               | kept                                                   | AD-23           | 77.3, 77.2 (CA-4) |
| FR-AP7 (interactions in `contact_interactions` only, never embedded) | replaced                                               | AD-24, HANDOVER | 78.1              |
| FR-AP8 (Agent Sensor; `record-interaction` not renamed)              | kept                                                   | AD-23 (D2)      | 78.3              |
| FR-AP9 (undo on 71.7 records)                                        | replaced — `before_json`                               | AD-24           | 79.1              |
| FR-AP10, FR-AP11, FR-AP13                                            | kept                                                   | AD-23, NFR-8    | 79.2, 77.5, 69.3  |
| FR-AP12, FR-AP14                                                     | kept                                                   | —               | 77.1 (CA-5, CA-6) |
| FR-AP15 (`APP_REQUIRED`)                                             | amended — `LEDGER_NOT_RUNNING`                         | AD-21           | 70.5              |
| Decision 1 (merge and delete off the surface)                        | amended — `propose-merge` exists                       | AD-23           | 77.7              |
| Decision 2 (write level per command, per agent)                      | replaced                                               | AD-25           | 71.3, 71.4        |
| Decision 4 (interactions never embedded)                             | reversed                                               | AD-24           | 78.1              |
| Decisions 3, 5, 6                                                    | kept                                                   | —               | 77.1; 79; 70.5    |

## Overview

This document provides the epic and story breakdown for **proposal-first agent writes** in PersonalFlow: section 4.2 of the Assistant Front-End PRD (2026-09-08), FR-4 to FR-10. Agents propose; the user decides. An Assistant Host posts contacts, batches of contacts, Interactions and Envelopes into the Suggestions Inbox; every agent write carries Provenance; the user can undo everything one agent session wrote directly.

**Why this program exists.** Epics 69–73 (AI Agent CLI) were authored from ADR-013, the MCP security spec and the Spark analysis. They never cite the Assistant PRD, and they deliver **direct** agent writes. Story 75.7 (Evidence Ledger) recorded the result as a gap on 2026-10-03: the PRD's propose-rights flow has no epic.

**Not starting from zero.** A first slice already ships on dev (dffda3365, 2026-09-21, merged into the working branch 2026-10-03): `propose-contact` queues one person through the Gmail scan's `ContactSuggestionPipeline` (noise filter, pending and dismissed dedup), stamped `source_context: 'mcp-agent'`, and never creates a contact; `record-interaction` writes an email, meeting, call or message straight to `contact_interactions`, idempotent per `source_ref`, with no content; a `triage-inbox` prompt chains them. Missing against the PRD: which agent and from what origin, fuzzy duplicate detection, batches, topic and next step, "ask me first" for every other write command, envelopes, session undo.

**Baseline (verified in code and planning on 2026-10-03; do not re-plan).**

| Capability                                                                                                                                        | Where                                                                                         | Status  |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------- |
| MCP write tools `addContact`, `updateContact`, `addNote`, `linkContacts`, `removeRelation`, `mergeContacts`, `deleteContact` — all write directly | `src/mcp/plugins/*/tools/`                                                                    | shipped |
| `propose-contact` (one person, queued, `source_context: 'mcp-agent'`, returns `proposed` / `already_contact` / `already_pending_or_dismissed`)    | `src/mcp/plugins/contacts/tools/proposeContact.ts`                                            | shipped |
| `record-interaction` (direct write to `contact_interactions`; type email / meeting / call / message; source agent / gmail / calendar; no content) | `src/mcp/plugins/contacts/tools/recordInteraction.ts`                                         | shipped |
| Calendar sync records meeting interactions in the same table                                                                                      | `CalendarSyncService.ts:263`                                                                  | shipped |
| Master gate `mcp_enabled` + per-category consent read / write / delete                                                                            | `src/mcp/consent.ts`, ADR-013 amendment 2026-07-17                                            | shipped |
| Suggestions Inbox: `ai_suggestions(suggestion_type, payload, confidence, status, source_context)`, approve / dismiss / defer / bulk               | `src/repositories/aiSuggestion/*`, `SuggestionApprovalServiceFacade`, `pages/Suggestions.tsx` | shipped |
| Dismissed-email blocklist                                                                                                                         | `SuggestionBlocklistService`                                                                  | shipped |
| Envelope contract `IEmailHeaderEmittingPlugin`, `IScanCapablePlugin`, `emailHeaderEmitter.ts`                                                     | `src/plugins/core/`                                                                           | shipped |
| `contact_interactions` table, `entities.last_interaction`                                                                                         | migrations `20260713010000`, `20260713050000`                                                 | shipped |
| Job-change hint from sender domain                                                                                                                | `JobChangeHintService` (Story 55.6)                                                           | shipped |
| Agent command catalog without merge and delete; one enforcement wrapper; per-command write level (FR-AG33) with Off default and grandfathering    | Epic 69 (69.3–69.5, 69.9), amended 2026-10-03                                                 | backlog |
| Commands run in the live app over a local socket                                                                                                  | Epic 70                                                                                       | backlog |
| Agent identity, per-agent consent, per-agent write-level overrides, revocation, audit entry shape, Activity feed, per-entry undo records          | Epic 71 (71.1–71.7), amended 2026-10-03                                                       | backlog |
| `recordFact` write path, agent evidence kinds, agent values never band `VERIFIED`                                                                 | Epic 74, Story 75.7                                                                           | backlog |

## Requirements Inventory

Numbering: the seven PRD requirements keep their PRD ids (`FR-4` … `FR-10`). Requirements this run derives from the PRD's consequences, the addendum and the conflicts below are program-scoped (`FR-AP*`, `NFR-AP*`, `UX-DR-AP*`). Each cites its source.

### Functional Requirements

**From the Assistant PRD, section 4.2 (verbatim intent, consequences as testable clauses):**

- FR-4 Propose contact: an Assistant Host with propose rights can submit one contact (name, email, company hint, note) as a Proposal. The Proposal appears in the Suggestions Inbox with the contact type, the inferred company and Provenance. A Proposal whose duplicate score against an existing contact reaches the review threshold (0.65 in `DeduplicationConfig.ts`) is shown as "possible duplicate of X", not created blind.
- FR-5 Propose batch: a host can submit up to 500 contacts in one call and receives per-item `accepted` / `duplicate` / `rejected` results. Items whose email is on the dismissed blocklist are rejected with reason "dismissed". 200 items complete in under 5 seconds on the reference machine.
- FR-6 Add interaction: a host can record an Interaction (contact, date, channel, topic, next step) for an existing contact. With propose rights it lands as a Proposal; with Direct Write it lands on the timeline, shown with Provenance "via {host}". Interaction counts, together with calendar attendance, feed the contact frequency signal previously derived from email headers, exposed as a relationship edge weight in graph views.
- FR-7 Emit envelope: a host can emit an Envelope (`from`, `to[]`, `date`, `subject_hash`) into the Agent Sensor so the tag-link and job-change workflows keep running without the Gmail scan. A sender domain that contradicts the contact's current company produces a job-change suggestion exactly as the Gmail path did. Subject text is never stored, only its hash.
- FR-8 Provenance on every agent write: every write from the Agent Surface stores host, session, tool and origin (`user_request` / `pasted_content` / `host_connector`). The Inbox can be filtered to "from agents". Provenance is visible on the contact detail page for agent-sourced fields.
- FR-9 Undo an agent session: the user can revert all Direct Writes made under one host session from the Agent Activity panel. Prior values are restored for fields the session updated; entities the session created with no later user edits are removed. Entities the user edited afterwards, and Proposals the user accepted, are listed as "kept" in the undo summary, never silently reverted.
- FR-10 Direct Write per tool: the user can grant Direct Write for a specific tool on a specific host; default off. With Direct Write off, a write tool returns "queued as proposal" and the Inbox receives the item. Merge and delete are not on the Agent Surface at all; a call to an unknown tool name is refused and logged with reason "not available to hosts". Ending a relation with an end date is a history-preserving write and follows the same propose-or-direct rule.

**Derived for this program:**

- FR-AP1 (addendum §G): the Provenance stamp is `{ host, session_id, tool, origin, at }`, stored with the proposal payload and, on acceptance, carried to the created entity's source record and — where Epic 74 has shipped — to the ledger rows of its fields as agent evidence.
- FR-AP2 (PRD FR-10 / FR-12; decision 2): the write level itself — `off` / `propose` / `direct`, per command, global then per agent — is **delivered by Epics 69 and 71** (FR-AG33, amended 2026-10-03). This program gives commands their proposal paths and moves the code default for every command that has one from `off` to `propose`, so an enabled, approved agent asks first unless the user chose otherwise. Redaction Rules and Summaries Only (PRD FR-13) stay out of scope.
- FR-AP3 (PRD FR-10 consequence): the existing write commands (`add-contact`, `update-contact`, `add-note`, `link-contacts`, `remove-relation` with an end date) honour the write level: at `propose` they create a Proposal and return a stable "queued as proposal" result with the proposal id; at `direct` they behave as Epics 69–71 specify.
- FR-AP4 (PRD FR-4/FR-5, addendum §I.3): `propose-contact` (shipped) and `propose-batch` (new) never write the graph, whatever their level; `propose` and `direct` behave the same for them, `off` refuses.
- FR-AP5 (PRD FR-5): the batch result is positional, one result per input item, each with a stable code (`accepted`, `duplicate` with the existing entity id, `rejected` with a reason from a closed list: `dismissed`, `invalid`, `over_limit`); one bad item never fails the batch.
- FR-AP6 (PRD FR-4, UJ-1): the company for a proposed contact is inferred from the email domain or the company hint and shown on the card; accepting creates or links the company in the same action.
- FR-AP7 (PRD FR-6, Q3; decision 4): an agent Interaction is stored in `contact_interactions` only — never as a note or observation, so nothing an agent writes enters search or embeddings. `record-interaction` gains optional `topic` (≤ 120 characters) and `next_step` (≤ 200), one line each.
- FR-AP8 (PRD FR-7, addendum §I.5): the **Agent Sensor** is an in-bound plugin implementing `IEmailHeaderEmittingPlugin`; `emit-envelope` calls into it; the Agent Surface itself implements no plugin contract. The PRD's `add-interaction` is the shipped `record-interaction`; it is not renamed.
- FR-AP9 (PRD FR-9, Story 71.7): session undo is built on the per-write undo records Story 71.7 creates, keyed by `session_id`; it adds no second snapshot mechanism.
- FR-AP10 (PRD FR-9, §8.2): **Write directly** cannot be newly selected for any command on any agent until session undo is available in that build ("Undo per session exists before any Direct Write is grantable"). A `direct` level grandfathered by Story 69.5 is kept and labelled, and can only be lowered.
- FR-AP13 (PRD FR-10; decision 1): `merge-contacts` and `delete-contact` are not in the catalog served to any agent on any surface; merge and delete remain in the app only. `remove-relation` only ends a relation with a date. **Delivered by Story 69.3** (amended 2026-10-03).
- FR-AP14 (decision 3): every agent write returns, per field or per item, one of `applied`, `proposed`, `refused` with a reason from a closed list; an agent is never told a value was written when it is waiting in the Inbox.
- FR-AP11 (PRD FR-10, UJ-4): a call to a command name that is not in the catalog served to that host is refused with reason "not available to hosts" and appears in Agent Activity.
- FR-AP12 (PRD FR-8, UJ-4): origin is declared by the host per call and defaults to the least trusted value (`pasted_content`) when absent; it is displayed, never used to raise trust.
- FR-AP15 (decision 6): proposals, batches, interactions and envelopes need the running app; with the app closed they are refused with `APP_REQUIRED` (FR-AG2) like every other write command. No spool.

### NonFunctional Requirements

- NFR-AP1 (PRD FR-5): `propose-batch` of 200 items completes in under 5 seconds on the reference machine; 500 items do not block the main-process event loop beyond the Epic 70 budget (FR-AG31).
- NFR-AP2 (PRD 4.3 feature NFR, assumptions index): write-category commands, proposals included, are rate-limited per host at 20 per minute unless the security spec's figure differs; a batch counts as one call and is bounded by its 500-item limit.
- NFR-AP3 (PRD §8.2): content a host read (mail, pasted text) is untrusted. No proposal path may write the graph, trigger a merge, or run a workflow that writes the graph before the user accepts.
- NFR-AP4 (PRD FR-7): an Envelope stores no subject text; logs and audit entries carry no full email address (PII-log substring rule).
- NFR-AP5 (AD-2, AD-14): proposals, interactions and envelopes are written by the single writer in the main process; the headless and MCP processes only forward.
- NFR-AP6 (AD-4/5/6): new IPC channels are factory-registered, Zod-validated, snake_case behind the bridge, `ServiceResult` at the boundary.
- NFR-AP7 (CLAUDE.md): all user-facing strings are i18n keys (en/fr); new dialogs carry `DialogDescription`; icon-only buttons carry `aria-label`.
- NFR-AP8 (ADR-014): diff coverage ≥ 80 % on changed lines; every new repository class has a test.
- NFR-AP9 (PRD SM-2): accepted / dismissed counts for agent Proposals are computable locally from the Inbox and Agent Activity; no telemetry.

### Additional Requirements

- ADR-013 is **Proposed**, and its 2026-07-17 amendment implemented per-category consent with merge as a write. The PRD reverses three points (per-tool instead of per-category, no restart, merge and delete off the surface). Q11 is answered by decisions 1–2 below, and the ADR is amended by Story 69.4 (consent model) and Story 77.1 (the meaning of `propose`).
- AD-18 / ADR-013: the Agent Surface consumes services, never repositories or `IDatabaseAccess`.
- AD-7 / AD-8: the Agent Sensor receives host capabilities through `PluginContext`; it constructs no core service.
- AD-10: proposals keep "confirm before graph write" as the default; Direct Write is an explicit per-tool, per-host opt-in.
- AD-16: accepting a Proposal and undoing a session broadcast `kg:change`.
- AD-17: any schema change is a self-contained ESM migration. One is expected: Story 78.1 adds nullable `topic`, `next_step` and `provenance` columns to `contact_interactions`. Proposals need none: `ai_suggestions.payload` and `source_context` carry Provenance, and `suggestion_type` is TEXT, so new types are a TypeScript union change.
- Epic 69 contract: one catalog, one enforcement wrapper (gate → consent → audit → writer lock). New commands are catalog entries; the write level is evaluated inside that wrapper, not in each command.
- Epic 71 contract: agent identity (`agent_id`, `session_id`) and the audit entry shape come from 71.1–71.2; this program adds no second identity or audit path.
- Evidence Ledger contract (Story 75.7): agent field values enter through `recordFact` with non-primary agent evidence. An accepted Proposal is a **user decision** and is written as such.
- No starter template applies (brownfield).

### UX Design Requirements

- UX-DR-AP1: Inbox cards for agent Proposals show the Provenance line "via {host}, from {origin}" with text, not an icon alone.
- UX-DR-AP2: an Inbox filter "From agents", combinable with the existing type filters.
- UX-DR-AP3: a "Possible duplicate of {name}" card variant with open-existing, merge-into-existing (in the console only) and keep-as-new actions.
- UX-DR-AP4: Interaction Proposals render date, channel, topic and next step; accepting places the Interaction on the contact timeline with "via {host}".
- UX-DR-AP5: the session-undo confirmation lists what will be reverted and what will be **kept** (user-edited entities, accepted Proposals) before the user confirms; the result is a summary with the same two lists.
- UX-DR-AP6: the write level control (Story 69.9, per agent 71.4) reads Off / Ask me first / Write directly and offers per command only the levels that command supports; Write directly is absent, with a one-line reason, until session undo exists.
- UX-DR-AP7: keyboard and screen-reader paths for every new card and dialog (NFR-A1–A5 of the product PRD); band or state is never conveyed by colour alone.

### Product-owner decisions (2026-10-03)

Conflicts between the Assistant PRD and Epics 69–73, raised at extraction and in the party review, all decided the same day. Together they answer the PRD's open questions Q3 and Q11.

1. **Merge and delete leave the Agent Surface (PRD FR-10).** Applied in planning, not left to a story: `epics-ai-agent-cli.md` was amended (FR-AG17, FR-AG26, Stories 69.3, 71.7, 72.1). The catalog has 17 commands: 19 tools on dev today minus `merge-contacts` and `delete-contact`. `remove-relation` keeps only its end-date branch.
2. **Write level per command, per agent, carried by Epics 69 and 71 (PRD FR-10 / FR-12).** Applied in planning as FR-AG33: one control per agent with "Adjust per command"; stored as a map of values the user set, absent means default; global in Epic 69, per-agent overrides in Epic 71; the delete category is gone; ADR-013 is amended by Story 69.4. The control offers per command only the levels it supports — this is what makes the PRD's "undo before Direct Write" hold.
3. **This program owns the per-field and per-item result codes** (`applied`, `proposed`, `refused` plus a reason; Story 77.1). Story 75.7 points to them.
4. **Agent Interactions are stored in `contact_interactions` only (answers PRD Q3).** No note or observation; topic and next step are short bounded fields.
5. **Epic 79 is kept whole.** Because the level is per command, a user who only wants interactions written directly sets that one command; no product-level narrowing is needed.
6. **No proposal spool.** Proposals need the running app (FR-AP15). Per-item results such as "possible duplicate of X" or "dismissed" are computed against the graph at the moment of the call.

### FR Coverage Map

- FR-4 Propose contact: Epic 77 — provenance (77.1), possible duplicate and inferred company (77.2)
- FR-5 Propose batch: Epic 77 — 77.3
- FR-6 Add interaction: Epic 78 — topic, next step, propose or direct (78.1); frequency signal (78.2)
- FR-7 Emit envelope: Epic 78 — 78.3
- FR-8 Provenance: Epic 77 (77.1 stamp, filter, contact page) · Epic 78 (78.1 timeline "via {agent}")
- FR-9 Undo an agent session: Epic 79 — 79.1
- FR-10 Direct Write per tool: Epics 69 / 71 (level, removal of merge and delete — amended) · Epic 77 (proposal paths, "queued as proposal", default Ask me first; 77.1, 77.4, 77.5) · Epic 79 (Write directly grantable; 79.2)
- FR-AP1 Provenance stamp and carry-over on acceptance: 77.1
- FR-AP2 Proposal paths and the `propose` default: 77.1 (default), 77.4, 77.5, 78.1
- FR-AP3 Existing write commands honour `propose`: 77.4 (contacts), 77.5 (notes, relations)
- FR-AP4 Propose commands never write the graph: 77.1, 77.3
- FR-AP5 Positional batch result: 77.3
- FR-AP6 Company inferred and created on accept: 77.2
- FR-AP7 Interactions in `contact_interactions` only, bounded topic and next step: 78.1
- FR-AP8 Agent Sensor plugin: 78.3
- FR-AP9 Session undo on Story 71.7 records: 79.1
- FR-AP10 No newly selected Write directly before session undo: 69.9 / 71.4 (control rule) · 79.2 (enabled)
- FR-AP11 Unknown or removed command refused with "not available to hosts": 69.3 (refusal) · 77.5 (Activity reason)
- FR-AP12 Origin per call, least-trusted default: 77.1
- FR-AP13 Merge and delete off the surface: 69.3 (amended)
- FR-AP14 One result-code list: 77.1
- FR-AP15 Proposals need the running app: 77.1, 77.3, 78.1, 78.3

**NFR placement:** NFR-AP1 → 77.3 · NFR-AP2 → 77.3 (batch counts once) · NFR-AP3 → 77.1, 77.4, 77.5, 78.3 · NFR-AP4 → 78.3 · NFR-AP5–9 → every story.

**UX-DR placement:** UX-DR-AP1, 2 → 77.1 · UX-DR-AP3 → 77.2 · UX-DR-AP4 → 78.1 · UX-DR-AP5 → 79.1 · UX-DR-AP6 → 69.9 / 71.4 (amended), 79.2 · UX-DR-AP7 → every story.

## Epic List

Three epics, numbered 77–79. Each builds only on the ones before it. All three depend on the AI Agent CLI program: Epic 69 (catalog, enforcement wrapper, write level), Epic 70 (commands run in the live app) and Stories 71.1–71.4 (agent identity, audit shape, per-agent levels).

### Epic 77: Agents Propose, I Decide

Every agent write can wait for the user's decision. Proposals say which agent sent them and from what origin; a person who may already be a contact is flagged instead of duplicated; an agent can propose up to 500 people at once; adding or editing contacts, notes and relations become proposals at "Ask me first", which is now the default for an approved agent.

**FRs covered:** FR-4, FR-5, FR-8, FR-10 (proposal side); FR-AP1–FR-AP6, FR-AP11 (Activity), FR-AP12, FR-AP14, FR-AP15.
**Depends on:** Epics 69, 70; Stories 71.1–71.4.

### Epic 78: Agents Log What Happened

An agent can log a conversation with its topic and next step, as a proposal or straight onto the timeline, and can pass on mail headers it saw through its own connector, so recency, contact frequency, tag suggestions and job-change hints keep working without PersonalFLOW reading a mailbox.

**FRs covered:** FR-6, FR-7, FR-8 (timeline); FR-AP7, FR-AP8.
**Depends on:** Epic 77 (provenance, result codes, `propose` default).

### Epic 79: Let a Trusted Agent Write Directly, and Take It Back

The user can undo everything one agent session wrote directly, with a list of what was reverted and what was kept. Once that exists, Write directly can be chosen per command and per agent.

**FRs covered:** FR-9, FR-10 (Write directly); FR-AP9, FR-AP10.
**Depends on:** Epic 77 and Story 71.7. Story 79.1 ships before 79.2, so the PRD's "undo before Direct Write" holds by order and by test.

## Epic 77: Agents Propose, I Decide

### Story 77.1: Every agent proposal says which agent sent it, and asking first becomes the default

As a user who lets AI agents suggest contacts,
I want each suggestion to say which agent sent it and where the information came from, and agents to ask before writing,
So that I can judge a suggestion by its source and nothing an agent read lands in my graph without me.

**Acceptance Criteria:**

**Given** `propose-contact` called by an identified agent (Story 71.1)
**When** the proposal is queued
**Then** its payload carries the Provenance stamp `{ agent_id, session_id, command, origin, at }` and `source_context` becomes `agent:<agent_id>` instead of `mcp-agent`; existing `mcp-agent` rows are read as "an agent (before identification)" and not rewritten (FR-AP1, FR-8)

**Given** a call that sets `origin`
**When** it is one of `user_request`, `pasted_content`, `host_connector`
**Then** it is stored as given; when absent or unknown it is stored as `pasted_content`; origin is shown and never changes any check (FR-AP12)

**Given** the result of any agent write command
**When** it is returned
**Then** it uses one result-code module (`src/mcp/catalog/writeResults.ts`): per item or per field `applied`, `proposed` or `refused`, a reason from a closed list (`dismissed`, `already_contact`, `already_pending`, `invalid`, `over_limit`, `human_owned`, `level_off`, `not_available_to_hosts`), and the suggestion id when `proposed`; `propose-contact`'s current statuses map onto it, with the old status kept in a `legacy_status` field for one release (FR-AP14)
**And** a test fails if any write command returns a code outside the module

**Given** the Suggestions Inbox
**When** an agent proposal renders
**Then** the card shows "via {agent}, from {origin}" in text, and a **From agents** filter lists only agent-sourced suggestions, combinable with the type filters (UX-DR-AP1, UX-DR-AP2)

**Given** an accepted agent proposal
**When** the contact page renders the fields it created
**Then** each shows "Suggested by {agent} · accepted by you on {date}", read from the approved suggestion; the accepted values are the user's decision and are written as such (FR-8)

**Given** the code default of the write level (FR-AG33)
**When** this story lands
**Then** every command that has a proposal path — today only `propose-contact` — defaults to `propose`; stored values are untouched; the control offers **Ask me first** for those commands (FR-AP2)

**Given** the app is not running
**When** `propose-contact` is called
**Then** it is refused with `APP_REQUIRED`, like other write commands (FR-AP15)

**Given** ADR-013
**When** this story lands
**Then** the ADR states what `propose` means — the command writes only the review queue, never the graph, and the user's acceptance is the write — citing the Assistant PRD §4.2

_Covers: FR-4 (provenance), FR-8, FR-AP1, FR-AP2 (default), FR-AP4, FR-AP12, FR-AP14, FR-AP15; UX-DR-AP1, UX-DR-AP2; NFR-AP3, NFR-AP5–9._

### Story 77.2: A proposed person who may already be a contact is flagged, not duplicated

As a user,
I want a proposal that looks like someone I already have to say so,
So that an agent cannot fill my graph with near-duplicates.

**Acceptance Criteria:**

**Given** `propose-contact` with a person whose email is not on any contact
**When** the dedup engine scores them against existing contacts
**Then** a pair at or above the review threshold (0.65, read from `DeduplicationConfig.ts`, never copied) makes the result `proposed` with `possible_duplicate_of: <entity id>`, and the Inbox card reads "Possible duplicate of {name}" (FR-4, UX-DR-AP3)

**Given** that card
**When** the user acts
**Then** **Open existing** goes to the contact; **Keep as new** accepts it as a new contact; **Merge into existing** opens the app's merge review — merge is never run from the agent or from the card itself (decision 1)

**Given** an exact email match on an existing contact
**When** proposed
**Then** behaviour is unchanged: refused with reason `already_contact` and the contact id

**Given** a company hint or a non-public email domain
**When** the proposal is queued
**Then** the card shows the inferred company; on acceptance the company is linked if it exists or created in the same action, and `kg:change` is broadcast (FR-AP6, AD-16)

**Given** a public email domain and no hint
**When** queued
**Then** no company is inferred (the existing public-provider list decides)

**Given** dedup scoring fails
**When** a proposal is queued
**Then** it is still queued, without the duplicate flag, and the failure is logged without the address

_Covers: FR-4 (duplicate, company), FR-AP6; UX-DR-AP3._

### Story 77.3: Propose up to 500 people in one call

As a user asking my agent to go through my mail,
I want it to send everyone it found at once and tell me what happened to each,
So that a large first import is one step, not five hundred.

**Acceptance Criteria:**

**Given** `propose-batch` with 1 to 500 items
**When** it runs
**Then** it returns one result per input item, in input order, with the 77.1 codes: `proposed` (with `possible_duplicate_of` when 77.2 flags one), or `refused` with `dismissed`, `already_contact`, `already_pending` or `invalid` (FR-5, FR-AP5)
**And** the PRD's "accepted" is reported as `proposed`, so one code list holds

**Given** more than 500 items
**When** called
**Then** the whole call is refused with `over_limit` before any item is processed

**Given** an item whose email is on the dismissed blocklist
**When** processed
**Then** it is `refused` with `dismissed` (FR-5, Assistant PRD FR-25)

**Given** one malformed item
**When** processed
**Then** only that item is `refused` with `invalid`; the rest are processed

**Given** the same email twice in one batch
**When** processed
**Then** the first is processed and the second is `refused` with `already_pending`

**Given** 200 items on the reference machine
**When** the batch runs
**Then** it completes in under 5 seconds and the main-process event loop stays within the Epic 70 lag budget (NFR-AP1)

**Given** rate limits (Story 71.8)
**When** a batch runs
**Then** it counts as one write call (NFR-AP2)

**Given** the app is not running
**When** called
**Then** refused with `APP_REQUIRED` (FR-AP15)

**Given** the catalog
**When** this story lands
**Then** `propose-batch` is a catalog write command with a proposal path, so it defaults to **Ask me first**; at `propose` or `direct` it behaves the same and never writes the graph (FR-AP4)

_Covers: FR-5, FR-AP4, FR-AP5, FR-AP15; NFR-AP1, NFR-AP2._

### Story 77.4: Adding and editing contacts wait for my approval

As a user,
I want an agent's new contacts and contact edits to arrive as suggestions when I chose "Ask me first",
So that I review what it read before it changes my records.

**Acceptance Criteria:**

**Given** `add-contact` at level `propose`
**When** it runs
**Then** no contact is created; a `contact` suggestion is queued with Provenance and the 77.2 duplicate check, and the result is `proposed` with the suggestion id (FR-AP3, FR-10 "queued as proposal")

**Given** `update-contact` at level `propose`
**When** it runs
**Then** no field changes; one suggestion of the new type `contact_update` holds the contact id and each changed field with its current and proposed value, and the result reports `proposed` per field
**And** the Inbox card shows current and proposed values side by side; accepting applies the fields the user keeps as the user's decision; dismissing records nothing on the contact

**Given** the Evidence Ledger write path (Epic 74) has shipped
**When** an `update-contact` field is proposed
**Then** it is recorded through that path with agent evidence (Story 75.7) instead of a `contact_update` row, and the result code is the same

**Given** level `direct` (grandfathered, or granted by 79.2)
**When** either command runs
**Then** behaviour is as Epics 69–71 and Story 75.7 specify

**Given** the catalog
**When** this story lands
**Then** both commands have a proposal path, so their code default is `propose` and the control offers **Ask me first** for them

**Given** a `contact_update` suggestion whose contact was deleted or merged before review
**When** the user opens it
**Then** it says the contact no longer exists and offers only dismiss

_Covers: FR-10 (contacts), FR-AP2, FR-AP3 (contacts); NFR-AP3._

### Story 77.5: Notes and relationships wait for my approval

As a user,
I want an agent's notes, new relationships and ended relationships to arrive as suggestions when I chose "Ask me first",
So that every kind of agent write can wait for me.

**Acceptance Criteria:**

**Given** `add-note` at level `propose`
**When** it runs
**Then** a suggestion of the new type `note` holds the target entity and the note text; nothing is written to the graph or the notes store until accepted, and the card shows the full text before acceptance

**Given** `link-contacts` at level `propose`
**When** it runs
**Then** a `relationship` suggestion is queued with Provenance; accepting creates the relation as the user's decision

**Given** `remove-relation` with `ended_on` at level `propose`
**When** it runs
**Then** a suggestion of the new type `relation_end` shows the relation and the end date; accepting ends it

**Given** the catalog
**When** this story lands
**Then** all three commands have a proposal path, their code default is `propose`, and the control offers **Ask me first** for them; after this story every agent write command except `record-interaction` (Epic 78) has one

**Given** a call to a command that is not in the catalog served to the agent, including `merge-contacts` and `delete-contact`
**When** Agent Activity (Story 71.6) renders the refusal from 69.3
**Then** it reads "{agent} tried {command} — not available to agents" with the reason `not_available_to_hosts` (FR-AP11, UJ-4)

**Given** a note proposal containing pasted text
**When** the card renders
**Then** the text is shown as untrusted content (plain text, no links made clickable, no markdown rendering) (NFR-AP3)

_Covers: FR-10 (notes, relations), FR-AP3 (notes, relations), FR-AP11 (Activity); NFR-AP3._

## Epic 78: Agents Log What Happened

### Story 78.1: Log a conversation with its topic and next step

As a user who tells my agent what happened in a call,
I want the interaction recorded with a short topic and next step, as a suggestion or straight onto the timeline,
So that "log that Ravi introduced me to their CTO" ends up on Ravi's page.

**Acceptance Criteria:**

**Given** the database
**When** the migration runs
**Then** `contact_interactions` gains nullable `topic`, `next_step` and `provenance` (JSON text) columns; existing rows are untouched; the dedup index is unchanged; the migration is self-contained ESM with a working `down()` (AD-17)

**Given** `record-interaction` with `topic` and `next_step`
**When** validated
**Then** each is optional, single-line, at most 120 and 200 characters; longer or multi-line values are `refused` with `invalid` (FR-AP7)

**Given** level `propose`
**When** called
**Then** a suggestion of the new type `interaction` is queued with date, channel, topic, next step and Provenance; accepting writes the row with `source = 'agent'` and the stamp (FR-6, UX-DR-AP4)

**Given** level `direct` (grandfathered, or granted by 79.2)
**When** called
**Then** the row is written immediately with the stamp, as today plus the new fields

**Given** a recorded agent interaction
**When** the contact timeline renders
**Then** it shows date, channel, topic and next step with "via {agent}" (FR-8)

**Given** topic and next step
**When** any search index or embedding job runs
**Then** they are not indexed or embedded (decision 4), asserted by test

**Given** the catalog
**When** this story lands
**Then** `record-interaction` has a proposal path, defaults to **Ask me first**, and the `triage-inbox` prompt explains that logged interactions may wait for approval

**Given** the app is not running
**When** called
**Then** refused with `APP_REQUIRED` (FR-AP15)

_Covers: FR-6 (interaction), FR-8 (timeline), FR-AP7; UX-DR-AP4._

### Story 78.2: See how often I am in touch with someone

As a user,
I want PersonalFLOW to know how often I talk to each contact, from my calendar and from what my agent logs,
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

As a user whose agent reads my mail through its own connector,
I want it to hand PersonalFLOW the headers of messages it saw,
So that tag suggestions and job-change hints keep working without PersonalFLOW reading my mailbox.

**Acceptance Criteria:**

**Given** `emit-envelope` with `from`, `to[]`, `date` and `subject_hash`
**When** called
**Then** the **Agent Sensor** plugin receives it and emits it through `IEmailHeaderEmittingPlugin` in the shape the Gmail plugin emitted, so `EmailMetadataTagWorkflow` and `JobChangeHintService` run unchanged (FR-7, FR-AP8)

**Given** an envelope whose sender domain contradicts a contact's current company
**When** processed
**Then** a job-change suggestion is produced exactly as on the Gmail path

**Given** any envelope field
**When** stored or logged
**Then** no subject text exists anywhere — the input schema has no subject field, only a hash of fixed format — and logs carry no full address (NFR-AP4)

**Given** the Agent Sensor
**When** it is composed
**Then** it receives its capabilities through `PluginContext` and constructs no core service (AD-7, AD-8); the Agent Surface implements no plugin contract

**Given** the level of `emit-envelope`
**When** evaluated
**Then** it has a proposal path by nature — it only produces suggestions — so it defaults to **Ask me first**, `propose` and `direct` behave the same, and `off` refuses (NFR-AP3)

**Given** the same envelope twice
**When** processed
**Then** the workflows' existing idempotency holds and no suggestion is duplicated

**Given** the app is not running
**When** called
**Then** refused with `APP_REQUIRED` (FR-AP15)

_Covers: FR-7, FR-AP8; NFR-AP3, NFR-AP4._

## Epic 79: Let a Trusted Agent Write Directly, and Take It Back

### Story 79.1: Undo everything one agent session wrote

As a user,
I want to undo everything an agent wrote directly in one session, in one action,
So that a bad session costs me one click.

**Acceptance Criteria:**

**Given** Agent Activity (Story 71.6)
**When** entries are grouped by `session_id`
**Then** each session shows its agent, time span and number of direct writes, with **Undo this session** when at least one entry can be undone (FR-9)

**Given** the user chooses **Undo this session**
**When** the confirmation opens
**Then** it lists what will be reverted and what will be **kept** — entities the user edited after the session, and proposals the user accepted, which are the user's own decisions — before the user confirms (UX-DR-AP5)

**Given** the user confirms
**When** the undo runs
**Then** it applies Story 71.7's per-write undo records for that session, newest first, through the same services, with the same compare-and-set guard; it adds no second snapshot mechanism (FR-AP9)
**And** a write whose record cannot be undone (expired, target gone, target changed) is listed as kept with its reason; the others still run

**Given** the undo finishes
**When** the summary shows
**Then** it has the same two lists, an `agent_undo` audit entry references the session, and `kg:change` is broadcast for each changed entity (AD-16)

**Given** a session undone twice, or by two windows at once
**When** the second runs
**Then** it changes nothing and says the session was already undone

**Given** Agent Activity and the confirmation
**When** used by keyboard and screen reader
**Then** every action is reachable and announced; strings are en/fr keys (UX-DR-AP7)

_Covers: FR-9, FR-AP9; UX-DR-AP5._

### Story 79.2: Let a trusted agent write directly, command by command

As a user who trusts one agent for one kind of task,
I want to let it write directly for that command only,
So that routine logging does not wait for me while everything else still does.

**Acceptance Criteria:**

**Given** session undo (79.1) is in the build
**When** the write level control renders (Stories 69.9, 71.4)
**Then** **Write directly** is offered for each command that session undo covers; a test removes the session-undo capability and asserts the option disappears (FR-AP10)

**Given** the user selects **Write directly** for a command on an agent
**When** they confirm
**Then** a dialog names the command, the agent, and that the session can be undone from Agent Activity; the change is audited as a consent change and applies on the agent's next command (FR-10)

**Given** a grandfathered `direct` level
**When** the control renders
**Then** the "kept from before" label is removed, since direct is now grantable

**Given** the global control
**When** the user sets **Write directly** there
**Then** it is refused; Write directly is set per agent only (PRD FR-10 "for a specific tool on a specific host")

_Covers: FR-10 (Write directly), FR-AP10; UX-DR-AP6._

## Final Validation (2026-10-03)

- **FR coverage:** FR-4 to FR-10 and FR-AP1 to FR-AP15 each map to at least one story here or to an amended story in Epics 69–71 (coverage map above). NFR-AP1–9 and UX-DR-AP1–7 are placed.
- **Schema:** one migration, in the first story that needs it (78.1). New suggestion types (`contact_update`, `note`, `relation_end`, `interaction`) are TypeScript union changes on a TEXT column.
- **Dependencies:** no story depends on a later story in its epic. Epic 78 depends on 77.1 only; Epic 79 on Epic 77 and Story 71.7. Cross-program: Epics 69 and 70, Stories 71.1–71.4 and 71.6–71.7, and Story 75.7 conditionally (77.4).
- **File churn:** the result-code module is written once (77.1) and used everywhere; each write command gains its proposal path in exactly one story.
- **Counts:** Epic 77 — 5 stories · Epic 78 — 3 · Epic 79 — 2 · 10 total.

**Consequence to know:** from Epic 69 until each command gains its proposal path, a fresh install can enable only `propose-contact`. That is the price of the PRD's "undo before Direct Write"; installs that already let agents write keep doing so.
