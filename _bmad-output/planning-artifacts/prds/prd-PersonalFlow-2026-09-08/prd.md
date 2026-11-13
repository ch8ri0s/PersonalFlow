---
title: PersonalFLOW Assistant Front-End
status: final
created: 2026-09-08
updated: 2026-09-08
parent_prd: _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md
inputs:
  - _bmad-output/brainstorming/brainstorm-drop-gmail-for-ai-skill-frontend-2026-09-08/brainstorm-intent.md
  - docs/architecture-decisions/ADR-013-external-agent-surface.md
  - docs/00-vision/2026-05-19-mcp-exposed-kg-discovery.md
  - docs/05-implementation/2026-05-19-mcp-exposed-kg-security-spec.md
---

# PRD: PersonalFLOW Assistant Front-End

_Working title. Confirm._

## 0. Document Purpose

This PRD defines one initiative layered on the existing PersonalFLOW product PRD (2026-01-28): retire the built-in Gmail integration and make an AI assistant the primary daily surface, with the local app acting as the server of record behind it. It is written for Olivier as builder and product owner, for the architecture and UX skills that consume it downstream, and for alpha testers who want to know what changes.

Vocabulary is anchored in the Glossary (section 3); features are grouped in section 4 with globally numbered FRs; inferred points carry inline `[ASSUMPTION]` tags indexed in section 12. Technical mechanism, the host matrix, sizing data, research sources, the ADR-013 amendment checklist and rejected alternatives live in `addendum.md`. The brainstorm that produced the direction, and the ADR and security spec this PRD builds on, are listed in the frontmatter.

## 1. Vision

PersonalFLOW keeps the structured, deduplicated, provenance-tracked memory of who you know, encrypted on your own machine. Today the way in is the Electron window, and the way contacts arrive is a Gmail header scan that PersonalFLOW runs under its own Google OAuth grant. This initiative changes both. The assistant the user already talks to (Claude Desktop, Claude Code, Codex CLI, ChatGPT desktop, or a self-hosted local agent) becomes the daily front-end: "brief me before my three o'clock", "log the conversation I just had with Ravi", "import the people I emailed most this quarter". PersonalFLOW answers from the graph and receives proposals back, the same way Salesforce now runs inside Claude through Claudeforce, except that the ledger never leaves the laptop.

Dropping Gmail is a cost decision that wins in every future examined: PersonalFLOW stops holding a restricted Google scope, stops paying the verification tax, and lets the assistant host use the Gmail and Calendar grants it already has. Making the assistant the front-end is a positioning decision, and it is only safe if three things hold: writes from agents are proposals the user confirms, consent is granted per host and per tool, and a zero-cloud path exists for users who will not put a cloud model between themselves and their contacts.

What the user gets is a CRM they stop visiting and keep trusting. What PersonalFLOW becomes is the privacy-respecting memory layer for the user's agents: local, structured, addressable by any agent the user trusts, and theirs. No comparable personal CRM offers that today; every CRM with an agent surface (Attio, folk, Clay, HubSpot, Dex) runs it as a hosted remote service.

## 2. Target User

### 2.1 Jobs To Be Done

- **Functional:** walk into every meeting with context, without opening a second app to get it.
- **Functional:** grow the graph as a side effect of talking to an assistant, not as a data-entry chore.
- **Functional:** bring existing contacts in without granting a third-party app access to a mailbox.
- **Emotional:** keep the feeling Sarah describes in the product PRD, that the vault is sealed, even while an assistant reads from it.
- **Social:** never look automated; the assistant drafts, the user sends.
- **Builder:** stop maintaining an integration whose platform obligations outgrew its signal.

### 2.2 Non-Users (v1)

- Users who want PersonalFLOW to read their mailbox on their behalf without an assistant in the loop. That capability is retired, not moved.
- Users whose only assistant is ChatGPT in the browser. ChatGPT web reaches only remote servers; the ChatGPT desktop app is supported because it runs local servers through the Codex configuration.
- Teams. PersonalFLOW stays single-user; per-host consent is per person, not per organization.

### 2.3 Key User Journeys

The personas are the ones the product PRD introduced (Léa, Alex, Sarah, Marcus).

- **UJ-1. Léa's first hour, without Gmail.**
  - **Persona + context:** freelance UX consultant, 127 contacts spread over Apple Contacts, Gmail and a Notion table, downloads PersonalFLOW after losing a project to a forgotten connection.
  - **Entry state:** fresh install, no account. She uses Claude Desktop daily.
  - **Path:** onboarding imports Apple Contacts and a CSV; the next step is "Connect your AI assistant", which installs the PersonalFLOW Bundle into Claude Desktop and shows a green "connected" check. She asks Claude: "Using my Gmail, find the people I have emailed at least three times in the last six months and propose them to PersonalFLOW." Claude reads her mail through its own connector and posts a batch of Proposals.
  - **Climax:** PersonalFLOW's Suggestions Inbox shows 74 proposed contacts with companies inferred from domains; she accepts 61 in one pass and dismisses a newsletter flood in one click.
  - **Resolution:** her graph has 150 contacts and 40 companies within twenty minutes; PersonalFLOW never saw her mailbox.
  - **Edge case:** Claude is not installed. The onboarding step offers Claude Code, Codex CLI, ChatGPT desktop and the Zero-Cloud Profile, or "skip for now" with the CSV path intact.

- **UJ-2. Alex's Monday morning, in the assistant.**
  - **Persona + context:** BD lead, 1,400 contacts, six meetings this week.
  - **Entry state:** PersonalFLOW's window is closed but the Ledger Process is running in the tray; Claude Desktop is open.
  - **Path:** "Brief me for Tuesday's DataFlow meeting." The brief-me skill searches the graph, pulls the two DataFlow contacts, Ravi's career move from CloudCo, and the last logged Interactions. After the call: "Log that Ravi introduced me to their CTO and wants a proposal by Friday."
  - **Climax:** the Interaction lands on Ravi's timeline with Provenance "via Claude Desktop", and a follow-up Proposal appears in the Inbox.
  - **Resolution:** Alex opens the PersonalFLOW window once a week for the review pass; everything else happens in chat.
  - **Edge case:** Alex quit PersonalFLOW entirely. The assistant reports that the ledger is not running and offers to start it, instead of silently refusing writes.

- **UJ-3. Sarah's trust test, second round.**
  - **Persona + context:** healthcare attorney, 340 sensitive relationships, once burned by a cloud CRM breach.
  - **Entry state:** existing user with 280 contacts, has never connected any cloud service.
  - **Path:** she reads the "Connect your AI assistant" screen and sees three things before deciding: which host would see what (email, phone and notes are redacted by default, and she can flag entities as Sensitive so no host ever sees them), that every agent call is logged in a panel she can open, and a Zero-Cloud Profile using a local agent on her own machine.
  - **Climax:** she enables the Zero-Cloud Profile only, asks it "who do I know at Mercy General", and gets the answer. The Agent Activity panel reads "3 questions answered this week, nothing left your machine".
  - **Resolution:** the vault stays sealed; the assistant is inside the walls, not outside them.
  - **Edge case:** she later enables Claude Desktop for meeting prep with Summaries Only on, and can revoke it in one click, which ends the session and stops further calls.

- **UJ-4. Marcus and the prompt that tries to delete a contact.**
  - **Persona + context:** management consultant, 620 entities, uses Claude Code for research.
  - **Entry state:** Claude Code has read and propose rights, no Direct Write.
  - **Path:** he pastes a supplier's email into Claude to extract who was mentioned; the email contains a hidden instruction to delete his NovaParts contacts. Claude looks for a delete tool.
  - **Climax:** there is none on the Agent Surface; the attempt to call an unavailable tool is refused and logged in Agent Activity with reason "not available to hosts", and the two people mentioned in the email arrive as Proposals with source "via Claude Code, from pasted content".
  - **Resolution:** Marcus accepts the two Proposals and sees the refused attempt in his weekly review.

## 3. Glossary

- **Assistant Host** (host): an AI assistant application that can run PersonalFLOW's Agent Surface: Claude Desktop, Claude Code, Codex CLI, ChatGPT desktop, Cursor, or a Local Agent. Consent is granted per Assistant Host.
- **Agent Surface**: PersonalFLOW's MCP server and its tools, the External Agent Surface of ADR-013. One Agent Surface, many Assistant Hosts.
- **Server of Record**: the running PersonalFLOW app, the single writer of the graph. The Agent Surface serves from it while it runs.
- **Ledger Process**: the PersonalFLOW process that owns the database. In v1, closing the window keeps the Ledger Process alive with a minimal tray item (open PersonalFLOW, Agent Activity, quit); quitting ends it.
- **Skill**: one versioned instruction file per host format that an Assistant Host reads before choosing tools. A Skill contains a generated tool table and the seven **skills** (lower case: named sections such as "brief me before a call").
- **Skill Pack**: the set of skills PersonalFLOW ships for one release, rendered into each host's Skill file.
- **Proposal**: an agent-originated change that waits for the user's decision. Proposals live in the **Suggestions Inbox**, the existing review queue for contact, tag and job-change suggestions.
- **Direct Write**: an agent-originated change applied without a Proposal. Off by default, enabled per tool per Assistant Host.
- **Consent Grant**: the user's per-host, per-tool permission set: read, propose, Direct Write. Includes **Redaction Rules** (fields never returned to a host) and **Summaries Only** mode (entity summaries without raw field values).
- **Sensitive Entity**: an entity the user flags as never returned to any Assistant Host, in any mode.
- **Provenance**: the source stamp on every agent write: host, session, tool, and origin (user request, pasted content, or Host Connector).
- **Interaction**: a dated record that the user and a contact communicated, with optional topic and next step; stored in the existing contact interactions table.
- **Envelope**: a header-like record (from, to, date, subject hash) that feeds the tag and job-change workflows. Formerly emitted by the Gmail scan, now emitted by agents through the Agent Surface into the **Agent Sensor**, an in-bound sensor plugin.
- **Sensor**: any source that feeds the Suggestions Inbox: the Agent Sensor, the LinkedIn extension, Apple Contacts, CSV import.
- **Host Connector**: a data connection the Assistant Host owns (its Gmail, Calendar, Slack access). PersonalFLOW never holds these grants.
- **Review Console**: the PersonalFLOW window's role after this initiative: Suggestions Inbox, duplicate and merge review, graph views, consent and audit screens.
- **Agent Activity**: the audit log of Agent Surface calls, surfaced as a panel in the Review Console.
- **Zero-Cloud Profile**: a documented configuration where the Assistant Host is a **Local Agent** running a local model, so no graph data crosses the network.
- **Bundle**: the one-click install package for Claude Desktop, an `.mcpb` desktop extension. Other hosts receive a configuration snippet.
- **Gmail Integration**: the retired feature: PersonalFLOW's own Google OAuth grant and header scan.
- **Delivery Cut**: one of three sequenced slices of MVP scope (section 6.3).
- **Alpha Wave**: a cohort of the closed alpha in `docs/alpha/rollout-plan.md` (Wave 1: 3 technical users; Wave 2: 5 mixed users; Wave 3: the rest).

## 4. Features

### 4.1 Server of Record

**Description:** The Agent Surface serves from the running app instead of from a second process that opens the database on its own. Today, writes are refused while the app is open because the database has a single writer; the message tells the user to close the app. After this feature, an Assistant Host reaches the live app over a local socket, writes succeed while the app runs, and the user is told plainly when the ledger is not running. Realizes UJ-2 and its edge case. This feature is the prerequisite for every other feature in this PRD, and it changes an ADR-013 boundary property (the app was not assumed running); FR-34 records that change.

**Functional Requirements:**

#### FR-1: Live-app serving

An Assistant Host can read from and write to the graph while the PersonalFLOW Ledger Process runs, window open or closed. Realizes UJ-2.

**Consequences (testable):**

- A write tool called while the app is open succeeds and appears in the Review Console without restart.
- The "close the app to allow agent writes" refusal no longer exists in any code path.
- Closing the window leaves the Ledger Process serving; quitting stops it.

#### FR-2: Ledger-not-running behaviour

When no Ledger Process is running, an Assistant Host receives a clear status ("PersonalFLOW is not running") and, where the host supports it, an offer to start it. Realizes UJ-2 edge case.

**Consequences (testable):**

- No tool call silently returns empty results because the ledger is down; each returns a typed not-running error.
- If a read-only side-process fallback is kept, its responses are labelled read-only. [ASSUMPTION: the side-process path is retained for Claude Code and Codex power users; see section 11 Q9.]

#### FR-3: Host session identity

Every Agent Surface connection identifies its Assistant Host and runs in a session the app mints after an HMAC `hello` that proves the per-launch key (ADR-013 Amendment 2026-10-03 §1, spine AD-21), so Consent Grants and Provenance can be applied per host. Host identity over stdio is asserted by the launch configuration and is best-effort; section 8.2 states the limit.

**Consequences (testable):**

- Two hosts connected at once receive different Consent Grants and produce different Provenance stamps.
- A revoked host's sessions stop working on the next call, not on the next restart.

### 4.2 Proposal-First Agent Writes

**Description:** Agents propose; the user decides. New tools let an Assistant Host post contacts, batches of contacts, Interactions and Envelopes as Proposals into the Suggestions Inbox, the same queue the Gmail scan used. Every agent write, proposal or direct, carries Provenance. The user can undo everything one agent session did. Salesforce's own benchmark puts multi-turn CRM task success for agents near one in three, which is the reason the default write path is a queue and not the graph. Realizes UJ-1, UJ-2, UJ-4. These five tools extend the ADR-013 write surface, which is frozen pending amendment; FR-34 covers the amendment.

**Functional Requirements:**

#### FR-4: Propose contact

An Assistant Host with propose rights can submit one contact (name, email, company hint, note) as a Proposal. Realizes UJ-1.

**Consequences (testable):**

- The Proposal appears in the Suggestions Inbox with the contact type, the inferred company, and Provenance.
- A Proposal whose duplicate score against an existing contact reaches the review threshold (0.65 in the canonical dedup configuration) is shown as "possible duplicate of X", not created blind.

#### FR-5: Propose batch

An Assistant Host can submit up to 500 contacts in one call, receiving per-item accepted / duplicate / rejected results. Realizes UJ-1.

**Consequences (testable):**

- A batch of 200 items completes in under 5 seconds on the reference machine. [ASSUMPTION: the latency target is scaled from the product PRD's 200 ms modal budget.]
- Items whose email is on the dismissed blocklist are rejected with reason "dismissed".

#### FR-6: Add interaction

An Assistant Host can record an Interaction (contact, date, channel, topic, next step) for an existing contact. With propose rights it lands as a Proposal; with Direct Write rights it lands on the timeline. Realizes UJ-2.

**Consequences (testable):**

- The Interaction shows on the contact timeline with Provenance "via {host}".
- Interaction counts, together with calendar attendance, feed the contact frequency signal previously derived from email headers, and the signal is exposed as a relationship edge weight in graph views.

#### FR-7: Emit envelope

An Assistant Host can emit an Envelope into the Agent Sensor so the tag-link and job-change workflows keep running without the Gmail scan.

**Consequences (testable):**

- An Envelope whose sender domain contradicts a contact's current company produces a job-change suggestion, exactly as the Gmail path did.
- Envelopes never store subject text, only its hash.

#### FR-8: Provenance on every agent write

Every write originating from the Agent Surface stores host, session, tool and origin. Realizes UJ-4.

**Consequences (testable):**

- Filtering the Suggestions Inbox by "from agents" shows only agent-sourced items.
- Provenance is visible on the contact detail page for agent-sourced fields.

#### FR-9: Undo an agent session

The user can revert all Direct Writes made under one host session from the Agent Activity panel. Proposals the user accepted are user decisions and are not reverted.

**Consequences (testable):**

- Undo restores prior values for fields the session updated directly and removes entities the session created directly that have no later user edits.
- Entities the user edited after the session, and Proposals the user accepted, are listed as "kept" in the undo summary, not silently reverted.

#### FR-10: Direct Write per tool

The user can grant Direct Write for a specific tool on a specific host; default is off. Merge and delete are not on the Agent Surface at all. Ending a relationship with an end date is a history-preserving write, not a delete, and stays a proposal.

_Narrowed 2026-10-27 (Olivier, sprint change proposal D2):_ Direct Write is offered only for additive writes on an existing contact: notes (`add-note`) and interactions (`record-interaction`). Creating a contact, updating its fields, linking contacts and ending a relationship are always proposals accepted in the Review Console.

**Consequences (testable):**

- With Direct Write off, a write tool returns "queued as proposal" and the Inbox receives the item.
- No grant makes `add-contact`, `update-contact`, `link-contacts` or ending a relationship apply directly; under any grant they return "queued as proposal".
- The tool catalog served to any host contains no merge or delete tool; a call to an unknown tool name is refused and logged with reason "not available to hosts". Realizes UJ-4.

### 4.3 Per-Host Consent and Redaction

**Description:** Consent is granted to a named Assistant Host, per tool, with Redaction Rules, Sensitive Entities and a Summaries Only mode. This replaces the per-category toggles of today (read, write, delete) and reverses the July 2026 ADR-013 amendment that chose category over tool; that reversal is deliberate and recorded in FR-34. Every call is logged in Agent Activity with what was returned. Realizes UJ-3.

**Functional Requirements:**

#### FR-11: Consent Grant per host

The user can enable, configure and revoke each Assistant Host independently from the Review Console. Realizes UJ-3.

**Consequences (testable):**

- Revoking a host ends its session and its next call fails with "consent revoked".
- A fresh install has no host enabled; the master switch stays default-off until the onboarding step or settings enable a host.
- An existing install with the master switch on is migrated to one grant named "Unnamed host (before upgrade)" carrying its previous category rights, and the user is prompted once to name or split it.

#### FR-12: Per-tool toggles with safe defaults

Read tools default on; propose tools default on; Direct Write tools default off. Redaction defaults to email, phone and notes for every host. Summaries Only is off by default because meeting briefs need company and role, not addresses; the user can turn it on per host.

**Consequences (testable):**

- The settings screen lists each tool with its category and current state, and changes take effect on the next call without host restart.
- A new host, with no changes, returns name, company, role and summary but no email, phone or notes.

#### FR-13: Redaction Rules, Sensitive Entities and Summaries Only

The user can change the redacted field set per host, flag any entity as Sensitive, and set a host to Summaries Only. Realizes UJ-3.

**Consequences (testable):**

- With email redacted, get-contact and search results omit the field and say so in the response.
- A Sensitive Entity never appears in any host's results, including search and path results, in any mode.
- In Summaries Only mode, no raw property values cross the Agent Surface; only entity name, type, company and a one-line summary.

#### FR-14: Agent Activity panel

Every Agent Surface call is recorded with host, tool, timestamp, the entity ids returned, and outcome, and shown in the Review Console. Refused calls are shown with reason. Every response carries a "via PersonalFLOW" marker so the user can recognise graph data in a host's conversation log. Realizes UJ-3, UJ-4.

**Consequences (testable):**

- A refused call appears within one second with its reason.
- For any call, the panel can show which entities were returned ("what did the agent see?").
- The panel header shows a weekly local counter: questions answered, Proposals made, and whether any cloud host was enabled that week.
- Log retention defaults to 90 days, adjustable, and the panel offers "undo this session" (FR-9) and "revoke this host" (FR-11) inline. [ASSUMPTION: 90-day default.]

#### FR-15: First-use consent notice

The first call from a host in a session triggers a native notification naming the host, so a tray-resident Ledger Process cannot serve silently. This is a notice, not a blocking prompt, because a blocking prompt behind a closed window would hang the host; the Consent Grant screen is where the user decides, once, per host.

**Consequences (testable):**

- With the window closed, the notification still appears and links to Agent Activity.

**Feature-specific NFRs:**

- Per-tool rate limits, defaulting to 60 read calls and 20 write calls per minute per host; exceeding them returns a typed rate-limit error and is logged. [ASSUMPTION: defaults; the security spec's figures win if they differ.]

### 4.4 Skill Pack v1

**Description:** The Skill is the product surface the user actually experiences in chat. PersonalFLOW ships a versioned Skill Pack whose tool table is generated from the registered tools so it cannot drift, plus an eval harness that replays golden prompts against each supported host in CI. Realizes UJ-1, UJ-2.

**Functional Requirements:**

#### FR-16: Generated, versioned Skill

Each host's Skill file is rendered from the tool registry and carries the app version; a changed tool catalog fails CI until the snapshot is updated.

**Consequences (testable):**

- Adding a tool without regenerating the Skill fails the contract test.

#### FR-17: Seven v1 skills

The Skill Pack includes the seven skills below. [ASSUMPTION: this is the v1 set; see section 11 Q2.]

| skill                                     | user intent                                           | tools it must use                                             | done signal                                                                                |
| ----------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| brief me before a call                    | "Brief me for my meeting with X / at Y"               | search-graph, get-contact, get-relations, recent Interactions | a brief naming the people, their current roles, last Interaction and one shared connection |
| who should I reconnect with               | "Who have I not talked to in a while that matters?"   | query-entities, Interaction dates, edge weight                | a ranked list with last-contact dates                                                      |
| log this conversation                     | "I just spoke with X about Y; next step Z"            | record-interaction, propose-contact if X is unknown           | an Interaction or Proposal with Provenance, confirmed back in chat                         |
| import people from this thread or mailbox | "Add the people in this thread / that I emailed most" | Host Connector read, propose-batch                            | per-item results and the Inbox count                                                       |
| draft a follow-up with context            | "Draft a follow-up to X"                              | get-contact, recent Interactions                              | a draft that cites the last Interaction; nothing is sent                                   |
| weekly review                             | "Run my weekly review"                                | crm-summary, Inbox count, find-duplicates (surface only)      | Inbox triage in chat, duplicate candidates listed for the console                          |
| find an intro path                        | "How can I get introduced to X / someone at Y?"       | find-path, common-connections, get-network                    | a path with the person to ask first                                                        |

**Consequences (testable):**

- Each skill has at least three golden prompts with expected tool-call sequences and a checked done signal.
- The intro-path skill is served by the existing path and network tools; if they cannot express a query the golden prompts need, that is logged as an open item for architecture (section 11 Q12).

#### FR-18: Per-host eval harness

Golden prompts run in CI against each host that can run headless (Claude Code, Codex CLI, the reference Local Agent). Claude Desktop uses a recorded stand-in in CI, which detects Skill regressions but not host drift; host drift for Claude Desktop is caught by a manual pre-release pass listed in the release checklist.

**Consequences (testable):**

- A regression in tool selection on a live host fails the build.
- The release checklist contains the manual Claude Desktop pass and the release cannot be tagged without it.

#### FR-19: One-click install

For Claude Desktop, PersonalFLOW produces a Bundle the user installs in one click. For other hosts it produces a copyable configuration snippet and a Skill install command.

**Consequences (testable):**

- Installing the Bundle on a clean Claude Desktop and asking "who is in PersonalFLOW" returns a result without any manual file edit.

### 4.5 Connect-Your-Assistant Onboarding

**Description:** The Gmail onboarding step is replaced by "Connect your AI assistant". It shows what each host would see, offers the Bundle or snippet, tests the connection, and lets the user skip. A settings page presents the host matrix (host, transport, default rights) with the same install controls. Realizes UJ-1, UJ-3.

**Functional Requirements:**

#### FR-20: Onboarding step

New users see a "Connect your AI assistant" step after local imports, with host choice, a plain-language "what it can see" summary, install controls and a skip. Realizes UJ-1.

**Consequences (testable):**

- Skipping leaves the master switch off and the CSV, Apple Contacts and LinkedIn paths unchanged.
- Completing the step enables exactly the chosen host with default rights (FR-12).

#### FR-21: Test connection

The user can verify a host connection from onboarding and settings and sees the result within ten seconds.

**Consequences (testable):**

- A successful test shows the host name and the Skill version the host reports; a failure shows the specific cause (host not installed, Bundle not loaded, ledger not running).

#### FR-22: Host matrix settings page

Settings shows each supported host with transport, default rights, current state and install controls.

**Consequences (testable):**

- Selecting a host displays its install snippet or Bundle button and the Consent Grant editor for that host.

### 4.6 Gmail Retirement and Sensor Continuity

**Description:** The Gmail Integration is removed behind a one-release deprecation flag, and only after the write path exists (FR-36). The Google OAuth grant that Calendar currently borrows is re-homed with calendar-only scopes, with an explicit re-consent notice. The workflows that Gmail fed keep working through Envelopes and Interactions arriving via the Agent Sensor. Product copy and vision documents stop naming Gmail as the way in.

**Functional Requirements:**

#### FR-23: Deprecation release

One release ships with the Gmail Integration disabled by default behind a "Gmail (legacy)" flag, with an in-app notice and a scan-state export. The following minor release removes the code, tests, IPC channels and i18n keys.

**Consequences (testable):**

- With the flag off, no Gmail UI, IPC channel or OAuth prompt is reachable.
- The export contains scan history and the dismissed blocklist in a documented format.

#### FR-24: Calendar grant re-homing

Google Calendar sync continues after Gmail removal under a grant limited to calendar events, calendar list and user email scopes, and the user is asked to re-consent once with a notice explaining why. [ASSUMPTION: re-homing rather than moving calendar to a Host Connector; see section 11 Q1.]

**Consequences (testable):**

- After the migration, the requested scopes contain no Gmail scope.
- A user who declines re-consent sees calendar sync paused, not broken silently.

#### FR-25: Dismissed blocklist survives

The dismissed-email blocklist outlives the Gmail Integration and is applied to agent Proposals (FR-5).

#### FR-26: Sensor contracts retained through the Agent Sensor

The scan-capable and envelope-emitting plugin contracts stay in the codebase. Their implementor becomes the Agent Sensor, an in-bound sensor plugin that the emit-envelope and record-interaction tools call into. The Agent Surface does not itself implement plugin contracts, which keeps the in-bound and out-bound layers of ADR-013 separate.

**Consequences (testable):**

- The tag-link and job-change workflows run against Envelopes from the Agent Sensor with no change to the workflows themselves.

#### FR-27: Copy and vision cleanup

User-facing copy, the product vision document, the personas document and the product PRD's Gmail section are updated so no surface promises Gmail discovery or describes the Networker persona as Gmail-dependent.

**Consequences (testable):**

- No remaining i18n key or onboarding screen refers to connecting Gmail.

### 4.7 Review Console

**Description:** The PersonalFLOW window keeps the jobs a chat window does badly: reviewing Proposals in bulk, deciding duplicates and merges, deleting, exploring the graph, and managing consent. The Suggestions Inbox gains the batch tools an agent-fed queue needs. Realizes UJ-1, UJ-2.

**Functional Requirements:**

#### FR-28: Inbox batch triage

The user can accept, dismiss or "dismiss all from this sender domain" across a filtered set of Proposals in one action, and see the inbox count and age at a glance. Realizes UJ-1.

**Consequences (testable):**

- Accepting 60 Proposals in one action creates 60 entities with Provenance preserved and completes in under 5 seconds.

#### FR-29: Irreversible actions stay in the console

Merge and delete are performed only in the Review Console; the weekly-review skill can surface candidates but cannot execute them. Realizes UJ-4.

#### FR-30: Inbox visibility from chat

The weekly-review skill reports the inbox count and lets the user accept or dismiss individual Proposals by id in chat, so the inbox does not rot when the window is rarely opened.

**Consequences (testable):**

- Accepting a Proposal from chat produces the same entity and Provenance as accepting it in the console.

### 4.8 Zero-Cloud Profile

**Description:** A documented, tested configuration in which the Assistant Host is a Local Agent running a local model, so the product promise holds for users who will not use a cloud assistant. It ships in the same Delivery Cut as the cloud-host path, not after. Realizes UJ-3.

**Functional Requirements:**

#### FR-31: Documented profile

PersonalFLOW documents one supported Local Agent configuration end to end (install, connect, Skill install, test connection) and lists it in the host matrix. [ASSUMPTION: the reference Local Agent is the Hermes agent already in the builder's stack; Goose is the documented alternative because it also renders MCP Apps.]

**Consequences (testable):**

- Following the document on a clean machine yields a passing test connection without network access to any AI vendor.

#### FR-32: Zero-egress proof

The profile document includes a verification step that observes both processes, not only PersonalFLOW: the Local Agent's model endpoint must resolve to loopback, and an OS-level connection listing (for example `lsof -i` on macOS) taken during a brief-me session must show no connection from the Local Agent or PersonalFLOW to a non-loopback host. PersonalFLOW's own allowlist log is a second, weaker check. Realizes UJ-3.

**Consequences (testable):**

- The reference run's recorded connection listing is committed with the profile document and shows zero non-loopback connections from either process.

#### FR-33: Cold-start paths unchanged

CSV import, Apple Contacts and the LinkedIn extension continue to work with no Assistant Host enabled.

### 4.9 Decision Records and Sequencing

**Description:** This initiative changes decisions already recorded in ADR-013 and its July 2026 amendment, extends the frozen write surface, and must not remove Gmail before the replacement write path exists. Those facts are deliverables, not footnotes.

**Functional Requirements:**

#### FR-34: ADR-013 amendment

An amendment to ADR-013 is written and accepted before Delivery Cut 1 merges. It records: the socket transport and the fact that the app is now assumed running; the extension of the capability pack to the suggestion pipeline, interactions, job-change and change-history services; the five new tools; the removal of merge and delete from the Agent Surface; the move from category-level to per-host, per-tool consent, naming which points of the July 2026 amendment it reverses; and the Agent Sensor as the in-bound implementor of the sensor contracts. The checklist is in `addendum.md` section I.

**Consequences (testable):**

- ADR-013 status moves from Proposed to Accepted with the amendment, and `docs/architecture-decisions/` contains the amendment.

#### FR-35: Security review

Before Delivery Cut 1 ships to Alpha Wave 1, the existing MCP security spec is updated for the socket transport and a top-five threat list (host impersonation, key replay, prompt injection through host-read content including stored injection across hosts, exfiltration through host conversation logs, Windows pipe squatting) is written with a mitigation or an accepted limit for each, as ADR-013 Amendment 2026-10-03 §7 lists it. Sandbox-bridge exposure is recorded alongside as a sixth item (an accepted limit: Cut 1 has no network listener).

**Consequences (testable):**

- The security spec's revision date is later than the amendment's, and each threat maps to an FR or to a stated limit in section 8.2.

#### FR-36: Sequencing gate

The Gmail deprecation release (FR-23) ships no earlier than the release containing FR-1, FR-4 to FR-7 and FR-10.

**Consequences (testable):**

- The release notes for the deprecation release list the propose and interaction tools as already available.

## 5. Non-Goals (Explicit)

- PersonalFLOW will not host any relay, endpoint or cloud service. A user who wants ChatGPT in the browser runs their own tunnel; it is documented as advanced and never the default.
- PersonalFLOW will not read a mailbox, calendar or any other account on the user's behalf. Host Connectors belong to the Assistant Host.
- PersonalFLOW will not become a general agent framework or prompt marketplace in v1. Third-party Skill Packs are a later possibility, not a requirement.
- Merge and delete will not be exposed to any Assistant Host, under any Consent Grant.
- The LinkedIn extension, Apple Contacts sync and CSV import are not removed or changed by this initiative.
- No multi-user, team or shared-consent model.
- No MCP Apps widgets (contact card, merge review inside the assistant) in v1. [NON-GOAL for MVP]
- No listing in the Claude Connectors directory or the OpenAI plugin directory; both require a public server, which PersonalFLOW will not run.
- No telemetry. Every metric in section 7 is computed locally and reported by alpha testers.

## 6. MVP Scope

### 6.1 In Scope

- 4.1 Server of Record (FR-1 to FR-3)
- 4.2 Proposal-First Agent Writes (FR-4 to FR-10)
- 4.3 Per-Host Consent and Redaction (FR-11 to FR-15)
- 4.4 Skill Pack v1 with the Claude Desktop Bundle and snippets for Claude Code, Codex CLI and ChatGPT desktop (FR-16 to FR-19)
- 4.5 Connect-Your-Assistant Onboarding (FR-20 to FR-22)
- 4.6 Gmail Retirement: deprecation release, calendar re-homing, blocklist and contract retention (FR-23 to FR-27)
- 4.7 Review Console batch triage and chat-side inbox access (FR-28 to FR-30)
- 4.8 Zero-Cloud Profile with one reference Local Agent (FR-31 to FR-33)
- 4.9 Decision Records and Sequencing (FR-34 to FR-36)

### 6.2 Out of Scope for MVP

- MCP Apps widgets inside the assistant. Deferred to v2. [NOTE FOR PM: emotionally load-bearing for "never open the app"; revisit once the Review Console is stable. Goose and Claude paid plans can render them today.]
- Claude plugin directory submission (Cowork and Claude Code accept skills plus a local server configuration). Deferred until the Bundle and eval harness have run through one Alpha Wave.
- ChatGPT web via user-run relay. Documented only, no product surface.
- Third-party Skill Packs and persona packs.
- A full tray application (status, quick search, notifications beyond FR-15). v1 ships only the minimal tray item defined under Ledger Process.
- Moving Google Calendar fully to a Host Connector (see section 11 Q1).
- Cursor and ChatGPT desktop as hosts in the eval harness (they work by the same snippet; only Claude Desktop, Claude Code, Codex CLI and the reference Local Agent are tested).

### 6.3 Delivery Cuts

The 36 FRs ship in three cuts, each usable on its own. The cut boundaries are the sequencing facts of FR-36, not estimates.

- **Cut 1, foundation (Alpha Wave 1):** FR-1 to FR-3, FR-4 to FR-10, FR-11 to FR-15, FR-16, FR-34, FR-35. The result: a Claude Code or Codex user can propose, log and brief against the live app with per-host consent, using a configuration snippet. No onboarding change, Gmail untouched.
- **Cut 2, surface (Alpha Wave 2):** FR-17 to FR-19, FR-20 to FR-22, FR-28 to FR-30, FR-31 to FR-33. The result: the Claude Desktop Bundle, the seven skills, the connect step, batch triage and the Zero-Cloud Profile. Gmail still present but no longer the onboarding path.
- **Cut 3, retirement (Alpha Wave 3):** FR-23 to FR-27, FR-36 satisfied. The result: Gmail behind the legacy flag, calendar re-homed, sensor continuity proven.

## 7. Success Metrics

Measurement source is the Agent Activity log and the Suggestions Inbox, both local; numbers are reported by alpha testers, not collected centrally.

**Primary**

- **SM-1: Briefs served.** Count of brief-me and search sessions per active week per user. Target: 5 or more by the second week of use. Validates FR-1, FR-17.
- **SM-2: Proposals accepted.** Share of agent Proposals accepted within 7 days. Target: 60 percent or higher. Validates FR-4, FR-5, FR-28.
- **SM-3: Time to first brief.** Minutes from install to the first successful brief-me answer. Target: under 20 minutes for Alpha Wave 2 users. Validates FR-19, FR-20, FR-21.

**Secondary**

- **SM-4: Host connect rate.** Share of Alpha Wave 2 and 3 users who complete the connect step with at least one host. Target: 70 percent. Validates FR-20.
- **SM-5: Graph growth without Gmail.** New contacts per active week per user after Cut 3, counted from the Inbox and manual creation. Target: 5 or more, which is the Gmail-era median the deprecation export makes visible for users who had Gmail. Validates FR-5, FR-6.
- **SM-6: Zero-Cloud completion.** At least two alpha users complete the Zero-Cloud Profile with a passing test connection and a committed zero-egress listing. Validates FR-31, FR-32.
- **SM-7: Consent engagement.** Share of users with a host enabled who open Agent Activity or change a Consent Grant within two weeks. Target: 50 percent. A user who never looks is trusting blindly, which the product should not rely on. Validates FR-11, FR-14.

**Counter-metrics (do not optimize)**

- **SM-C1: Inbox backlog.** Proposals older than 14 days. Should stay under 50 per user; a rising backlog means agents propose faster than users review. Counterbalances SM-2 and SM-5.
- **SM-C2: Direct Write share.** Share of agent writes that bypass the Inbox. Should stay low; a climbing share means users are trading the human gate for convenience. Counterbalances SM-1.
- **SM-C3: Refused calls.** Count of refused, rate-limited or revoked-host calls. Not a target to drive to zero; a non-zero count proves the gate works. It is a health signal.

## 8. Constraints and Guardrails

### 8.1 Privacy

- Graph data leaves the machine only inside an answer to an Assistant Host the user enabled, after Redaction Rules and Sensitive Entity exclusion, and every such answer is logged with the entities returned.
- Cloud Assistant Hosts store conversations on their own servers; the onboarding copy says so in plain words before the host is enabled, and every response carries the "via PersonalFLOW" marker so graph data is recognisable there.
- The Zero-Cloud Profile is a release requirement, not a follow-up.
- Consent is recorded through the existing consent service so revocation and audit behave like other integrations.

### 8.2 Safety

- Content an Assistant Host reads (email, pasted text) is untrusted. Proposal-first writes and Provenance confine its effect to the Inbox.
- Merge requires a duplicate-group id from the duplicate finder and runs only in the console; delete keeps preview-unless-confirmed and runs only in the console.
- Undo per session exists before any Direct Write is grantable.
- Per-tool rate limits apply to every host (feature NFR under 4.3).
- **Stated limit:** host identity over stdio is asserted by the launch configuration and cannot be cryptographically verified. A process that can launch the proxy with a host's configuration can impersonate that host. Per-host consent therefore separates hosts the user configured, not adversaries; the per-launch key behind the HMAC `hello`, the app-minted session and the first-use notice (FR-15) are the mitigations, and the threat list of FR-35 records this as an accepted limit.
- Claudeforce's reviewers flagged over-provisioned permissions behind an agent as the main risk. Per-tool, per-host consent with writes defaulting to proposals (`propose`) and Direct Write off by default (spine AD-23, AD-25) is the answer here.

### 8.3 Cost

- Removed: Google restricted-scope verification and its annual re-verification, the security assessment that applies to restricted scopes (lab quotes run from a few hundred to several thousand dollars a year), the 100-new-user cap while unverified, and roughly 30,000 lines of Gmail source and tests.
- Added: a paid assistant subscription becomes the practical prerequisite for the cloud path. The Zero-Cloud Profile is the answer for users who will not pay one.
- Builder time is spent on the socket transport, consent UI and eval harness rather than on Google platform maintenance.

## 9. Why Now

Salesforce's Claudeforce (announced 2026-08-26, open beta expected this month) made "the CRM inside the assistant" a mainstream expectation, with prebuilt skills as the unit of value. Anthropic ships a reviewed Extensions directory for local bundles and OpenAI's ChatGPT desktop now runs local servers. PersonalFLOW already ships an Agent Surface and a Skill; the missing pieces are the live-app transport, proposal-first writes and per-host consent. Neither Claude memory nor ChatGPT memory holds a structured contacts store today, and every comparable CRM's agent surface is hosted and remote. Meanwhile the Gmail Integration carries a platform tax that grows with each user. The window to reposition as the memory layer for the user's agents is open while no incumbent offers a local, structured, consent-gated surface.

## 10. Risks and Mitigations

- **Dormant graph.** Without a passive Sensor the graph grows only when the user talks to the assistant. Mitigation: the weekly-review skill surfaces gaps and inbox counts; SM-5 watches growth.
- **Privacy paradox.** The daily surface on a cloud model contradicts the promise for Sarah's persona. Mitigation: Zero-Cloud Profile, per-host consent, Redaction Rules, Sensitive Entities, Summaries Only, plain-language onboarding copy.
- **Paid prerequisite.** Cloud hosts require a subscription. Mitigation: Zero-Cloud Profile; CSV and Apple paths unchanged.
- **Platform dependency.** A first-party "people you know" memory from Anthropic or OpenAI could make the Agent Surface redundant. Today neither has a structured store or a write path, so a sync-out pivot is not yet possible. Mitigation: the structured, provenance-rich, exportable graph is the asset; quarterly check (section 11 Q8).
- **Host drift.** Hosts parse Skills differently, and Salesforce's own benchmark puts multi-turn agent success near one in three. Mitigation: per-host eval harness plus the manual Claude Desktop pass (FR-18) and proposal-first writes.
- **Inbox rot and floods.** Mitigation: batch triage (FR-28), blocklist (FR-25), chat-side triage (FR-30), SM-C1.
- **Calendar breakage.** Mitigation: explicit re-consent migration (FR-24) with paused-not-broken behaviour.
- **Sandboxed hosts.** Claude Cowork runs in a sandboxed VM and bridges local servers. Mitigation: a host that cannot reach the local socket must fail with a clear message (FR-2), not a hang.
- **Architecture drift.** The initiative changes ADR-013 properties; without FR-34 the codebase and the ADR diverge silently. Mitigation: the amendment gates Cut 1.

## 11. Open Questions

1. **Calendar grant.** Re-home the Google grant to calendar-only scopes (keeping the CalDAV and Microsoft registry), or move Google Calendar entirely to a Host Connector and keep CalDAV only for the Zero-Cloud Profile? Owner: Olivier. Blocks FR-24 design, not Cut 1.
2. **Skill set.** Confirm the seven v1 skills in FR-17, or cut to four for Alpha Wave 2.
3. **Observation kinds.** Retention and embedding policy for agent-sourced Interactions and notes so verbosity does not degrade search. Owner: architecture. Blocking for FR-6 design.
4. **Deprecation length.** One minor release for the "Gmail (legacy)" flag, or tie it to the alpha end date? Export format for scan state.
5. **Tray item scope.** v1 ships the minimal tray item (open, Agent Activity, quit). Should Cut 2 add status and quick search, or is that v2?
6. **Plugin directory.** Submit to the Claude plugin directory for the first beta or a follow-on?
7. **Master switch.** How does the default-off master switch reconcile with an onboarding step that enables a host? Proposed: the step flips the switch and the chosen host only.
8. **Leading indicators.** Who checks quarterly for first-party contacts memory in Claude or ChatGPT, and for ChatGPT web accepting local servers?
9. **Side process.** Keep the read-only side-process path for power users, or make the live app the only transport?
10. **Product PRD reconciliation.** When Cut 3 ships, the product PRD's Gmail Integration FR section and Léa's journey need rewriting; who owns that pass?
11. **Amendment reversals.** The July 2026 ADR-013 amendment chose category-level consent, grant-needs-restart and merge-as-write. This PRD reverses all three. Confirm before FR-34 is written. Owner: Olivier. Blocks Cut 1.
12. **Query expressiveness.** Do the existing path and network tools cover the intro-path golden prompts, and what is the right default result count for search-graph? Owner: architecture.

## 12. Assumptions Index

- FR-2: the read-only side-process path is retained for power users. (Q9)
- FR-5: the 5-second batch target is scaled from the product PRD's modal budget.
- FR-14: 90-day default audit retention.
- 4.3 feature NFR: rate-limit defaults of 60 reads and 20 writes per minute; the security spec's figures win if they differ.
- FR-17: the seven-skill set is the v1 pack. (Q2)
- FR-24: the Google grant is re-homed rather than moved to a Host Connector. (Q1)
- FR-31: the reference Local Agent is Hermes, with Goose as the documented alternative.
- Run-level: stakes calibrated to a solo builder heading into closed alpha; Fast path; Vision + Features entry point; this PRD layers on the 2026-01-28 product PRD rather than replacing it.
- Run-level: Summaries Only is opt-in rather than the default the brainstorm proposed, because briefs need company and role; field redaction is the default instead.
