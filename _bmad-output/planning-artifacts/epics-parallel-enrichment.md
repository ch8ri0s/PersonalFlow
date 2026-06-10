---
stepsCompleted: [1, 2]
workflowType: 'epics'
track: 'parallel-enrichment'
trackPrefix: 'FR-PE'
plannedEpicNumbers: [46, 47]
inputDocuments:
  - _bmad-output/planning-artifacts/prd.md
  - _bmad-output/planning-artifacts/architecture.md
  - _bmad-output/planning-artifacts/ux-design-specification.md
  - _bmad-output/planning-artifacts/epics/index.md
  - 'conversation: Parallel.ai integration cost/benefit review (2026-06-10)'
mergeTarget: 'epics/epic-46-*.md + epics/epic-47-*.md + index.md update, per sharded one-file-per-epic convention'
---

# PersonalFlow — Parallel Web Enrichment Track - Epic Breakdown

## Overview

This document provides the epic and story breakdown for the **Parallel Web Enrichment** track: two epics built on a shared Parallel.ai connector plugin. Epic 46 delivers user-initiated web research on a contact ("Research this Contact" via Parallel Task API); Epic 47 delivers job-change monitoring for a user-curated VIP watchlist (via Parallel Monitor API). Both are gated behind explicit, per-integration consent and route all results through the AI-suggestions review pipeline — no web-sourced data ever enters the Knowledge Graph without user acceptance.

This is the first integration that transmits contact PII (name, company, job title, and — when present — a user-curated public profile URL; nothing else) to a third-party cloud API. The track therefore inherits and extends the privacy guarantees of NFR-S4 ("no data transmitted unless user explicitly enables integration"), FR37 (per-integration consent), FR38 (audit log), and FR34 (AI suggestions require explicit confirmation). FR71's no-third-party-transmission policy is preserved in spirit: transmission occurs only under explicit user enablement and per-action intent, never for advertising, profiling, or background bulk enrichment.

## Requirements Inventory

### Functional Requirements

**Connector Foundation (shared by both epics):**

FR-PE1: Users can connect Parallel.ai as an integration by entering an API key, which is validated against the Parallel API and stored exclusively in the OS credential store
FR-PE2: The Parallel integration is disabled by default; no network call to Parallel.ai occurs until the user explicitly enables the integration and grants consent
FR-PE3: Users can view a plain-language disclosure of exactly which fields are sent to Parallel.ai, for what purpose, and at what cost, before enabling the integration
FR-PE4: Users can disconnect the Parallel integration at any time; disconnecting deletes all remote Monitor watches, removes the stored API key, and halts all outbound calls
FR-PE5: Every consent change and every outbound Parallel API call is recorded in the audit log using write-ahead semantics — an intent entry before the network call and a completion entry after — with each entry recording the actual transmitted field list (timestamp, action type, contact, fields transmitted)

**Research this Contact (Epic 46):**

FR-PE6: Users can trigger "Research this contact" on demand from a contact's detail view — research runs only on explicit user action, never automatically or in the background
FR-PE7: Before submission, users see a preview of the exact query payload (name, company, job title, plus a stored public profile URL when present as disambiguator — nothing else) with estimated per-request cost, and can cancel without any data leaving the device
FR-PE8: The system submits the research query to the Parallel Task API with a structured output schema and retrieves results with source citations
FR-PE9: Research results land as reviewable AI suggestions with per-field accept/dismiss; no result modifies the Knowledge Graph without explicit user acceptance
FR-PE10: Accepted research fields are written with provenance observations recording source (Parallel research), citation URLs, and retrieval timestamp
FR-PE11: Research tasks appear in the Activity Center with progress, completion, failure, and retry states

**Job-Change Monitoring (Epic 47):**

FR-PE12: Users can add and remove contacts on a VIP watchlist that authorizes job-change monitoring for those contacts only
FR-PE13: The system maintains job-change detection for exactly the watchlisted contacts (primary mechanism: one Parallel Monitor watch per contact) and reconciles remote watch state whenever the watchlist changes; soft-deleting or merging a watchlisted contact auto-removes its watch with an audit entry — standing consent never outlives its subject
FR-PE14: The system periodically checks for detection events on a background schedule and ingests detected job changes
FR-PE15: Detected job changes surface as AI suggestions with confidence indicators and citations; accepting a job change updates employment relations using existing career-history patterns (works_at → formerly_at transition, new position record)
FR-PE16: Users can pause and resume monitoring globally or per contact without losing the watchlist
FR-PE17: Users can view per-action and cumulative API cost figures for research and monitoring activity
FR-PE18: Users can set a monthly spend cap for the Parallel integration; outbound calls are hard-blocked once the cap is reached, and Monitor watches auto-pause with a user notification (visibility ≠ control — the cap is a hard guard, not a dashboard). Cap check and ledger write are atomic; overshoot is bounded to already-in-flight requests

### NonFunctional Requirements

- NFR-PE1: **Data minimization** — only name, company, job title, and (when present) a user-curated public profile URL are ever transmitted to Parallel.ai; email addresses, phone numbers, notes, observations, and relationship data never leave the device. Enforced mechanically, not aspirationally: all outbound payloads pass through a single whitelisting payload-builder chokepoint covered by a contract test asserting no key beyond the four allowed fields can appear
- NFR-PE2: **Per-action intent** — outbound calls occur only from an explicit user action (research click) or explicit standing consent (watchlist membership); extends NFR-S4
- NFR-PE3: API key stored via OS credential store (NFR-S3 pattern); never written to SQLite, logs, exports, or crash reports
- NFR-PE4: **Offline degradation** — when offline, Parallel features are visibly disabled with connectivity indication (FR70); all core app functionality unaffected (NFR-R4)
- NFR-PE5: Parallel API failures produce user-readable errors (NFR-I4), never leave partial state in the Knowledge Graph, and respect rate limits with automatic backoff (NFR-I5 pattern)
- NFR-PE6: **Plugin isolation** — implemented as an IConnectorPlugin accessing core services only via IPluginContext; ESLint no-restricted-imports boundary enforced (Epic 34)
- NFR-PE7: All user-facing strings via i18n useTranslation(); accessibility per WCAG 2.1 AA checklist (DialogDescription, aria-labels, keyboard navigation)
- NFR-PE8: snake_case backend / camelCase frontend, transformed only at IPC handlers
- NFR-PE9: Monitor polling is battery- and network-friendly — scheduled via the SQLite-backed job queue, bounded frequency, suspended when paused or offline
- NFR-PE10: **Untrusted responses** — research and monitor results are untrusted web content: validated against the closed v1 Zod schema with length caps, rendered as plain text only (never HTML/rich text), citation links restricted to https and opened via the external browser (extends NFR-S7)
- NFR-PE11: **Key confinement** — the API key never crosses the IPC boundary to the renderer; all Parallel HTTP calls originate in main-process plugin code; the key is redacted from all error objects and log output (contract-tested)

### Additional Requirements

**From Architecture:**

1. **Plugin registration**: Register via PluginRegistry with authMethod `api_key`; extend the ConnectorSourceType union with `'enrichment'` (additive change to src/services/kg/integrations/connectors/types.ts)
2. **IPC channels**: New `kg:parallel:*` channels following the `{domain}:{action}` naming convention; factory-pattern handlers under the 500-line split threshold
3. **Suggestion types**: AISuggestionRepository gains `web_research` and `job_change` suggestion types — closed-enum extension requiring PR review (mirrors the Relation Type Registry governance rule)
4. **No new relation types**: job-change acceptance reuses the closed RelationType enum (`works_at`, `formerly_at`) and existing career-history timeline patterns (FR15/FR16)
5. **Background scheduling**: Monitor event checks run through JobSchedulerService (SQLite-backed job queue) — desktop apps cannot receive webhooks, so Monitor events are pulled by polling, never pushed
6. **Secure storage**: Existing SecureStorage abstraction for the API key (same mechanism as Gmail/LinkedIn OAuth tokens)
7. **Audit**: AuditLogService records consent_change events and outbound-call events (append-only, NFR-S9)
8. **Activity Center**: Research tasks and monitor checks register in the Epic 15 workflow activity registry with progress/cancel/retry support
9. **Error handling**: ServiceResult + ServiceErrorFactory with typed ErrorCode; transformation boundary at IPC handlers only
10. **Premium gating (related, not blocking)**: Parallel features are candidate premium features under Epic 24 licensing; design must not preclude license-gating the actions

**From PRD cross-cutting constraints:**

- FR34 (all AI suggestions require explicit confirmation), FR37 (per-integration consent), FR38 (audit log), FR68 (plain-language integration descriptions), FR69 (confidence indicators), FR70 (connectivity status), NFR-S4/NFR-S10 (no transmission without explicit enablement; privacy by design)

### UX Design Requirements

UX-PE1: "Research this contact" action on the contact detail view opens a preview-before-send dialog showing the exact payload, estimated cost, and a cancel affordance
UX-PE2: Research and job-change suggestions reuse the Suggestions Inbox staging pattern with per-field accept/dismiss and blended-display provenance markers (web-sourced vs user-entered)
UX-PE3: Every suggestion shows a confidence indicator and tappable citation links (FR69 pattern); results with ambiguous subject identity receive an explicit "is this the right person?" treatment before any field can be accepted
UX-PE4: Integrations settings panel gains a Parallel.ai section: connect/disconnect, consent disclosure, watchlist management, global pause/resume, cumulative cost summary
UX-PE5: Contact detail view gains a "Watch for job changes" toggle with clear messaging about what data sharing it implies
UX-PE6: Activity Center cards for running research tasks and monitor checks (Epic 15 card patterns)
UX-PE7: Offline and not-connected states are visibly communicated on all Parallel affordances (connectivity status pattern, FR70)

### FR Coverage Map

| FR      | Epic               | Description                                                                 |
| ------- | ------------------ | --------------------------------------------------------------------------- |
| FR-PE1  | Epic 46            | Connect Parallel.ai via API key in OS credential store                      |
| FR-PE2  | Epic 46            | Integration disabled by default; no calls before explicit consent           |
| FR-PE3  | Epic 46            | Plain-language data/cost disclosure before enabling                         |
| FR-PE4  | Epic 46            | Disconnect deletes watches, removes key, halts calls                        |
| FR-PE5  | Epic 46            | Audit log of consent changes and every outbound call                        |
| FR-PE6  | Epic 46            | On-demand "Research this contact" action (never background)                 |
| FR-PE7  | Epic 46            | Preview-before-send with exact payload and estimated cost                   |
| FR-PE8  | Epic 46            | Task API submission with structured output schema + citations               |
| FR-PE9  | Epic 46            | Results land as reviewable AI suggestions, per-field accept/dismiss         |
| FR-PE10 | Epic 46            | Accepted fields carry provenance observations + citation URLs               |
| FR-PE11 | Epic 46            | Research tasks visible in Activity Center                                   |
| FR-PE12 | Epic 47            | VIP watchlist curation (per-contact monitoring opt-in)                      |
| FR-PE13 | Epic 47            | Monitor watch lifecycle + reconciliation with watchlist                     |
| FR-PE14 | Epic 47            | Scheduled background polling for Monitor events                             |
| FR-PE15 | Epic 47            | Job-change suggestions; acceptance updates career history                   |
| FR-PE16 | Epic 47            | Pause/resume monitoring globally or per contact                             |
| FR-PE17 | Epic 46, Epic 47   | Cost transparency (Epic 46: cost ledger + research costs; Epic 47: monitoring costs) |
| FR-PE18 | Epic 46, Epic 47   | Monthly spend cap (Epic 46: cap setting + hard block; Epic 47: watch auto-pause at cap) |

NFR-PE1 through NFR-PE11 apply across both epics; each story's acceptance criteria reference the specific NFRs it must honor.

## Epic List

### Epic 46: Parallel Connector Plugin & On-Demand Contact Research

Users can connect Parallel.ai with explicit consent and, with one click from a contact's profile, commission cited web research on that contact — previewing exactly what data is sent and what it costs, then reviewing results as accept/dismiss suggestions before anything touches the Knowledge Graph. Ships the shared Parallel connector plugin (API-key auth, consent gate, audit, cost ledger) as its enabling stories, following the Epic 34 plugin-core precedent.

**FRs covered:** FR-PE1, FR-PE2, FR-PE3, FR-PE4, FR-PE5, FR-PE6, FR-PE7, FR-PE8, FR-PE9, FR-PE10, FR-PE11, FR-PE17 (cost ledger + research costs), FR-PE18 (spend-cap setting + hard block)
**Hard dependencies:** Epic 34 (Plugin Core Infrastructure — IConnectorPlugin, IPluginContext, PluginRegistry; shipped)
**Related epics:** Epic 6 (consent/audit patterns), Epic 15 (Activity Center), Epic 24 (candidate premium feature), Epic 12 (LinkedIn enrichment — adjacent enrichment concept)
**Standalone check:** ✅ Complete value chain (connect → research → review → accept) with no dependency on Epic 47.
**Non-goals (explicit):** BYOK-first by design — the user supplies their own Parallel API key and bears the marginal cost transparently. A managed-key, proxy, or resale model is OUT OF SCOPE for this track: it would require a server and billing relationship, contradicting FR65 (no account required) and the local-first architecture. Epic 24 licensing may revisit a managed offering later; stories must not design toward a proxy.
**Vendor isolation note:** The Parallel HTTP client (Task + Monitor endpoints) stays plugin-internal behind a thin interface; a future provider swap (or Parallel pricing/API change) must never touch core services or any code outside the plugin boundary (sharpens NFR-PE6).
**Go/no-go signal for Epic 47:** Epic 46 surfaces a local, user-visible acceptance-rate metric on research suggestions (e.g., "9 of 12 researched fields accepted") — no telemetry dependency. This is the concrete feedback mechanism informing whether and how Epic 47 rolls out.
**Scope guards:** V1 research uses a fixed, small output schema — current position, company, public links/profile URLs, and recent notable items (as observations) — no open-ended field mapping. FR-PE11 (Activity Center integration) is the designated de-scope valve: if the epic exceeds ~7 stories, it ships as a fast-follow and v1 research progress is shown in-dialog.

### Epic 47: VIP Job-Change Monitoring (Parallel)

Users can place selected VIP contacts under standing job-change watch: the system tracks exactly those contacts (primary mechanism: Parallel Monitor watches), checks for detection events on a battery-friendly schedule, and surfaces detected job changes as cited, confidence-scored suggestions — accepting one updates the contact's career history through the existing works_at/formerly_at timeline patterns. Monitoring is pausable per contact and globally, with monitoring costs added to the cost ledger.

**FRs covered:** FR-PE12, FR-PE13, FR-PE14, FR-PE15, FR-PE16, FR-PE17 (monitoring costs), FR-PE18 (watch auto-pause at spend cap)
**Hard dependencies:** Epic 46 **foundation stories only** (connector plugin, key + consent, audit, cost ledger + spend cap, suggestion landing zone) — NOT the research preview/flow UI; Epic 47 work can start in parallel once Epic 46's foundation lands
**Mechanism note:** First story is a validation spike — the Parallel Monitor API (GA'd recently) is the primary mechanism; scheduled Task-API batch re-research over the watchlist is the sanctioned fallback. Both implementations live behind the plugin-internal detection interface (see Epic 46 vendor isolation note), so the mechanism choice never leaks outside the plugin.
**Related epics:** Epic 9 (FR48 — change detection concept from Mac Contacts), Epic 44 (LinkedIn job-title diff — adjacent job-change detection), Epic 15 (Activity Center), Epic 11 (relationship intelligence consumer of job-change signals)
**Standalone check:** ✅ Builds only on shipped Epic 46; requires nothing from future epics.

**File-overlap note:** Both epics touch the Parallel plugin directory, the integrations settings panel, and suggestion-type registrations. The overlap is additive (new sections/types), not same-component churn — and a genuine risk boundary separates the epics: Epic 46 is stateless one-shot research; Epic 47 introduces standing remote state (watch lifecycle, reconciliation, polling). User feedback on Epic 46's value/cost — concretely, the local acceptance-rate metric defined in Epic 46's go/no-go signal — should inform Epic 47's rollout, so they remain separate per the incremental-delivery principle.

---

## Epic 46: Parallel Connector Plugin & On-Demand Contact Research

Users can connect Parallel.ai with explicit consent and, with one click from a contact's profile, commission cited web research on that contact — previewing exactly what data is sent and what it costs, then reviewing results as accept/dismiss suggestions before anything touches the Knowledge Graph. Ships the shared Parallel connector plugin (API-key auth, consent gate, audit, cost ledger + spend cap) as its enabling stories.

### Story 46.1: Connect Parallel.ai with Explicit Consent

As a privacy-conscious PersonalFLOW user,
I want to connect my own Parallel.ai API key through an explicit, fully-disclosed consent flow,
So that web research capability exists only when I have deliberately enabled it and I understand exactly what will be shared before anything is shared.

**FRs covered:** FR-PE1, FR-PE2, FR-PE3, FR-PE4 (key removal + call halt; remote watch deletion completes in Story 47.3), FR-PE5 (consent events)
**Depends on:** None (first story; builds on shipped Epic 34 plugin core)

**Acceptance Criteria:**

**Given** a fresh installation with the Parallel integration never enabled
**When** the user opens the Integrations settings panel
**Then** a Parallel.ai section appears with status "Not connected" and a plain-language disclosure stating exactly which fields can be transmitted (name, company, job title, and a stored public profile URL when present), for what purpose, and the per-request cost model (FR-PE3)
**And** no `kg:parallel:*` code path can reach the network while disconnected (FR-PE2)

**Given** the user enters a Parallel API key and clicks Connect
**When** the key validates successfully against the Parallel API
**Then** the key is stored exclusively in the OS credential store via SecureStorage (FR-PE1, NFR-PE3)
**And** the key is never written to SQLite, log output, exports, or error objects (NFR-PE11, verified by a contract test)
**And** a `consent_change` audit event is recorded (FR-PE5)
**And** an invalid key produces a user-readable error with no state change (NFR-PE5)

**Given** a connected integration
**When** the user disconnects it
**Then** the key is removed from the credential store, the integration is disabled, all outbound calls halt, and an audit entry is recorded (FR-PE4)

**Given** the plugin architecture
**When** the Parallel plugin registers
**Then** it implements IConnectorPlugin with authMethod `api_key` and the new sourceType `'enrichment'` (additive union extension)
**And** it accesses core services only via IPluginContext — the ESLint `no-restricted-imports` boundary passes (NFR-PE6)
**And** all Parallel HTTP calls originate in main-process plugin code; the API key never crosses the IPC boundary to the renderer (NFR-PE11)

**Given** the device is offline
**When** the user views the Parallel settings section
**Then** connect/research affordances are visibly disabled with connectivity messaging (NFR-PE4, UX-PE7)
**And** all strings use i18n keys and the dialog meets the accessibility checklist (NFR-PE7)

---

### Story 46.2: Cost Ledger & Monthly Spend Cap

As a cost-conscious user,
I want every Parallel API call priced into a local ledger with a monthly spend cap I control,
So that web research can never generate surprise costs — the cap is a hard guard, not a dashboard.

**FRs covered:** FR-PE17 (ledger foundation + display), FR-PE18 (cap setting + hard block)
**Depends on:** Story 46.1 (plugin + settings section exist)

**Acceptance Criteria:**

**Given** the Parallel plugin is connected
**When** any outbound call site records cost
**Then** a local ledger row is written (snake_case: timestamp, action_type, processor, cost_usd, entity_id reference) through the same chokepoint all future call sites must use (FR-PE17)

**Given** the Integrations settings panel
**When** the user views the Parallel section
**Then** the current month's cumulative spend and a per-action cost history are displayed (UX-PE4)
**And** the monthly spend cap is editable with a modest default (e.g., $5/month)

**Given** the monthly cap has been reached
**When** any outbound Parallel call is attempted
**Then** the call is hard-blocked BEFORE any network send and the user is notified with the reason (FR-PE18)
**And** the cap check and ledger write happen atomically in one SQLite transaction — overshoot is bounded to already-in-flight requests (FR-PE18)

**Given** a month rollover
**When** the first call of the new month is attempted
**Then** the cap window resets while historical ledger rows are retained
**And** snake_case/camelCase transformation happens only at the IPC handler (NFR-PE8); all strings i18n (NFR-PE7)

---

### Story 46.3: "Research this Contact" — Preview, Send, and Track

As a user preparing to meet a contact,
I want to commission cited web research on that contact with a full preview of what is sent and what it costs,
So that I get a meeting-ready brief without ever sharing more than I explicitly approved.

**FRs covered:** FR-PE5 (write-ahead outbound-call audit), FR-PE6, FR-PE7, FR-PE8
**Depends on:** Story 46.1 (connection + consent), Story 46.2 (ledger + cap)

**Acceptance Criteria:**

**Given** a connected integration and an online device
**When** the user views a contact's detail view
**Then** a "Research this contact" action is visible (FR-PE6)
**And** when disconnected or offline the action is disabled with a stated reason (NFR-PE4, UX-PE7)

**Given** the user clicks the research action
**When** the preview dialog opens
**Then** it displays the EXACT payload to be transmitted — name, company, job title, and the stored public profile URL when present, nothing else — plus the estimated per-request cost, with a cancel affordance (FR-PE7, UX-PE1)
**And** cancelling produces zero network traffic

**Given** the outbound payload is built
**When** any research request is serialized
**Then** it passes through the single whitelisting payload-builder; a contract test asserts no key beyond the four allowed fields can ever appear (NFR-PE1)

**Given** the user confirms the preview
**When** the request executes
**Then** a write-ahead audit intent entry is recorded BEFORE the network call and a completion entry after, each recording the actual transmitted field list (FR-PE5)
**And** the cap check + ledger entry from Story 46.2 gate the send (FR-PE17, FR-PE18)

**Given** the Task API responds
**When** the response is processed
**Then** it was requested against the fixed v1 structured output schema (current position, company, public links, recent notable items) (FR-PE8, scope guard)
**And** the response is Zod-validated against the closed schema with length caps; an invalid response yields a user-readable error and no partial KG state (NFR-PE10, NFR-PE5)
**And** rate limits are respected with automatic backoff (NFR-PE5)

**Given** a research task is running
**When** the user keeps the dialog open
**Then** task lifecycle states (queued / running / complete / failed) are shown in-dialog (Activity Center integration arrives in Story 46.5)

---

### Story 46.4: Review Research Results as Suggestions

As a user who commissioned research,
I want results to arrive as per-field suggestions with citations and confidence,
So that nothing enters my Knowledge Graph without my explicit field-by-field acceptance.

**FRs covered:** FR-PE9, FR-PE10, go/no-go acceptance-rate metric
**Depends on:** Story 46.3 (research results exist)

**Acceptance Criteria:**

**Given** a completed research task
**When** results are ingested
**Then** they land in the Suggestions Inbox as suggestions of the new `web_research` type (closed-enum extension via PR review) with per-field accept/dismiss (FR-PE9, UX-PE2)
**And** no field touches the Knowledge Graph until explicitly accepted

**Given** the user accepts a field
**When** the KG is updated
**Then** a provenance observation is written recording source (`parallel_research`), citation URLs, and retrieval timestamp (FR-PE10)

**Given** any suggestion is displayed
**When** the user reviews it
**Then** a confidence indicator and tappable citation links are shown (UX-PE3, FR69 pattern)
**And** citation links are https-only, display their full domain, and open in the external browser (NFR-PE10)
**And** all result content renders as plain text only — never HTML or rich text (NFR-PE10)

**Given** the research subject's identity is ambiguous (low identity confidence)
**When** the suggestion is displayed
**Then** an explicit "is this the right person?" treatment blocks field acceptance until the user confirms the identity (UX-PE3)

**Given** suggestions are accepted or dismissed over time
**When** the user views the Parallel settings section or the inbox summary
**Then** a locally-computed acceptance-rate metric is visible (e.g., "9 of 12 researched fields accepted") with no telemetry dependency — the Epic 47 go/no-go signal

**Given** the user dismisses all fields of a result
**When** the inbox updates
**Then** the KG is untouched and the dismissed suggestion is retained for later review

---

### Story 46.5: Research Tasks in the Activity Center

As a user running research in the background,
I want research tasks visible in the Activity Center,
So that I can track, retry, or navigate to results without keeping a dialog open.

**FRs covered:** FR-PE11 (designated de-scope valve — fast-follow eligible if the epic exceeds ~7 stories)
**Depends on:** Story 46.3 (research task lifecycle exists)

**Acceptance Criteria:**

**Given** a research task is submitted
**When** it runs
**Then** it is registered in the Epic 15 workflow activity registry and appears as an Activity Center card with real-time progress (FR-PE11, UX-PE6)

**Given** a completed research task
**When** the user clicks the card's artifact link
**Then** they navigate to the resulting suggestions in the inbox

**Given** a failed research task
**When** the user clicks retry
**Then** the preview-confirm dialog is shown again — retry never silently re-sends data — and a fresh write-ahead audit + ledger entry is produced (FR-PE5, FR-PE17)

**Given** the Activity Center is unavailable or the story is de-scoped to fast-follow
**When** research runs
**Then** the in-dialog progress from Story 46.3 remains fully functional as the fallback

---
